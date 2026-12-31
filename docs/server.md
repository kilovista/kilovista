<!--
SPDX-FileCopyrightText: 2026 Kilovista contributors
SPDX-License-Identifier: CC-BY-4.0
-->

# Riverside server

Spring MVC calculates the synthetic days, cases, plans and finales in memory. See the
[HTTP API](api.md). PostgreSQL stores only rival runs. [My years](local-data.md#my-years)
stays in the browser.

## Java module boundary

See the [repository map](development.md#repository-map) for the engine,
server modules and worker. `RivalCoordinator` handles admission, delivery and
round transitions. `RivalRepository` stores the game, work and results.
The coordinator passes the round, plan counts and best score in a
`JobResults.Snapshot` in the same transaction as the search update.
The result module owns the run and progress tables.
Its `run_state` view lets other modules read run IDs, status and terminal times.

## Rival recovery

[Submit a game](api.md#submit-a-game) to start a search.
Admission takes a transaction lock derived from the idempotency key before
looking up the full key. Independent keys can proceed concurrently.
PostgreSQL assigns a UUIDv7 and stores the run and its work together.
When the broker name resolves, the same transaction also records Modulith
publications. After commit, Modulith sends versioned JSON to
`rival.portions`. The server sets the partition to the portion number modulo
four and sends no key. A worker runs up to four consumers. Workers share a group.
They receive a run UUID, round, portion number and numeric plans.
The game and request key stay in PostgreSQL. Offset acknowledgement follows
the broker acknowledgement for `rival.results` or, after three failed attempts,
`rival.portions.dlt`.

The server locks the active run and looks up the pending assignment by run ID,
round and portion. It ignores duplicates, unknown portions and other rounds.
A dead letter or incompatible rules version fails the run only for pending work.
Each result must cover every assigned plan exactly once, in any order. Each
slice must start on the assigned day and contain one valid code per day of
the range. Invalid results leave the assignment open for a retry.
The server commits progress with the accepted slices and either queues the
next round or saves the answer.
A restart reads committed rounds. Both processes defer their listeners until
the bootstrap name resolves. The server checks every 30 seconds when retrying
incomplete publications. A worker checks every 10 seconds. Its consumer group
uses a 10-second session timeout and a 2-second heartbeat.
Every ten seconds the server checks for runs stalled for two minutes.
When the broker name resolves, it reissues only the missing portions.
Workers skip records older than two minutes before decoding them and
commit their offsets. Duplicate scores cannot change the ranking.

With [optional telemetry](installation.md#trace-a-rival-game), the server stores
the submit span's `traceparent` in `rival_run`. The outbox copies it to every
`rival.portions` record, including retries. Workers return scores without a
trace header. The server looks up the parent by run ID when choosing the next
plans. Grafana reads recent trace IDs from PostgreSQL, spans from Tempo and
worker metrics from Prometheus.

Reconnect to the progress URL with `Last-Event-ID` (`<uuid>:<number>`).
Only stored snapshots advance the sequence. A reset returns the latest retained
snapshot ID or zero if history is empty, then closes the stream. The browser
accepts this ID even if it is lower than the previous one, fetches status again
and resumes after that ID if the run is active. The server keeps up to
1,000 snapshots per active run. Appending an event also prunes the events of
runs that finished over 24 hours ago. See [integration tests](development.md#browser-and-api-tests).
