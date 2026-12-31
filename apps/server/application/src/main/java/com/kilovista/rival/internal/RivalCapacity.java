// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.rival.internal;

import io.micrometer.core.instrument.MeterRegistry;
import jakarta.annotation.PostConstruct;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicLong;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/** Slots are shared across server processes. All writes join the coordinator's transaction. */
@Component
final class RivalCapacity {
  private final JdbcTemplate jdbc;
  private final MeterRegistry metrics;
  private final int limit;
  private final Duration idle;
  private final AtomicLong active = new AtomicLong();
  private final AtomicLong oldest = new AtomicLong();

  private record Pending(UUID id, long ageSeconds, int total) {}

  static final class Full extends RuntimeException {
    private static final long serialVersionUID = 1L;
  }

  RivalCapacity(
      JdbcTemplate jdbc,
      MeterRegistry metrics,
      @Value("${kilovista.rival.max-active}") int limit,
      @Value("${kilovista.rival.max-idle}") Duration idle) {
    if (limit < 1 || limit > 10000 || idle.toSeconds() < 1) {
      throw new IllegalArgumentException(
          "Expected 1..10000 active games and at least 1s idle time");
    }
    this.jdbc = jdbc;
    this.metrics = metrics;
    this.limit = limit;
    this.idle = idle;
    metrics.gauge("rival.active", active);
    metrics.gauge("rival.oldest.idle.seconds", oldest);
  }

  void recordExpiry() {
    metrics.counter("rival.expired").increment();
  }

  @PostConstruct
  void initialize() {
    jdbc.update(
        "INSERT INTO rival_slot(slot) SELECT generate_series(1, ?) ON CONFLICT DO NOTHING", limit);
  }

  int claim() {
    // Pick the first N slots with occupied rows first. This also handles a reduced limit,
    // even if games above it are still running. Concurrent writers lock different free rows.
    var slots =
        jdbc.query(
            """
        SELECT slot FROM rival_slot
        WHERE run_id IS NULL AND slot IN (
            SELECT slot FROM rival_slot ORDER BY (run_id IS NULL), slot LIMIT ?
        )
        ORDER BY slot FOR UPDATE SKIP LOCKED LIMIT 1
        """,
            (row, index) -> row.getInt("slot"),
            limit);
    if (slots.isEmpty()) {
      metrics.counter("rival.admission.rejected").increment();
      throw new Full();
    }
    return slots.getFirst();
  }

  void assign(int slot, UUID id) {
    jdbc.update("UPDATE rival_slot SET run_id=? WHERE slot=?", id, slot);
  }

  void release(UUID id) {
    jdbc.update("UPDATE rival_slot SET run_id=NULL WHERE run_id=?", id);
  }

  List<UUID> expired() {
    // Collect low-cardinality queue metrics during the sweep. Scrapes never borrow a connection.
    var pending =
        jdbc.query(
            """
        SELECT run_id, floor(extract(epoch FROM now() - progress_at)) AS age_seconds,
               count(*) OVER () AS total
        FROM rival_slot JOIN rival_run USING(run_id)
        ORDER BY progress_at, run_id LIMIT 16
        """,
            (row, index) ->
                new Pending(
                    row.getObject("run_id", UUID.class),
                    row.getLong("age_seconds"),
                    row.getInt("total")));
    active.set(pending.isEmpty() ? 0 : pending.getFirst().total());
    oldest.set(pending.isEmpty() ? 0 : Math.max(0, pending.getFirst().ageSeconds()));
    return pending.stream()
        .filter(run -> run.ageSeconds() >= idle.toSeconds())
        .map(Pending::id)
        .toList();
  }

  boolean stillExpired(UUID id) {
    return Boolean.TRUE.equals(
        jdbc.queryForObject(
            """
        SELECT progress_at <= now() - make_interval(secs => ?)
        FROM rival_run WHERE run_id=?
        """,
            Boolean.class,
            idle.toSeconds(),
            id));
  }
}
