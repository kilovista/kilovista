<!--
SPDX-FileCopyrightText: 2026 Kilovista contributors
SPDX-License-Identifier: CC-BY-4.0
-->

# Frontend languages

The browser UI supports English (`en`) and Polish (`pl`). Both sets of JSON
resources ship with the application. Selecting a language needs no network
request. English resources define the typed key vocabulary and provide fallback.

Startup uses a valid manual choice from `localStorage` under
`kilovista.language`. Otherwise it takes the first supported browser preference,
including regional variants such as `pl-PL`, and defaults to English. Blocked
storage leaves browser detection and language changes available for the current
page. Only an explicit selection is saved.

## Settings

The gear button in the header opens Settings. Tab moves between options.
Enter or Space selects one. Escape closes the panel and returns focus to
the button. Clicking or moving focus outside also closes it. Changes apply
during play without restarting the simulation. English and Polski also set
the document language and title.

Each explicit choice overrides its own default. The browser stores currency
in `kilovista.currency` (`EUR`, `USD`, `PLN`), clock format in `kilovista.clock`
(`24`, `12`) and units in `kilovista.units` (`metric`, `us`). Invalid values
fall back to the defaults. With storage blocked, choices last for the page.

- Warsaw uses PLN and metric units. US time zones use USD and US units.
  Other regions use EUR and metric units. If the time zone is unavailable,
  UTC, GMT or an `Etc/` zone, the first browser locale supplies the region.
  Plain `pl` counts as Poland.
- European time zones use a 24-hour clock. Elsewhere the first browser
  locale sets the hour cycle, with 24 hours as the fallback. For example,
  `en-US` uses 12 hours in New York and 24 hours in Warsaw.
- The simulation keeps Warsaw time. Live clocks include minutes. In
  12-hour labels, whole hours can omit minutes and ranges can share AM or PM.

## Translation checks

Every UI text change updates EN and PL in the same commit, including accessible
labels and changes to meaning that keep the same keys. `pnpm check:i18n` runs in
`pnpm check`. It checks namespaces, semantic keys, nonempty text, interpolation
parameters and locale-specific plural categories. Explicit zero forms are kept
when present. The check rejects literal currency symbols, PLN, zł, °C, °F and
clock times such as 22:00 in translations. Review both languages for meaning and tone.

## Polish wording

The tutorial explains actions and consequences in ordinary language. Describe how much
energy the car still needs, which hours allow charging and when the house exceeds
its power limit. Keep kW and kWh distinct. Pass amounts, clock times and
temperatures as formatted parameters. Never write them in the JSON.
Say explicitly when a displayed amount is the
whole-house bill rather than the cost of charging alone. Keep technical model
terms in **Bill and model notes** and explain unfamiliar abbreviations when needed.
Review Polish messages with actual interpolated values and plan names in the
running app. Reading a JSON template alone can miss awkward grammar.
