-- SPDX-FileCopyrightText: 2026 Kilovista contributors
-- SPDX-License-Identifier: Apache-2.0

SELECT $$CREATE ROLE grafana LOGIN PASSWORD 'grafana-local'$$
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'grafana') \gexec

GRANT SELECT (run_id, submitted_at) ON run_record TO grafana;
GRANT SELECT (run_id, traceparent) ON rival_run TO grafana;
