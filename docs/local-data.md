<!--
SPDX-FileCopyrightText: 2026 Kilovista contributors
SPDX-License-Identifier: CC-BY-4.0
-->

# Riverside data and recovery

The browser stores your years. Compose stores rival runs in one PostgreSQL
volume, `database` (by default `kilovista_database`).

## My years

On Start, **My years** reads `kilovista.years` from localStorage. Each
entry holds a name, save date, rules version, seed, seasonal and finale
plans, stars, safe-day count and the result of each day. For the same rules,
seed and four seasonal plans, only a higher safe-day count replaces the
finale. The name stays. There is no fixed limit on the number of years.
If the browser refuses a write, the game reports the failure.

Clearing site data deletes these years. A volume backup cannot restore them.
The game hides years and rejects codes from other rules versions. Saving,
renaming or deleting a year preserves entries from those versions. If the
stored archive cannot be read, the game leaves it untouched.
Use **Copy code** to move a plan between browsers. The 16 characters encode the rules
version, seed, upgrade purchases, night charging and timer choices for each
season and the finale, plus a checksum. The receiving game recalculates
the results and supplies its own name and date.

[Settings](languages.md#settings) stores explicit choices under `kilovista.language`,
`kilovista.currency`, `kilovista.clock` and `kilovista.units`.
Other localStorage keys are `kilovista.welcome` and
`kilovista.world.hint`. Each case stores its best star count under
`kilovista.cases.<id>`. The first case uses `house` as its id.

## Back up rival runs

Stop the stack with `docker compose --profile rival down`. If you run the published
images without a clone, use `docker compose -f kilovista.yaml --profile rival down`. Snapshot the
database volume while PostgreSQL is stopped. It holds games, work, scores,
answers, progress and pending publications. Kafka needs no backup.

Restore the snapshot into an unused database volume in a separate Compose
project with the same PostgreSQL major version. Before the first start, set
`KILOVISTA_RETENTION_ENABLED=false` to prevent [startup expiry](#run-retention).
Check [readiness](installation.md#check-a-startup-failure) and open a known run
at `/api/v1/campaign/rivals/{id}`.

## Database credentials

For a new volume, set `KILOVISTA_DB_PASSWORD` before starting Compose. The optional
dashboard uses a separate read-only role with `KILOVISTA_GRAFANA_DB_PASSWORD`.
The fallback values are public local development defaults. Keep the ports on
loopback and keep credentials out of Git. For an existing volume, changing an
environment variable alone leaves the stored password unchanged. Stop the
clients, run `docker compose exec database psql -U kilovista -d kilovista`
and use `\password kilovista` and, if enabled, `\password grafana`. Update
the corresponding environment variables before recreating the clients.

## Run retention

`KILOVISTA_RIVAL_MAX_ACTIVE` defaults to 64 queued and running games across
the database. With all slots occupied, a new submission receives HTTP 503
and a retry interval. Existing keys still resolve. A game that has made no
progress for `KILOVISTA_RIVAL_MAX_IDLE` (default `PT24H`) fails and releases
its slot. Delivery attempts alone do not count as progress.

At startup and hourly, Compose's server deletes finished runs older than two
days or outside the newest 100. It protects the most recent hour. The server
defaults outside Compose are seven days and 500 runs. Expiry removes the run,
its request key, game, work, scores, progress and answer.

Use `KILOVISTA_RETENTION_MAX_AGE`, `KILOVISTA_RETENTION_MAX_RUNS`,
`KILOVISTA_RETENTION_MIN_AGE` and `KILOVISTA_RETENTION_INTERVAL` to adjust the
policy. Durations use ISO 8601. Setting `KILOVISTA_RETENTION_ENABLED=false`
disables whole-run expiry. Idle-game deadlines and progress history cleanup
still apply. Each cleanup statement removes up to 200 finished runs. If a
pass fails at startup or later, the scheduler retries at the next interval.
