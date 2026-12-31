// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.result.internal;

import java.sql.Timestamp;
import java.time.Instant;
import org.springframework.jdbc.core.JdbcTemplate;

/** Deletes finished runs past their age or count limit. */
final class RunRetentionRepository {
  private final JdbcTemplate jdbc;

  RunRetentionRepository(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  int deleteExpired(Instant keptAfter, Instant settledBefore, int maxRuns, int limit) {
    return jdbc.update(
        """
        WITH victims AS (
        SELECT run_id FROM (
            SELECT run_id, terminal_at,
                row_number() OVER (ORDER BY terminal_at DESC, run_id DESC) AS position
            FROM run_record
            WHERE terminal_at IS NOT NULL
        ) ranked
        WHERE terminal_at < ? AND (terminal_at < ? OR position > ?)
        ORDER BY terminal_at, run_id
        LIMIT ?
        )
        DELETE FROM run_record r USING victims
        WHERE r.run_id = victims.run_id AND r.terminal_at IS NOT NULL
        """,
        Timestamp.from(settledBefore),
        Timestamp.from(keptAfter),
        maxRuns,
        limit);
  }
}
