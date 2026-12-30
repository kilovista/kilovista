<!--
SPDX-FileCopyrightText: 2026 Kilovista contributors
SPDX-License-Identifier: CC-BY-4.0
-->

# Install Riverside

Use Docker Engine and Docker Compose 2.24.4 or newer. The images bring Java and
the web server, so the host needs neither.

## Start the published images

This works in any folder. It downloads the images for amd64 or arm64 from
GitHub Packages.

```shell
curl -fsSL https://raw.githubusercontent.com/kilovista/kilovista/main/compose.yaml | docker compose -f - up --pull always --wait
```

Open <http://127.0.0.1:4183>. Choose a case, a year or **Free play** on Start.
To use another port, run `export KILOVISTA_WEB_PORT=8000` first. Only this
computer can reach the port.

Run the same command again to update the game. Without a clone, add
`-p kilovista` to the other commands on this page, as in
`docker compose -p kilovista logs --tail 100`.

## Build from source

Run this command from the repository root.

```shell
docker compose up --build --detach --wait --wait-timeout 120
```

Compose reads [compose.yaml](../compose.yaml) and adds
[compose.override.yaml](../compose.override.yaml), which builds the images and opens two
more ports on this computer. Set `KILOVISTA_API_PORT` (8080) or
`KILOVISTA_DB_PORT` (5432) to change them. If PostgreSQL already uses 5432, run
`export KILOVISTA_DB_PORT=15432` first.

The first build downloads pinned images and dependencies as needed. The
120-second timeout applies to service readiness after the build.

## Optional rival

Add `--profile rival` before `up` to start one ephemeral KRaft broker and a Java
worker. From source, run
`docker compose --profile rival up --build --detach --wait`.
Kafka has its own internal address, `broker:9092`, and publishes no host port.
Its heap is capped at 256 MiB.
Both Java processes retry discovery automatically if the broker starts later.
Add `--scale worker=2` for two workers. Stop with
`docker compose --profile rival down`. The test stack uses this profile.
Without a broker or worker, submissions wait in PostgreSQL and the rest of
the game remains available.

## Trace a rival game

Start the rival and telemetry together from the repository root.

```shell
docker compose -f compose.yaml -f compose.override.yaml -f compose.telemetry.yaml --profile rival up --build --detach --wait
```

Challenge the rival after the finale or [submit a game](api.md#submit-a-game).

Open [Grafana](http://127.0.0.1:3000/d/rival?kiosk) after a few seconds. Reload to select
the newest traced run from the past hour. Expand a worker span to see its
round, portion and wait in milliseconds. Set `KILOVISTA_GRAFANA_PORT` before
starting to change the port. Grafana opens without a password, so keep it on
loopback. Its database user can only read run IDs, start times and trace IDs.

Stop the stack with the same files. This discards traces and metrics.
Saved games remain in PostgreSQL, so a recent run may point to a missing
trace after a restart. Submit another game to get a fresh trace.

```shell
docker compose -f compose.yaml -f compose.override.yaml -f compose.telemetry.yaml --profile rival down
```

## Check a startup failure

```shell
docker compose ps --all
docker compose logs --tail 100
```

| Check | What it tells you |
| --- | --- |
| [Frontend health](http://127.0.0.1:4183/healthz) | nginx is serving the web app. |
| [Backend readiness](http://127.0.0.1:8080/actuator/health/readiness) | The API is ready to serve requests. The port is open only when you build from source. |

## Stop and reopen

Run `docker compose --profile rival down` to stop the game and the rival and keep the database volume.
Start the same Compose project to reopen saved rival runs.
See [local data](local-data.md) for retention and backups.
