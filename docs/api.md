<!--
SPDX-FileCopyrightText: 2026 Kilovista contributors
SPDX-License-Identifier: CC-BY-4.0
-->

# Riverside HTTP API

See the [simulation assumptions](simulation.md). GET requests for days, cases, rules,
plans, weather and finales return a weak ETag. Send it in `If-None-Match` to revalidate (304).
The server validates inputs first. A matching tag skips simulation even after a
restart or cache eviction.

Bills, savings and electricity rates use game price units. One unit equals
1 PLN, 0.25 EUR or 0.25 USD. Rates are per kWh. The browser converts amounts
for display. Campaign purchases use separate credits.

## Read the house case

```sh
curl -fsS http://127.0.0.1:8080/api/v1/campaign/tutorial
```

This read-only GET returns all eleven hourly starts from 19:00 through 05:00.
Use `houseIndex` in Estate A. All steps count from zero at Warsaw noon on the returned
`start` date. The rate is `nightPerKwh` from `nightStartStep` up to but excluding
`dayStartStep` and `dayPerKwh` otherwise. Heater and visit windows also exclude their end step.

Each choice has a `bill` and 96 quarter-hour readings. Signed `houseW` includes the car and heater
(positive import, negative export). `carW` is mean AC input. `carEnergyWh` gives battery
energy at interval end, so index `departureStep - 1` holds `departureWh`. The target is
`arrivalWh + needWh`. The first maximum import sets `peakStep`. Use `limitStar` for
connection compliance, `carStar` for readiness and `billStar` for a ready car whose bill matches
the [reference bill](simulation.md#one-car-one-night) within tolerance. An overload
can still earn the bill star. The house tag, power reading and trace show overloads in red.

## Read a resident’s case

```sh
curl -fsS http://127.0.0.1:8080/api/v1/cases
curl -fsS http://127.0.0.1:8080/api/v1/cases/eight-cars
```

The list returns the five ids after **One car, one night**. Use one in
`GET /api/v1/cases/{id}` for every choice and its replay. An unknown id returns HTTP 404
with `{"code":"case-not-found"}`.

Each answer contains `id`, `stepMinutes` (15), `startStep` and exclusive `endStep`
from Warsaw noon. Each choice’s two zero-based `positions` index the ordered
`values` of the two `settings`. The three `scores` follow the order of `goals`.
Each goal has a `key`, `limit` and `comparison` (`<`, `<=` or `>=`). Use the model’s
`earned` flag. Values retain model precision. An earned score has a null `cause`.
For example, the readiness score at `[2,4]` (earliest departure, 22:00) is

```json
{"value":7,"earned":false,"cause":{"key":"priority","step":70,"amount":15480,"subject":6}}
```

Here car 6 lacks 15,480 Wh at departure. The subject is a car or night number,
or zero when inapplicable. Amounts use the goal units except for missing car Wh
and the worst call’s energy shortfall in kWh. Aggregate losses use the end of
the assessed window as their step.

Shared `facts` and choice `series` contain integer rows. Replay index zero starts
at `startStep`. Power covers the interval. Energy and indoor temperatures are
end readings. The following keys identify each model’s rows and settings.

- `eight-cars` runs from step 16 to 72. Facts give `baseW` and parallel visit
  columns `car`, `arrival`, `departure`, `needWh`. Read `loadW` and each car’s
  power and delivered energy, for example `car6W` and `car6Wh`.
- `before-the-frost` shares `outdoorC100`. Read `airC100`, `wallC100`, `pumpW`
  and `loadW`. Temperatures are hundredths of °C.
- `east-west-roof` shares street `loadW` and sun `azimuth100` in hundredths of
  a degree. Read `madeW`, `usedW` and `gridW` (positive import, negative export).
  The second setting gives panels per roof. South 14 covers 41% of dinner use.
  South 22 exports 46.2 kW at 13:00 (step 4). West 14 produces 18.8, 14.8,
  10.4, 6.0 and 2.3 kW at half-hour intervals from 18:00 to 20:00.
  Its street switches from export to import at step 25 (18:15).
- `dearest-quarter-hour` shares `bakeryW` including `ovenW`. Read `vansW` and
  `vansWh` against the selected `orderKw`. The peak minus order must be at most zero.
- `nurse-on-call` includes a 365-character `year` (`R` ready, `M` missed).
  `details` gives one-based `night`, `callStep` (96 for no call) and `distanceKm`.
  Read `houseW`, `carW` (positive charging, negative discharge) and `batteryWh`.
  Other cases return an empty year string and empty details object.

## Read a Riverside campaign plan

```sh
curl -fsS http://127.0.0.1:8080/api/v1/campaign/rules
curl -fsS http://127.0.0.1:8080/api/v1/campaign/plans/AUTUMN-half-spread-CA-BB
```

Join the season (`AUTUMN`, `WINTER`, `SPRING`, `SUMMER`), night share (`half`, `full`),
timers (`sync`, `spread`) and zero or more distinct price keys with hyphens.
Invalid settings, unknown items and duplicates return HTTP 400 with `campaign-plan-invalid`.
The server accepts equipment above the current budget. The client checks affordability.

The first of four entries in `days` is the typical forecast. The rest follow the rules’ draw order.
Each day reports its total in `bill.total`. The plan’s `bill` covers the season.
The separate `hardDay` identifies the higher-risk weather scenario, its controlling
site and quarter, and whether that peak includes the 22:00 import allowance (`late`).
Its four sites each return `readings`, a signed `peak`, its `step` and the higher risk
across import and export (`SAFE`, `EDGE` or `OVER`). Each peak is the largest magnitude
among readings carrying that risk, with its sign preserved. Equal readings use the
earlier step. Only the draws determine grid and car goals.
Each site has 96 signed relative readings at full precision. Negative values mean export.
Each day, including `hardDay`, gives the charge of each installed battery in
`charge` as a percentage at the start of each quarter hour.

When equipment explains an overload, `reason` gives the key, site and quarter. Otherwise `reason` is null.

## Read a free-play district day

```sh
curl -fsS http://127.0.0.1:8080/api/v1/world/days/55-staggered-25
```

Join the night percentage (0 through 100 in steps of 5), timer mode
(`synchronised`, `staggered` or `coordinated`) and home battery percentage
(0 through 100 in steps of 25) with hyphens. Use decimal integers without
leading zeros. Invalid selections return HTTP 400 with `world-day-invalid`.

The district seed is 2026. One GET returns all 96 quarter-hours for the
substation, both estates and Block C. The generated client provides `getWorldDay(selection)`.

- `start`, `timeZone` and `stepMinutes` define the time axis.
  `substationRatio` gives loading relative to the substation rating.
- `estateA` and `estateB` contain `transformerRatio`, `feederRatios`,
  `houses`, `cars` and `estateCost`. Each feeder has its own series.
  Houses use local index order. Match cars to houses by `houseId`.
- Each house gives its position, feeder, PV presence, `baseW`, `pvW`,
  `batteryW`, `netW` and `cost`. Positive battery power means charging.
  Positive net power means import.
- Each estate car gives `arrival`, `departure`, `needWh`, `shortWh`,
  `ready` and its interval-mean AC input in `chargingW`.
- Each entry in `block` gives `floorGroupsW` for floors 1–4, 5–8 and
  9–12, plus `heatPumpW`, `chargingW`, `pvW` and `connectionRatio`.
- `carsTotal`, `carsReady` and `districtCost` cover all three sites.
  `blockReady` and `blockCost` describe the common parking and meter.

Sum house net power for transformer watts and house PV for estate solar
production. For Block C, add floor groups, heat pump and charging, then
subtract PV. Sum the three site flows for substation watts. Derive peaks
from the loading series, keeping the first maximum. Step 40 starts the
night tariff.

Power series use whole watts and car energy uses whole Wh. Loading ratios
use four decimal places. Bills retain the engine's precision. At each house,
base plus car charging plus battery power minus PV agrees with net power
within 2.5 W after rounding. Use zero charging power for a house without a car.

Coordinated charging includes a second scheduling pass across both estates
with block demand fixed. This can move Estate A's overnight charging and
change its grid readings compared with a standalone estate run. The moves
preserve delivered energy and bills within the November night tariff.

Start and all free-play views share this district day.
For staggered or coordinated timers, free play also reads the synchronised day at the
same night and battery shares to compare peaks.

## Replay the finale

```sh
curl -fsS 'http://127.0.0.1:8080/api/v1/campaign/finales/half-spread-CA-BB-TS-WA?seed=1'
curl -fsS 'http://127.0.0.1:8080/api/v1/campaign/finales/half-spread-CA-BB-TS-WA/days/2?seed=1'
```

Both reads require the same positive 31-bit seed. For a preview, use
`GET /api/v1/campaign/finales/{plan}/forecast` without a seed. Its four peaks
match the summary's `forecast` for every seed and avoid the 1,000 trial days.
Omit the season.
Canonical item order is `CA CB BA BB BS TA TB IA IB TS WA WB`.
`TS` upgrades the substation and `WA` and `WB` insulate estates A and B. Use
`rules.finale` for the grant, new prices and spread fee. The client checks credits.
Spread with both coordinations is invalid.

Forecast peaks above 1 warn of overload. Day numbers 1–1,000 cycle from autumn
through summer. The replay's `code` matches `days[number - 1]` in the summary.
A dot means safe. The OpenAPI legend identifies each unsafe cause.

The replay includes 96 start-of-quarter percentages in `day.charge` for each installed
battery. When equipment explains an overload, `reason` gives the key, site and peak
quarter, or the first quarter the battery stayed empty or full through the peak.
Otherwise `reason` is null.

`GET /api/v1/campaign/weather?seed=7` returns the 1,000 evening temperatures and sunlight shares in finale order.
The weather, finale summary and day endpoints return HTTP 400 with
`{"code":"campaign-plan-invalid"}` for a missing or invalid seed.

`POST /api/v1/campaign/rivals/advice` takes the body of a [submitted game](#submit-a-game)
without an idempotency key. The server keeps seasonal purchases fixed and searches
affordable finales without storage, Kafka or a worker. One search runs at a time
with up to two threads. If the slot stays busy for 200 ms, the server returns
`503` with `campaign-advice-busy` and `Retry-After: 1`. Invalid games return 400 even when busy.
Match a saved game’s version to rules, weather and advice before use.

## Compare a game with the rival

### Submit a game

Start the [rival profile](installation.md#optional-rival) to compute answers.
This example buys nothing in any season or in the finale.

```sh
curl -i http://localhost:8080/api/v1/campaign/rivals \
  -H 'Content-Type: application/json' -H 'Idempotency-Key: example-1' \
  -d '{"seed":1,"seasons":[
    {"items":[],"night":"half","timers":"sync"},
    {"items":[],"night":"half","timers":"sync"},
    {"items":[],"night":"half","timers":"sync"},
    {"items":[],"night":"half","timers":"sync"}],
    "finale":{"items":[],"night":"half","timers":"sync"}}'
```

Each plan lists all installed items. Night is `half` or `full`, timers are
`sync` or `spread`. Invalid purchases or overspending return 400 with the
season or `FINALE`. Both submission and advice require an integer `seed` from
1 to 2,147,483,647. An invalid seed returns HTTP 400 with
`{"code":"campaign-rival-invalid","season":"SEED"}`.
Use a nonblank key up to 128 characters. While retained,
the same request and key return 202 with the same ID and a `Location`
header pointing to the status URL. Changing the game under that key returns
409 with `campaign-rival-conflict`. Keys last as long as their runs, including
at least one hour after completion with the [default settings](local-data.md#run-retention).
After expiry, submitting the key again starts a new game. When all slots
are in use, a new key returns 503 with `campaign-rival-busy` and `Retry-After: 10`.

GET the returned status link for the round, committed and total portions
(`done`, `total`), failure or answer. Each round resets the counters.
State and stored event parameters include `plansStart`, `plansLeft`, `bestSafe`
and `bestDays`. `bestDays` is zero in the first round and when the search restarts with all plans.
GET `/api/v1/campaign/rivals/availability` returns the last background check
of the `rival-workers` Kafka group. Checks run ten seconds apart with a one-second
broker timeout. Submission can still queue a run while the worker is offline.
Answers include both day strings, scores, ordered changes and stage.
The answer uses the equipment bit order CA, CB, BA, BB, BS, TA, TB, IA, IB,
TS, WA, WB from low to high.

POST to `/api/v1/campaign/rivals/{id}/cancel` without a body to cancel an active
run. Repeating the request or cancelling a finished run returns its current
state. The status link remains readable. DELETE on the status link remains
available for older clients. Workers may finish queued portions after
cancellation. The server ignores those results.

A malformed run UUID or `Last-Event-ID` returns HTTP 400 with
`campaign-rival-id-invalid` or `campaign-rival-cursor-invalid` respectively.
An unknown or expired run returns 404 with `campaign-rival-not-found`.
These errors use a JSON `code` field even on the progress route, before
the stream opens. See [progress and recovery](server.md#rival-recovery).

The finale result opens the [comparison](screens.md#rival-comparison).
