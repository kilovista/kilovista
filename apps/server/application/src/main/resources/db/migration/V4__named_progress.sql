-- SPDX-FileCopyrightText: 2026 Kilovista contributors
-- SPDX-License-Identifier: Apache-2.0

-- Preserve the event IDs and values a reconnecting client saw before this upgrade.
ALTER TABLE run_progress_event
    ADD COLUMN round integer,
    ADD COLUMN plans_start integer,
    ADD COLUMN plans_left integer,
    ADD COLUMN best_safe integer,
    ADD COLUMN best_days integer;

UPDATE run_progress_event SET
    round = rival_snapshot[1],
    plans_start = rival_snapshot[2],
    plans_left = rival_snapshot[3],
    best_safe = rival_snapshot[4],
    best_days = rival_snapshot[5]
WHERE array_dims(rival_snapshot) = '[1:5]';

-- A malformed legacy row must fail the migration before any data is discarded.
ALTER TABLE run_progress_event
    ALTER COLUMN round SET NOT NULL,
    ALTER COLUMN plans_start SET NOT NULL,
    ALTER COLUMN plans_left SET NOT NULL,
    ALTER COLUMN best_safe SET NOT NULL,
    ALTER COLUMN best_days SET NOT NULL,
    DROP COLUMN rival_snapshot;
