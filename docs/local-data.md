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
A year or code with another rules number is invalid.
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
images without a clone, use `docker compose -p kilovista down`. Snapshot the
database volume while PostgreSQL is stopped. It holds games, work, scores,
answers, progress and pending publications. Kafka needs no backup.

Restore the snapshot into an unused database volume in a separate Compose
project with the same PostgreSQL major version. Before the first start, set
`KILOVISTA_RETENTION_ENABLED=false` to prevent [startup expiry](#run-retention).
Check [readiness](installation.md#check-a-startup-failure) and open a known run
at `/api/v1/campaign/rivals/{id}`.

## Run retention

At startup and hourly, Compose's server deletes finished runs older than two
days or outside the newest 100. It protects the most recent hour. The server
defaults outside Compose are seven days and 500 runs. Expiry removes the run,
its request key, game, work, scores, progress and answer.

Use `KILOVISTA_RETENTION_MAX_AGE`, `KILOVISTA_RETENTION_MAX_RUNS`,
`KILOVISTA_RETENTION_MIN_AGE` and `KILOVISTA_RETENTION_INTERVAL` to adjust the
policy. Durations use ISO 8601. Setting `KILOVISTA_RETENTION_ENABLED=false`
disables expiry.
