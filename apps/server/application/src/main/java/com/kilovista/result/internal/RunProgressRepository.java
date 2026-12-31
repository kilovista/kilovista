// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.result.internal;

import com.kilovista.result.api.JobResults.Snapshot;
import com.kilovista.result.api.RunStatus;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;

/** Persists progress snapshots in the lifecycle writer's transaction. */
public final class RunProgressRepository {
  private static final int ONE_ROW = 1;

  static final int ACTIVE_RETENTION = 1_000;

  static final int TERMINAL_RETENTION_HOURS = 24;

  private final JdbcTemplate jdbc;

  public RunProgressRepository(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  @Nullable RunStatus status(UUID id) {
    return jdbc
        .query(
            "SELECT status FROM run_record WHERE run_id=?",
            (row, index) -> RunStatus.fromDatabase(row.getString(1)),
            id)
        .stream()
        .findFirst()
        .orElse(null);
  }

  void append(UUID runId, Snapshot snapshot, int completed, int total) {
    // The writer holds the run lock. Only committed snapshots count, even if a legacy
    // reset reserved an ID at the end of the sequence without writing an event.
    Long eventId =
        jdbc.queryForObject(
            """
            WITH next_event AS (
                UPDATE run_record r SET progress_last_event_id = (
                    SELECT COALESCE(max(event_id), 0) + 1
                    FROM run_progress_event WHERE run_id = r.run_id
                )
                WHERE r.run_id = ?
                RETURNING run_id, progress_last_event_id, status
            )
            INSERT INTO run_progress_event (
                run_id, event_id, status, completed_units, total_units,
                round, plans_start, plans_left, best_safe, best_days)
            SELECT run_id, progress_last_event_id, status, ?, ?, ?, ?, ?, ?, ?
            FROM next_event RETURNING event_id
            """,
            Long.class,
            runId,
            completed,
            total,
            snapshot.round(),
            snapshot.plansStart(),
            snapshot.plansLeft(),
            snapshot.bestSafe(),
            snapshot.bestDays());
    if (eventId == null) {
      throw new IllegalStateException("Run progress snapshot was not persisted");
    }
    if (eventId > ACTIVE_RETENTION) {
      pruneActiveRun(runId);
    }
  }

  /** Keeps the latest 1,000 stored snapshots while a run is queued or running. */
  public int pruneActiveRun(UUID runId) {
    return jdbc.update(
        """
        DELETE FROM run_progress_event
        WHERE run_id = ? AND event_id < (
            SELECT event_id FROM run_progress_event
            WHERE run_id = ? ORDER BY event_id DESC OFFSET ? LIMIT 1
        ) AND EXISTS (
            SELECT 1 FROM run_record
            WHERE run_id = ? AND status IN ('queued', 'running')
        )
        """,
        runId,
        runId,
        ACTIVE_RETENTION - ONE_ROW,
        runId);
  }

  public @Nullable CursorState cursorState(UUID runId, long eventId) {
    return jdbc
        .query(
            """
            SELECT r.status, r.progress_last_event_id,
                (SELECT min(event_id) FROM run_progress_event WHERE run_id = r.run_id)
                    AS oldest_event_id,
                COALESCE((SELECT max(event_id) FROM run_progress_event WHERE run_id = r.run_id), 0)
                    AS latest_event_id,
                EXISTS (SELECT 1 FROM run_progress_event
                    WHERE run_id = r.run_id AND event_id = ?) AS present
            FROM run_record r WHERE r.run_id = ?
            """,
            (row, index) ->
                new CursorState(
                    RunStatus.fromDatabase(row.getString("status")),
                    row.getLong("progress_last_event_id"),
                    row.getObject("oldest_event_id", Long.class),
                    row.getLong("latest_event_id"),
                    row.getBoolean("present")),
            eventId,
            runId)
        .stream()
        .findFirst()
        .orElse(null);
  }

  public record CursorState(
      RunStatus status,
      long lastReservedEventId,
      @Nullable Long oldestEventId,
      long latestEventId,
      boolean present) {}

  /** Removes terminal history only after its full 24-hour retention period. */
  @Scheduled(fixedDelayString = "PT1M")
  public int pruneExpiredTerminalEvents() {
    return jdbc.update(
        """
        WITH expired AS (
            SELECT p.run_id, p.event_id FROM run_record r JOIN run_progress_event p USING(run_id)
            WHERE r.terminal_at < transaction_timestamp() - make_interval(hours => ?)
            ORDER BY r.terminal_at, r.run_id, p.event_id LIMIT 5000
            FOR UPDATE OF p SKIP LOCKED
        )
        DELETE FROM run_progress_event p USING expired
        WHERE p.run_id = expired.run_id AND p.event_id = expired.event_id
        """,
        TERMINAL_RETENTION_HOURS);
  }

  public List<RunProgressEvent> findAfter(UUID runId, long eventId, int limit) {
    if (eventId < 0 || limit < 1) {
      throw new IllegalArgumentException("Invalid progress page");
    }
    return jdbc.query(
        """
        SELECT event_id, status, completed_units, total_units,
            round, plans_start, plans_left, best_safe, best_days
        FROM run_progress_event
        WHERE run_id = ? AND event_id > ?
        ORDER BY event_id LIMIT ?
        """,
        (row, index) ->
            new RunProgressEvent(
                runId,
                row.getLong("event_id"),
                RunStatus.fromDatabase(row.getString("status")),
                row.getLong("completed_units"),
                row.getLong("total_units"),
                new Snapshot(
                    row.getInt("round"),
                    row.getInt("plans_start"),
                    row.getInt("plans_left"),
                    row.getInt("best_safe"),
                    row.getInt("best_days"))),
        runId,
        eventId,
        limit);
  }
}
