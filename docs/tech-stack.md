<!--
SPDX-FileCopyrightText: 2026 Kilovista contributors
SPDX-License-Identifier: CC-BY-4.0
-->

# Technology stack

When you challenge the rival, the browser sends four seasonal plans, a finale
and a weather seed. The Spring server saves the game and splits the search
into portions. Kafka carries them to a Java worker and brings back scores.
The server records each score in PostgreSQL, chooses the plans for the next
round and streams progress. The browser fetches the answer to compare both
plans on the same 1,000 days.

```mermaid
flowchart LR
    B[Browser] -->|Challenge| S[Server]
    S -->|Game, work and scores| P[(PostgreSQL)]
    P -->|Saved progress| S
    S -->|Portions| K[Kafka]
    K -->|Work| W[Worker]
    W -->|Scores| K
    K -->|Results| S
    S -->|Live progress and answer| B
```

The [project demonstrates Java backend technologies](development.md#project-goals-for-reviewers-and-agents).
Kafka and telemetry make recovery across processes visible. Only a rival
challenge needs Kafka. All modes work without telemetry.

## From a plan to a score

Start the [rival profile](installation.md#optional-rival) to try a challenge.
Run commands from the repository root with the [development tools](development.md).

| Technology and version | Its job in the game | Where in the code | See it work |
| --- | --- | --- | --- |
| Java 25 | Validate purchases and score plans with the same engine in both JVMs. | [RivalMatch](../apps/server/engine/src/main/java/com/kilovista/engine/RivalMatch.java) | `./gradlew engineBenchmark` |
| Spring Boot 4.1.4 and MVC 7.0.12 | Accept a challenge and return links to status and progress. | [RivalController](../apps/server/application/src/main/java/com/kilovista/rival/internal/RivalController.java) | [Submit a game](api.md#submit-a-game) |
| Jackson 3.1.9 | The shared mapper rejects unknown, missing or null fields when reading plans, work portions and scores. | [Shared mapper](../apps/server/messaging/src/main/java/io/kilovista/messaging/RivalMessages.java) | [See the rejected requests](../apps/server/application/src/test/java/com/kilovista/rival/internal/AdviceHttpTest.java) |
| Spring Modulith 2.1.3 | Keep the engine, simulation, result and rival modules separate. | [ModularityTest](../apps/server/application/src/test/java/com/kilovista/ModularityTest.java) | [Run the boundary tests](#java-tests) |

## Storage and delivery

| Technology and version | Its job in the game | Where in the code | See it work |
| --- | --- | --- | --- |
| Spring JDBC 7.0.12 | Save the run and work with direct SQL, without an ORM. The same transaction records the publication. | [Admission](../apps/server/application/src/main/java/com/kilovista/rival/internal/RivalCoordinator.java) | [Test offline submission](#java-tests) |
| PostgreSQL 18 | A unique key prevents a repeated result from advancing the round twice. | [RivalRepository](../apps/server/application/src/main/java/com/kilovista/rival/internal/RivalRepository.java) | [Run the recovery tests](#java-tests) |
| Flyway 12.4.0 | Create the run, work, result and publication tables at startup. | [Schema](../apps/server/application/src/main/resources/db/migration/V1__kilovista.sql) | `docker compose exec database psql -U kilovista -c '\dt'` |
| Modulith JDBC outbox 2.1.3 | Commit a publication with its work and retry incomplete sends. | [RivalMessaging](../apps/server/application/src/main/java/com/kilovista/rival/internal/RivalMessaging.java) | [Test offline submission](#java-tests) |
| Apache Kafka broker 4.2.2 | Deliver portions across four partitions and return scores on a separate topic. | [Broker](../compose.yaml) | [View lag with telemetry](http://127.0.0.1:3000/d/rival?kiosk) |
| Spring for Apache Kafka 4.1.4 | Run four listeners per worker and acknowledge each record separately. Send invalid work immediately and other failures after three attempts to `rival.portions.dlt`. The server fails the run only if that portion is still pending in the current attempt. | [Worker](../apps/server/worker/src/main/java/io/kilovista/worker/RivalWorker.java) and [server](../apps/server/application/src/main/java/com/kilovista/rival/internal/RivalMessaging.java) | `./gradlew rivalIntegrationTest --tests '*poisonThenHealthy'` |
| Spring Boot worker 4.1.4 | Score portions in a separate JVM without HTTP or database access. | [RivalWorker](../apps/server/worker/src/main/java/io/kilovista/worker/RivalWorker.java) | [Kill a worker in a test](#java-tests) |
| SSE on Java 25 virtual threads | Serve up to 128 readers. Local commits wake them. Readers of one run share a page and check for missed updates every five seconds. | [Writers](../apps/server/application/src/main/java/com/kilovista/result/internal/RunProgressConfiguration.java) and [stream](../apps/server/application/src/main/java/com/kilovista/result/internal/RunProgressStreamService.java) | [Run the stream tests](#java-tests) |

A portion covers a group of plans and a range of days. If a worker dies,
the server keeps completed portions. The engine merges scores by plan and
day, then ranks plans in a stable order. See [recovery](server.md#rival-recovery).

## Trace a challenge

[Start telemetry](installation.md#trace-a-rival-game) and submit a game.
In Grafana, follow a worker span to the server’s choice of survivors.

| Technology and version | Its job in the game | Where in the code | See it work |
| --- | --- | --- | --- |
| Micrometer 1.17.4 and Micrometer Tracing 1.7.4 | Name spans `rival.submit`, `compute round N` and `choose after round N`. Carry the submit span’s `traceparent` through PostgreSQL and Kafka headers. | [Server](../apps/server/application/src/main/java/com/kilovista/rival/internal/RivalCoordinator.java) and [worker](../apps/server/worker/src/main/java/io/kilovista/worker/RivalWorker.java) | [Inspect the span assertions](../apps/server/application/src/test/java/com/kilovista/rival/internal/RivalTelemetry.java) |
| OpenTelemetry SDK 1.62.0 | Export spans from both JVMs to Tempo. | [Export settings](../apps/server/application/src/main/resources/application-telemetry.properties) | [Open the trace](http://127.0.0.1:3000/d/rival?kiosk) |
| Tempo 3.1.2 | Store the spans for each round. | [Tempo configuration](../observability/tempo.yaml) | Expand a compute span. |
| Prometheus 3.17.0 | Record listener counts and Kafka lag. | [Metric queries](../observability/rival.json) | [See **Portions waiting in Kafka**](http://127.0.0.1:3000/d/rival?kiosk). |
| Grafana 12.4.18 | Use the run’s trace ID to show the search alongside worker activity. | [Data sources](../observability/datasources.yaml) | [Open the dashboard](http://127.0.0.1:3000/d/rival?kiosk) |

![One challenge in Grafana. The worker computes round 1, the server chooses the surviving plans in 32 ms and the worker starts round 2.](images/rival-trace.webp)

## Measure the engine

| Technology and version | Its job in the game | Where in the code | See it work |
| --- | --- | --- | --- |
| JMH 1.37 | Time scoring one portion and choosing survivors separately. | [RivalBenchmark](../apps/server/engine/src/jmh/java/com/kilovista/engine/RivalBenchmark.java) | `./gradlew engineBenchmark` |
| JDK Flight Recorder 25 | Match CPU samples to a portion’s plan and day counts. | [Finale](../apps/server/engine/src/main/java/com/kilovista/engine/world/district/Finale.java) | [Record a portion](#flight-recording) |
| DuckDB JDBC 2.0.1.0 and Parquet | Count affordable plans at each star threshold without replaying every day for each query. | [BalanceReport](../apps/server/engine/src/tuning/java/com/kilovista/engine/world/district/BalanceReport.java) | `./gradlew balanceReport` |

### Reference measurements

Temurin 25.0.4.1, 14 cores, one benchmark thread. Each cell gives mean
milliseconds per operation ± JMH’s 99.9% error margin. All cases share
one JVM (`-f 0`). Each has three warmups and seven measurements of 500 ms each.
Use these figures as a local reference. They exclude history setup, HTTP,
Kafka and PostgreSQL and do not measure variation between JVM launches.

| Operation | Empty plan | Attentive plan |
| --- | ---: | ---: |
| Choose after round 1 | 7.922 ± 0.093 | 7.120 ± 0.183 |
| Choose after round 2 | 21.564 ± 0.825 | 11.405 ± 0.364 |
| Score a round 1 portion | 34.917 ± 0.293 | 35.336 ± 0.615 |
| Score a final round portion | 74.679 ± 0.979 | 75.114 ± 1.594 |

The empty plan buys nothing (seed 1). The attentive plan buys both
coordinators in autumn, both estate batteries in spring and a substation
upgrade in the finale (seed 2). Each scoring case runs the first portion
of its round. Repeat on a quiet machine without a recording.

### Flight recording

Run `jcmd -l` during a benchmark. Replace PID with the number beside
`org.openjdk.jmh.Main`. Wait for the recording to finish before reading it.

```sh
jcmd PID JFR.start settings=profile duration=30s filename=/tmp/rival.jfr
jfr print --events kilovista.RivalPortion /tmp/rival.jfr
jfr view hot-methods /tmp/rival.jfr
```

### Balance report

Run `./gradlew balanceReport` and open `build/balance/report.md`. For seed 1, the first
table shows 101 affordable plans that earn three stars. The task reuses
Parquet for the same rules number and seed. Use `-Pseed=2` for another seed
or `-Pfresh` after editing the physics. Add a numbered query beside
[00.sql](../apps/server/engine/src/tuning/resources/00.sql). Put a one-line
recommendation in a leading SQL comment. Files run in name order.

## Java tests

| Technology and version | Its job in the game | Where in the code | See it work |
| --- | --- | --- | --- |
| JUnit 6.1.3 | Repeat random inputs from a fixed seed and check campaign scoring. | [RandomCases](../apps/server/engine/src/test/java/com/kilovista/engine/RandomCases.java) | `./gradlew :apps:server:engine:test --tests '*YearTest'` |
| JUnit 6.1.3 and reference data | Compare solar angles, coefficients and power against independent values. | [PV cases](../validation/cases/pv/1.0.0/README.md) | `./gradlew :apps:server:engine:test --tests '*.pv.*'` |
| Testcontainers 2.0.5 | Start PostgreSQL and Kafka, submit offline, kill worker JVMs and check recovery. | [RivalIntegrationTest](../apps/server/application/src/test/java/com/kilovista/rival/internal/RivalIntegrationTest.java) | `./gradlew rivalIntegrationTest` |
| OpenAPI 3.1.1, MockMvc 7.0.12 and Ajv 8.21.0 | MockMvc exercises controller routes. Ajv validates the responses against the OpenAPI schemas. | [OpenApiContractTest](../apps/server/application/src/test/java/com/kilovista/rival/internal/OpenApiContractTest.java) and [validator](../tools/openapi/check-responses.mjs) | [Run the contract test](development.md#change-an-endpoint) |

Run the boundary and stream tests together without starting containers.

```sh
./gradlew :apps:server:application:test -x rivalIntegrationTest \
  --tests '*ArchitectureTest' --tests '*ModularityTest' --tests '*ProgressStreamTest'
```

## Java checks and builds

| Technology and version | Its job in the game | Where in the code | See it work |
| --- | --- | --- | --- |
| ArchUnit 1.5.0 and Modulith 2.1.3 | Reject framework dependencies in the engine and access to result internals. | [ArchitectureTest](../apps/server/application/src/test/java/com/kilovista/ArchitectureTest.java) | [Run the boundary tests](#java-tests) |
| Error Prone 2.50.0, NullAway 0.14.1 and JSpecify 1.0 | Catch Java mistakes and check null safety in packages marked `@NullMarked`. | [Compiler settings](../build.gradle.kts) | `./gradlew compileJava` |
| PMD 7.27.0 and CPD | Check complexity and detect duplicated blocks of 100 tokens or more. | [Rules](../config/pmd/ruleset.xml) and [CPD](../tools/quality/DuplicateCode.java) | `./gradlew pmdMain duplicateCode` |
| Spotless 8.10.2 and Checkstyle 14.1.0 | Check Java formatting and style. | [Style rules](../config/checkstyle/checkstyle.xml) | `./gradlew spotlessCheck checkstyleMain` |
| JaCoCo 0.8.15 | Require 80% line and branch coverage in each module. | [Coverage thresholds](../build.gradle.kts) | `./gradlew check` |
| Gradle 9.7.1 | Lock dependency versions per module and build separate server and worker jars. | [Build](../build.gradle.kts) and [server lockfile](../apps/server/application/gradle.lockfile) | `./gradlew bootJar` |
| Spring Boot Actuator 4.1.4 | Expose the readiness probe that Compose checks before marking the server healthy. | [Health check](../compose.yaml) | [Check readiness](http://127.0.0.1:8080/actuator/health/readiness) |
| Docker Compose with `--wait` | Start the web app, API and database and wait for their health checks. | [Services](../compose.yaml) | `docker compose up --build --wait` |

## Web client

The browser app is a client of the same API. It draws the neighbourhood,
plays the replays and keeps finished years on the device.

| Technology and version | Its job in the game | Where in the code | See it work |
| --- | --- | --- | --- |
| React 19.3.1 and TypeScript 7.1.2 | Show the season plan, results and finale. Update the race from progress events. | [Finale](../apps/web/src/world/game/Finale.tsx) and [use-rival](../apps/web/src/world/game/use-rival.ts) | [Follow a challenge](screens.md#rival-comparison) |
| Three.js 0.188.0 and React Three Fiber 9.8.2 | Draw the grid, houses and cars, and redraw only when something changes. Recover when a lost WebGL context returns. | [WorldScene](../apps/web/src/world/WorldScene.tsx) and [context check](../apps/web/src/world/webgl-context.tsx) | [Open Estate A](http://127.0.0.1:4183/?world=estate) |
| Generated TypeScript client | Submit challenges and read progress through typed methods generated from OpenAPI. | [Client](../apps/web/src/api/client.ts) and [generator](../tools/openapi/generate-client.mjs) | `pnpm check:openapi` |
| Fetch streams | Read progress as it arrives. After a dropped connection, send `Last-Event-ID` to continue from the last event. | [use-rival](../apps/web/src/world/game/use-rival.ts) | [Follow a challenge](screens.md#rival-comparison) |
| `requestAnimationFrame` | Move the clock, light and energy flow smoothly between the 15-minute samples. | [display-clock](../apps/web/src/world/display-clock.ts) | [Play a day](screens.md#playback) |
| Web Storage | Keep finished years in this browser. A 16-character code with a checksum carries a year to another player. | [year-store](../apps/web/src/world/game/year-store.ts) and [year-code](../apps/web/src/world/game/year-code.ts) | [Open My years](local-data.md#my-years) |
| History API | Give map views their own address and make the Back button return to the previous screen. | [change-level](../apps/web/src/world/change-level.ts) | [Free play and case addresses](navigation.md#addresses) |
| i18next 27.2.17 and react-i18next 18.0.5 | Switch between English and Polish during play. Typed keys turn a missing text into a compile error. | [Resources](../apps/web/src/i18n/resources.ts) and [key types](../apps/web/src/i18n/i18next.d.ts) | Choose **Polski** in [Settings](languages.md#settings). |
| nginx on Alpine, pinned by digest | Serve the built app and proxy `/api/`, including progress streams, to Spring MVC. | [nginx configuration](../apps/web/nginx.conf) | [Read rules through nginx](http://127.0.0.1:4183/api/v1/campaign/rules) |

## Web tests

| Technology and version | Its job in the game | Where in the code | See it work |
| --- | --- | --- | --- |
| Vitest 5.1.2, Testing Library 16.3.3 and jsdom 31.3.0 | Render screens without a browser and use them by role and name. | [Case tests](../apps/web/src/world/game/Case.test.tsx) | `pnpm --filter @kilovista/web test Case.test.tsx` |
| Playwright Core 1.66.1 | Play in headless Chrome and Firefox. Check navigation, saved years, replays and layout. | [Year tests](../apps/web/src/world/game/Years.browser.test.ts) | [Run the browser suite](development.md#browser-and-api-tests) |
| axe-core 4.14.1 | Reject accessibility violations on the welcome screen, map and cases. | [Welcome tests](../apps/web/src/world/game/Welcome.browser.test.ts) | `pnpm --filter @kilovista/web test WorldEstate.test.tsx` |
| V8 coverage 5.1.2 | Require 80% line, branch, function and statement coverage. | [Coverage thresholds](../apps/web/vite.config.ts) | `pnpm check:test` |

## Web checks and builds

| Technology and version | Its job in the game | Where in the code | See it work |
| --- | --- | --- | --- |
| Vite 8.4.6 | Bundle the app for nginx. Load the game and each case scene only when needed. | [Web build](../apps/web/Dockerfile) | `pnpm check:build` |
| pnpm 12.31.0 | Lock web dependencies and report known vulnerabilities. Corepack reads the pinned version. | [Package file](../package.json) and [lockfile](../pnpm-lock.yaml) | `pnpm audit` |
| Oxlint 1.99.0 and Oxfmt 0.84.0 | Check hook dependencies, accessibility and floating promises with type information. Keep one format. | [Lint rules](../.oxlintrc.json) | `pnpm check:lint && pnpm check:format` |
| fallow 4.0.1 | Reject unused code, import cycles, overly complex functions and duplicated blocks. | [Scans](../tools/quality/run-fallow.mjs) | `pnpm check:fallow` |
| git-cliff 2.14.2 | Turn commits into a changelog section for each release. | [Sections](../cliff.toml) | `pnpm changelog` |
| Node.js 24 scripts | Require shared colour and type tokens in the styles and complete English and Polish texts. | [UI tokens](../tools/quality/ui-tokens.mjs) and [translations](../tools/quality/i18n-resources.mjs) | `pnpm check:ui-tokens && pnpm check:i18n` |
