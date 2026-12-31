// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.result.internal;

import com.kilovista.result.api.JobResults;
import com.kilovista.result.api.RunStatus;
import java.util.Objects;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

final class StoredJobResults implements JobResults {
  private final JdbcTemplate jdbc;
  private final RunProgressRepository events;
  private final RunProgressStreamService streams;

  StoredJobResults(
      JdbcTemplate jdbc, RunProgressRepository events, RunProgressStreamService streams) {
    this.jdbc = jdbc;
    this.events = events;
    this.streams = streams;
  }

  @Override
  public UUID enqueue() {
    return Objects.requireNonNull(
        jdbc.queryForObject(
            "INSERT INTO run_record(status) VALUES ('queued') RETURNING run_id", UUID.class));
  }

  @Override
  public boolean lockActive(UUID id) {
    return !jdbc.queryForList(
            "SELECT run_id FROM run_record WHERE run_id=? AND terminal_at IS NULL FOR UPDATE",
            UUID.class,
            id)
        .isEmpty();
  }

  @Override
  public void start(UUID id) {
    jdbc.update("UPDATE run_record SET status='running' WHERE run_id=?", id);
  }

  @Override
  public void finish(UUID id, RunStatus status) {
    jdbc.update(
        "UPDATE run_record SET status=?,terminal_at=date_trunc('second',now()) WHERE run_id=?",
        status.databaseValue(),
        id);
  }

  @Override
  public void progress(UUID id, Snapshot snapshot, int completed, int total) {
    events.append(id, snapshot, completed, total);
    TransactionSynchronizationManager.registerSynchronization(new WakeAfterCommit(streams, id));
  }

  private record WakeAfterCommit(RunProgressStreamService streams, UUID id)
      implements TransactionSynchronization {
    @Override
    public void afterCommit() {
      streams.committed(id);
    }
  }
}
