<!--
SPDX-FileCopyrightText: 2026 Kilovista contributors
SPDX-License-Identifier: CC-BY-4.0
-->

# Development

Use JDK 25, Node.js 24 or newer, pnpm 12.31.0 and Docker. Run commands from
the repository root. `pnpm install --frozen-lockfile` installs dependencies.
The prepare script sets Git’s hooks path to [.githooks](../.githooks).
The commit-msg hook checks Conventional Commits.

## Project goals for reviewers and agents

Kilovista is a playable demonstration of Java backend technologies. The rival
gives Spring MVC, Spring Modulith, PostgreSQL, Kafka, a separate Java worker,
server-sent events and distributed tracing a shared use case. Follow a
[challenge](tech-stack.md) from submission to its final score. Try restarting
a worker mid-round or reconnecting the browser while results arrive.

The frontend also demonstrates React, TypeScript and interactive 3D rendering.
A player should be able to inspect the same simulation through a scene,
a keyboard-accessible control or the HTTP API. The [game rules](simulation.md)
and reproducible results matter across all three.

When reviewing a change, identify a concrete failure, maintenance cost or
measured bottleneck. The number of technologies is intentional. A useful
simplification keeps the relevant behavior observable and testable. For
example, check that a duplicate score advances a round only once and that
a database outage cannot lose a result.

Use the [local installation](installation.md) as the baseline. Distinguish
bugs in that setup from requirements for a shared service. Preserve the
engine boundary, game rules and quality gates. Add a regression test for
each confirmed failure and explain any deliberate trade-off.

## Run from source

Start PostgreSQL, then run the server in the foreground.

```sh
docker compose up --detach --wait database
./gradlew :apps:server:application:bootRun
```

