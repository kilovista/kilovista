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
The result module owns the run and progress tables. Migration V4 maps the
five snapshot fields to named columns, preserving event IDs. Its `run_state`
view lets the rival module read run IDs, status and terminal times.
The HTTP adapter handles `Last-Event-ID` parsing and SSE headers. Neither
`JobResults` nor the `JobProgress` replay interface exposes MVC types.

## Stateless reads

The simulation module validates parameters and compares an ETag based on
the representation version, rules version and canonical request inputs.
An identical in-flight read shares its result, including a failure. A later
request can retry. Each cache limits both entries and serialized bytes.
A full calculation slot only delays other misses in that cache.

| Reads | Entries | Bytes | Concurrent calculations |
| --- | ---: | ---: | ---: |
| District days | 16 | 4 MiB | 2 |
| Resident case list and replays | 6 | 4 MiB | 2 |
| Campaign, weather, forecast, finale and replay | 96 | 8 MiB | 3 |

The forecast endpoint skips trial scoring. The advice search has a separate
slot and reuses a two-thread pool.

## Rival recovery

[Submit a game](api.md#submit-a-game) to start a search.
Admission takes a transaction lock derived from the idempotency key before
looking up the full key. Independent keys can proceed concurrently.
Replays and conflicts are resolved before checking capacity. A new game locks
a free row in `rival_slot` with `SKIP LOCKED`. PostgreSQL assigns a UUIDv7 and
commits the admission, work and one Modulith outbox entry per round together,
even when the broker has no DNS entry. Finishing, failing or cancelling a run
returns its slot. All server instances should use the same
[capacity and expiry settings](local-data.md#run-retention).

After commit, `RivalPublisher` reads the pending assignments in one query.
It sends versioned JSON to `rival.portions` outside the database transaction.
The key contains run, round and portion. The portion number selects a partition
using the broker's partition count. A header identifies the dispatch attempt.
Only a complete set of acknowledgements marks it as sent. A crash between
delivery and acknowledgement can produce duplicates.

The worker group runs four consumers per process by default
(`kilovista.worker.concurrency`). A delayed message still gets a score.
The queue delay is measured independently of the server's recovery clock.
Workers acknowledge offsets after the broker accepts the score on
`rival.results` or the failed task on `rival.portions.dlt`. Invalid input
goes directly to the dead-letter topic. Other processing failures get
two retries. Both applications use the same message parser.

The server locks the active run and looks up the pending assignment by run ID,
round and portion. A valid late score can still settle that assignment.
Only a failure for the current attempt can end it. Unknown, completed and
superseded assignments leave the game unchanged. Each result must cover every
assigned plan exactly once and contain one valid code per assigned day.
The server stores progress, scores and the next step in one transaction.
Transient database failures retry with delays from 250 ms to 5 s. Invalid
outcomes go to `rival.quarantine`. The listener waits for that handoff before
committing the offset. The assignment remains open for recovery.

Every ten seconds the server checks the worker group and the registry.
Availability uses the latest completed check and expires after 30 seconds if
the probe stalls. The registry retries incomplete deliveries at least 30 seconds old, with
batches of 16 and up to four resubmissions in flight. Once work is acknowledged,
a separate sweep reissues missing portions after two minutes without progress
when a worker is present. It claims at most 16 games and increments the
attempt under the run lock. Reissuing work does not extend the idle deadline.
The counters `rival.portions.published`, `rival.outcome.failures`,
`rival.outcome.quarantined`, `rival.admission.rejected` and `rival.expired`
distinguish delivery, overload and stalled work. The same sweep records
`rival.active` and `rival.oldest.idle.seconds` from occupied slots. The worker
records the time from the Kafka timestamp to processing in `rival.queue.delay`.
For retention, monitor `run.retention.deleted`, `run.retention.failures` and
`run.retention.last.success.seconds`. The latter reports Unix time in seconds
and stays at zero until the first successful pass.

With [optional telemetry](installation.md#trace-a-rival-game), the server stores
a locally rooted submit span's `traceparent` in `rival_run`. The outbox copies it to every
`rival.portions` record, including retries. Workers return scores without a
trace header. The server looks up the parent by run ID when choosing the next
plans. Grafana reads recent trace IDs from PostgreSQL, spans from Tempo and
worker metrics from Prometheus.

Up to 128 virtual threads serve progress. Subscribers to the same run share
the latest requested page of at most 100 events. Each subscribes before the
database read, so a commit during the read also wakes it. Local writers
signal only after commit. Every five seconds an idle group checks PostgreSQL
for missed notifications and commits from another server. Heartbeats keep
quiet streams open. The last disconnect releases the page.

Reconnect to the progress URL with `Last-Event-ID` (`<uuid>:<number>`).
Only stored snapshots advance the sequence. A reset returns the latest retained
snapshot ID or zero if history is empty, then closes the stream. The browser
accepts this ID even if it is lower than the previous one, fetches status again
and resumes after that ID if the run is active. The server keeps up to
1,000 snapshots per active run. A separate task prunes up to 5,000 events each minute
from runs that finished over 24 hours ago. See [integration tests](development.md#browser-and-api-tests).
