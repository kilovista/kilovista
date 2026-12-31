-- SPDX-FileCopyrightText: 2026 Kilovista contributors
-- SPDX-License-Identifier: Apache-2.0

-- A dispatch owns the pending portions of one round until the broker acknowledges them.
ALTER TABLE rival_run
    ADD COLUMN attempt integer NOT NULL DEFAULT 0 CHECK (attempt >= 0),
    ADD COLUMN dispatched_at timestamptz;

-- V1 already stored every assignment in rival_work. Immediately reissue outstanding work
-- under a new generation. V1 externalizations used a different listener and payload.
UPDATE rival_run SET dispatched_at = now(), touched = now() - interval '2 minutes'
WHERE EXISTS (SELECT FROM rival_work WHERE rival_work.run_id = rival_run.run_id);
DELETE FROM event_publication
WHERE event_type IN ('com.kilovista.engine.RivalMatch$Work', 'com.kilovista.engine.RivalMatch.Work');

-- Match the recovery query. Terminal transitions clear dispatched_at along with the work.
CREATE INDEX rival_dispatch_due ON rival_run(touched, run_id)
WHERE dispatched_at IS NOT NULL;
