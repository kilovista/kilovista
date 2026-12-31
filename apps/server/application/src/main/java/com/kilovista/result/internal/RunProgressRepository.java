// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.result.internal;

import com.kilovista.result.api.JobResults.Snapshot;
import com.kilovista.result.api.RunStatus;
import java.sql.Array;
import java.sql.SQLException;
import java.util.List;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.JdbcTemplate;

/** Persists progress snapshots in the lifecycle writer's transaction. */
public final class RunProgressRepository {
  private static final int ONE_ROW = 1;

  static final int ACTIVE_RETENTION = 1_000;

  static final int TERMINAL_RETENTION_HOURS = 24;

  private final JdbcTemplate jdbc;

  public RunProgressRepository(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  @Nullable String status(UUID id) {
    return jdbc
        .query("SELECT status FROM run_record WHERE run_id=?", (row, index) -> row.getString(1), id)
        .stream()
        .findFirst()
        .orElse(null);
  }

  void append(UUID runId, Snapshot snapshot, int completed, int total) {
    // The writer holds the run lock. Only committed snapshots count, even if a legacy
    // reset reserved an ID at the end of the sequence without writing an event.
    int inserted =
        jdbc.update(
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
                run_id, event_id, status, completed_units, total_units, rival_snapshot)
            SELECT run_id, progress_last_event_id, status, ?, ?, ? FROM next_event
            """,
            runId,
            completed,
            total,
            parameters(snapshot));
    if (inserted != ONE_ROW) {
      throw new IllegalStateException("Run progress snapshot was not persisted");
    }
    pruneActiveRun(runId);
    pruneExpiredTerminalEvents();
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
                    row.getString("status"),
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
      String status,
      long lastReservedEventId,
      @Nullable Long oldestEventId,
      long latestEventId,
      boolean present) {}

  /** Removes terminal history only after its full 24-hour retention period. */
  public int pruneExpiredTerminalEvents() {
    return jdbc.update(
        """
        DELETE FROM run_progress_event p
        USING run_record r
        WHERE p.run_id = r.run_id
            AND r.status IN ('completed', 'failed', 'cancelled')
            AND r.terminal_at < transaction_timestamp() - make_interval(hours => ?)
        """,
        TERMINAL_RETENTION_HOURS);
  }

  private static int[] parameters(Snapshot snapshot) {
    return new int[] {
      snapshot.round(),
      snapshot.plansStart(),
      snapshot.plansLeft(),
      snapshot.bestSafe(),
      snapshot.bestDays()
    };
  }

  private static Snapshot parameters(Array snapshot) throws SQLException {
    var v = (Integer[]) snapshot.getArray();
    return new Snapshot(v[0], v[1], v[2], v[3], v[4]);
  }

  public List<RunProgressEvent> findAfter(UUID runId, long eventId, int limit) {
    if (eventId < 0 || limit < 1) {
      throw new IllegalArgumentException("Invalid progress page");
    }
    return jdbc.query(
        """
        SELECT event_id, status, completed_units, total_units, rival_snapshot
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
                parameters(row.getArray("rival_snapshot"))),
        runId,
        eventId,
        limit);
  }
}
