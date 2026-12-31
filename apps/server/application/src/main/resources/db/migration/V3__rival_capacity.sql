-- SPDX-FileCopyrightText: 2026 Kilovista contributors
-- SPDX-License-Identifier: Apache-2.0

-- Dispatch attempts must not extend an idle game's lifetime.
ALTER TABLE rival_run ADD COLUMN progress_at timestamptz NOT NULL DEFAULT now();

-- The coordinator locks a free row before allocating a run. Replays require no slot.
CREATE TABLE rival_slot (
    slot integer PRIMARY KEY CHECK (slot > 0),
    run_id uuid UNIQUE REFERENCES rival_run ON DELETE SET NULL
);

-- Preserve every active game on upgrade, including a backlog larger than the new limit.
INSERT INTO rival_slot(slot, run_id)
SELECT row_number() OVER (ORDER BY run_id), run_id
FROM rival_run JOIN run_state USING(run_id)
WHERE terminal_at IS NULL;
