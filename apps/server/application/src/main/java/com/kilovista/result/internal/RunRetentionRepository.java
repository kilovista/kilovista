// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.result.internal;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;

/** Deletes finished runs past their age or count limit. */
final class RunRetentionRepository {
  private final JdbcTemplate jdbc;

  RunRetentionRepository(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  List<UUID> expiredRuns(Instant keptAfter, Instant settledBefore, int maxRuns, int limit) {
    return jdbc.query(
        """
        SELECT run_id FROM (
            SELECT run_id, terminal_at,
                row_number() OVER (ORDER BY terminal_at DESC, run_id DESC) AS position
            FROM run_record
            WHERE terminal_at IS NOT NULL
        ) ranked
        WHERE terminal_at < ? AND (terminal_at < ? OR position > ?)
        ORDER BY terminal_at, run_id
        LIMIT ?
        """,
        (row, number) -> row.getObject("run_id", UUID.class),
        Timestamp.from(settledBefore),
        Timestamp.from(keptAfter),
        maxRuns,
        limit);
  }

  void delete(UUID runId) {
    jdbc.update("DELETE FROM run_record WHERE run_id=? AND terminal_at IS NOT NULL", runId);
  }
}
