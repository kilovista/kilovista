// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.result.internal;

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

  void append(UUID runId, int[] snapshot, int completed, int total) {
    long eventId = nextEventId(runId, 0);
    int inserted =
        jdbc.update(
            """
            INSERT INTO run_progress_event (
                run_id, event_id, status, completed_units, total_units, rival_snapshot)
            SELECT run_id, ?, status, ?, ?, ?
            FROM run_record WHERE run_id = ?
            """,
            eventId,
            completed,
            total,
            snapshot,
            runId);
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

  /** Reserves a run-scoped ID for a reset without adding it to replay history. */
  public long reserveResetId(UUID runId, long minimumAfter) {
    if (minimumAfter < 0) {
      throw new IllegalArgumentException("Reset cursor must be nonnegative");
    }
    return nextEventId(runId, minimumAfter);
  }

  public @Nullable CursorState cursorState(UUID runId, long eventId) {
    return jdbc
        .query(
            """
            SELECT r.progress_last_event_id,
                (SELECT min(event_id) FROM run_progress_event WHERE run_id = r.run_id)
                    AS oldest_event_id,
                EXISTS (SELECT 1 FROM run_progress_event
                    WHERE run_id = r.run_id AND event_id = ?) AS present
            FROM run_record r WHERE r.run_id = ?
            """,
            (row, index) ->
                new CursorState(
                    row.getLong("progress_last_event_id"),
                    row.getObject("oldest_event_id", Long.class),
                    row.getBoolean("present")),
            eventId,
            runId)
        .stream()
        .findFirst()
        .orElse(null);
  }

  public record CursorState(
      long lastReservedEventId, @Nullable Long oldestEventId, boolean present) {}

  private long nextEventId(UUID runId, long minimumAfter) {
    List<Long> ids =
        jdbc.query(
            """
            UPDATE run_record
            SET progress_last_event_id = GREATEST(progress_last_event_id, ?) + 1
            WHERE run_id = ? AND GREATEST(progress_last_event_id, ?) < 9007199254740991
            RETURNING progress_last_event_id
            """,
            (row, index) -> row.getLong(1),
            minimumAfter,
            runId,
            minimumAfter);
    if (ids.size() != ONE_ROW) {
      throw new IllegalStateException("Run progress identifier is unavailable");
    }
    return ids.getFirst();
  }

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

  private static RunProgressEvent.Parameters parameters(Array snapshot) throws SQLException {
    var v = (Integer[]) snapshot.getArray();
    return new RunProgressEvent.Parameters(v[0], v[1], v[2], v[3], v[4]);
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
