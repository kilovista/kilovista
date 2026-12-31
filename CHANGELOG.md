<!--
SPDX-FileCopyrightText: 2026 Kilovista contributors
SPDX-License-Identifier: CC-BY-4.0
-->

# Changelog

All notable changes to Kilovista will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project follows
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.1] - 2026-12-31

### Changed

- Previewing an upgrade in **Riverside in five years** now calculates the
  forecast without replaying all 1,000 days.
- On the finale board, hold a day to preview it or tap to open it. With a
  keyboard, use the arrow keys to select a day and Enter or Space to open it.

### Fixed

- Queued rival challenges survive a server restart. The server retries
  saving results after a temporary database outage. If the connection
  drops, the progress display catches up when you reconnect.
- Saving, renaming or deleting a year in **My years** preserves entries from
  other versions of the game. An unreadable archive stays untouched.
- Changing a charging schedule now updates the rest of the day's energy use
  and bill. A full battery can no longer start above its capacity.
- If a screen fails to load, you can reload the page or return to Start.

### Security

- The web app and API check that requests use a local host name. The optional
  Grafana dashboard now has read-only access to the data it displays.
- Updated server and worker dependencies and the base images for all three
  applications.

## [1.0.0] - 2026-12-28

### Added

- Riverside, one zoomable neighbourhood with its own sky, grid and residents.
- A year from autumn to summer: buy upgrades, test the plan on three days and
  carry equipment and savings over.
- Riverside in five years, a finale that plays one plan over 1,000 days.
- Six residents’ cases, the first of them a tutorial, and free play.
- Results that show the goals met, what went wrong and what to try next.
- An optional rival that searches for a better year.
- My years, which keeps finished years in the browser and shares them as codes.
- English and Polish, with a choice of currency (EUR, USD or PLN), clock, units
  and grid voltage.