In another terminal, run `pnpm --filter @kilovista/web dev` and open the URL
Vite prints. Vite proxies `/api` to `http://127.0.0.1:8080`. If you change
[`KILOVISTA_DB_PORT`](installation.md#build-from-source), set `SPRING_DATASOURCE_URL`
to `jdbc:postgresql://localhost:PORT/kilovista` with that port before starting the server.

For rival games, run Kafka on `localhost:9092` with automatic topic creation
and `num.partitions=4`. Start `./gradlew :apps:server:worker:bootRun`
in another terminal. For a different
broker address, set `SPRING_KAFKA_BOOTSTRAP_SERVERS` for both Java processes.
The [Compose broker](installation.md#optional-rival) is internal to its network.

## Repository map

- [engine](../apps/server/engine/src) calculates loads, bills and scores.
  Its runtime classpath has no external dependencies. The [offline tools](../apps/server/engine/src/tools/java)
  use Jackson to write preview data and produce the campaign and case tables.
  JaCoCo counts their classes in the engine coverage checks. Tests and
  benchmarks run without Spring.
- [application](../apps/server/application/src/main/java/com/kilovista) hosts
  the server. The simulation module serves stateless game reads. The result module
  owns run records, progress history and retention. The rival module owns search
  data, writes through `JobResults` and streams committed events through `JobProgress`.
- [messaging](../apps/server/messaging/src) defines the Kafka topics, keys,
  headers and JSON settings used by the server and worker.
- [worker](../apps/server/worker/src) scores portions in a separate JVM.
  Its package `io.kilovista.worker` sits outside `com.kilovista` so server
  component scanning and Modulith exclude it.
- [web](../apps/web/src) holds navigation, the game in `world`, translations
  in `i18n` and the generated API client. Update English and Polish together.
  The opening screen and error controls load independently of the 3D scene.
  Keep [case IDs](../apps/web/src/world/game/case-id.ts) available to the
  router without importing the case components. Vite builds separate files
  for Three.js and the two district profiles so browsers can reuse them when
  only the game code changes.

## Checks

Run `pnpm check` then `./gradlew check` in sequence. The first checks formatting,
client generation, lint, translations, UI tokens, types, the web build and
Vitest coverage. It also checks licences, repository size, JSON and source
limits, PMD suppressions, tooling tests, dead code and duplication.

Gradle compiles with Error Prone and NullAway. Mark each new production
package with `@NullMarked` in `package-info.java` so NullAway checks it.
[ArchitectureTest](../apps/server/application/src/test/java/com/kilovista/ArchitectureTest.java)
verifies package coverage and module boundaries. Gradle also runs HTTP contract
tests, worker recovery tests with Testcontainers, formatting, Checkstyle,
PMD, duplication and coverage checks. To run one test,
use `./gradlew :apps:server:engine:test --tests '*YearTest.pinsTrialDaysAndPrices'`.
[CI](../.github/workflows/ci.yml) tests pushes to `main` and pull requests to
`main`. A `v*` tag starts a [release](#make-a-release).

GitHub’s runners have no graphics card, so CI sets `VITE_KILOVISTA_PLAYBACK=skip`
and leaves out the browser tests that play animations. Run the full browser
suite locally before a push.

## Browser and API tests

Install Chrome and use `pnpm --filter @kilovista/web exec playwright-core install firefox`
for Playwright’s Firefox. The disposable stack uses its own project and ports.
Run the suites one at a time. The last command deletes the test volume.
Run it even if a test fails.

```sh
pnpm stack:test
export VITE_KILOVISTA_WEB_URL=http://127.0.0.1:24183
KILOVISTA_WEB_URL=$VITE_KILOVISTA_WEB_URL KILOVISTA_API_BASE_URL=http://127.0.0.1:28080 node tools/release/check-stack.mjs
VITE_KILOVISTA_API_BASE_URL=http://127.0.0.1:28080 pnpm --filter @kilovista/web test integration.test.ts
VITE_KILOVISTA_BROWSER=chrome pnpm --filter @kilovista/web test browser.test.ts --no-file-parallelism
VITE_KILOVISTA_BROWSER=firefox pnpm --filter @kilovista/web test browser.test.ts --no-file-parallelism
pnpm stack:test:down
```

## Product images

Start the disposable stack with `pnpm stack:test`. Run `pnpm images` with Chrome
installed, inspect the [gallery](gallery.md) and the [social preview](images/kilovista.jpg),
then remove the stack with `pnpm stack:test:down`.

Use `pnpm images start season-plan` to capture individual screens. Run
`pnpm images kilovista` for the social preview alone. Set `KILOVISTA_WEB_URL` to capture
another running instance instead of `http://127.0.0.1:24183`.

On GitHub, upload `docs/images/kilovista.jpg` under
**Settings > General > Social preview**. Use `docs/images/avatar.png`, made
from the site icon, as the profile picture.

## Change an endpoint

Edit the MVC controller and [OpenAPI document](../validation/openapi/1.0.0/openapi.json).
For stream events also edit the [progress schema](../validation/schema/result/1.0.0/progress-event.schema.json).
Run `pnpm generate:openapi` and review `apps/web/src/api/client.ts`.
Cover every route, status, required header and response body in `OpenApiContractTest`.
Gradle invokes Node and Ajv for the captured MockMvc responses. Run
`pnpm install --frozen-lockfile` before the application tests.
For game reads, keep cache keys complete and bump the representation version in
[SimulationResponses](../apps/server/application/src/main/java/com/kilovista/simulation/internal/SimulationResponses.java)
when an output changes independently of the rules version. Run
`./gradlew :apps:server:application:test --tests '*OpenApiContractTest' -x rivalIntegrationTest`
to skip the container suite during this check.

## Change the rules

1. Edit the [campaign model](../apps/server/engine/src/main/java/com/kilovista/engine/world/district).
   Check prices, weather and scores. Run `YearTest.pinsTrialDaysAndPrices`
   and review any digest change. It covers prices, finale rules, four day strings
   and the eight combinations of seasonal goals.
2. Raise [RivalMatch.VERSION](../apps/server/engine/src/main/java/com/kilovista/engine/RivalMatch.java)
   and update the expected `version:digest` in
   [YearTest](../apps/server/engine/src/test/java/com/kilovista/engine/world/district/YearTest.java).
   Update the work message in [RivalWorkerTest](../apps/server/worker/src/test/java/io/kilovista/worker/RivalWorkerTest.java)
   and all four OpenAPI version constants. Regenerate the client.
3. Set the same number in [year-store.ts](../apps/web/src/world/game/year-store.ts).
   Otherwise new years fail validation. Update web fixtures, mismatch tests
   and the codes in `Years.browser.test.ts` and `Header.browser.test.ts`
   using [year-code.ts](../apps/web/src/world/game/year-code.ts).
   The code reserves four bits for the rules number. Test save, reload,
   import and challenge with the server and worker built together.

Run `./gradlew worldCampaignTable` for `build/world-campaign/plan-table.md`.
For the five cases after the tutorial, run
`./gradlew caseTable frostTable roofTable quarterTable lateTable` and inspect
`build/world-cases/`. Use the [balance report](tech-stack.md#balance-report)
to compare finale plans.

Run `./gradlew rivalTable` to compare the rival with exhaustive play.
Add `--args=stage` for stage counts or `--args=timing` for cold and warm runs.

After changing the estate or district model, regenerate the bundled days with
`./gradlew :apps:server:engine:worldPreview :apps:server:engine:worldDistrictPreview`.
The tasks write to `apps/web/src/world/data`.

## Data and dependencies

Keep [reference cases](../validation/README.md) small. Document provenance,
licence, inputs and tolerances. Reproduce expected values independently.
Verify checksums and regenerate large outputs under `build/`. The repository limit is 8 MiB
for tracked files. Keep flight recordings outside Git.

Commit `pnpm-lock.yaml` with package changes. Run `pnpm outdated` and
`pnpm audit` after updating. pnpm holds back releases younger than a day.
Use Gradle’s `--write-locks` on tasks that resolve changed configurations.
Review each module’s `gradle.lockfile`. Check image tags and digests together
in Compose, Dockerfiles and the disposable PostgreSQL and Kafka test fixtures.
Update the versions in [the technology stack](tech-stack.md) in the same commit.

Keep the application version in sync in [package.json](../package.json),
[the web package](../apps/web/package.json) and [Gradle](../build.gradle.kts).

CI runs `pnpm audit` and scans the three application images with Trivy.
Fixable high and critical image findings block release. The release maintainer
checks each affected dependency path, upgrades the parent or adds a narrow
constraint, rebuilds and scans again. Track upstream issues without a fix
until a patched release is available.

## Make a release

git-cliff turns the commits since the last tag into a
[changelog](../CHANGELOG.md) section. `feat` goes to Added, `fix` to Fixed,
`fix(security)` to Security, and `perf`, `refactor` and `revert` to Changed.
It leaves out other types unless they break compatibility.

1. Preview the section with `pnpm changelog`.
2. Set the new version in the three files above.
3. Write the section with `pnpm changelog --prepend CHANGELOG.md --tag v1.1.0`,
   then edit it for players.
4. Check it with `node tools/release/notes.mjs v1.1.0` and commit.
5. Tag that commit `v1.1.0` and push the tag.

Configure required reviewers on the GitHub `release` environment to require
approval before publishing images. The release job verifies the attested
images against the tag and source commit, tests the pinned Compose file and
attests that file before attaching it to the release. See
[installation](installation.md#verify-a-release).

The [release workflow](../.github/workflows/release.yml) stops if a version or the
changelog section is missing or a CI check fails. It publishes the server, worker
and web images to GitHub Packages for amd64 and arm64, then creates the GitHub
release with the notes from the changelog. A tag such as `v1.1.0-rc.1` creates
a pre-release. Only a full release moves the `latest` images that players pull.
Run the workflow by hand on `main` to publish images tagged `main` instead.
