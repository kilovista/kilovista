<!--
SPDX-FileCopyrightText: 2026 Kilovista contributors
SPDX-License-Identifier: CC-BY-4.0
-->

# Kilovista

Run the grid in Riverside. Get every car ready by morning without overloading it.

![Riverside at dusk with the two estates, Block C and the Start controls](docs/images/start.webp)

[View the gallery](docs/gallery.md)

## Start

For a [reproducible installation](docs/installation.md#verify-a-release), use a
release with an attested Compose file. To follow the latest images instead,
run these commands in an empty folder with Docker running.

```sh
curl -fsSLo kilovista.yaml https://raw.githubusercontent.com/kilovista/kilovista/main/compose.yaml
docker compose -f kilovista.yaml config --images
docker compose -f kilovista.yaml up --pull always --wait
```

Open <http://127.0.0.1:4183>. Run `docker compose -f kilovista.yaml --profile rival down` to stop and
keep your data. See [installation](docs/installation.md) and
[local backups](docs/local-data.md).

To build the game yourself, clone the repository and run this from its root.

```sh
docker compose up --build --wait
```

## Play

Choose a pin on the Riverside map or **Play a year in Riverside**.
**How to play** brings back the welcome.

- Try six **Residents’ cases**. Charge one car or share power in Block C,
  heat a house before the frost, turn solar panels, charge the bakery’s
  vans or keep a nurse’s car ready for a call.
- Play from autumn to summer. Check the hardest day, spend credits on
  upgrades and test the plan on three days. Equipment and savings carry over.
- Results show which goals you met, what went wrong and what to try next.
- In **Free play**, change timers and home battery use, then follow the
  load from a house to the substation.

After summer, take one plan into **Riverside in five years**. Check the
forecast, play 1,000 days and click a red dot to see what went wrong.
With the [optional rival](docs/installation.md#optional-rival), compare both
plans on one board and try the changes the rival suggests.

Open **My years** on Start to revisit finished finales in this browser.
See what went wrong, try a suggested change or compare two plans on the
same days. Copy a code to share a year.

The data is synthetic and the grid model is educational.

## How it is built

Kilovista is a playable [Java backend showcase](docs/development.md#project-goals-for-reviewers-and-agents)
with a React and TypeScript frontend. The Spring server and the rival worker
share a Java simulation engine.
Follow a challenge from Spring MVC through PostgreSQL and
Kafka in the [technology stack](docs/tech-stack.md). It includes a benchmark
and instructions for profiling the benchmark with JDK Flight Recorder.

[Development](docs/development.md) · [Game and API](docs/README.md) ·
[Changelog](CHANGELOG.md) · [Licences](LICENSING.md)
