<!--
SPDX-FileCopyrightText: 2026 Kilovista contributors
SPDX-License-Identifier: CC-BY-4.0
-->

# How Riverside simulates the grid

Free play simulates 96 quarter-hours from noon on 7 November 2026
to noon the next day in Europe/Warsaw. The first interval starts at 11:00 UTC.

Start and the four seasons show 30 houses for Estate A’s 80 homes and 24 for Estate B’s 60.
Free play shows every lot inside an estate. The campaign has no individual house readings.

Seed 2026 places 80 houses on four radial feeders with 20 houses each and a service line to
every house. Each feeder covers two parallel streets. Each side has ten possible plots on a
20 m pitch, with alternate plots occupied. Additional houses use further groups of 20.
The seed shuffles assignments to give 60% of houses a car and 40% PV, rounded to whole houses.

Base load has a 200–550 W floor and triangular morning, midday, and evening rises. The evening
peak varies from 1.5 to 4 kW and occurs between 18:00 and 20:00. PV uses 3–8 kWp arrays, the
engine's synthetic clear-sky horizontal irradiance averaged over each interval, and a fixed
0.85 derating factor.

Cars arrive between 16:00 and 19:30, depart between 06:00 and 08:00, and need 6–20 kWh at
the battery. `ON_ARRIVAL` charges immediately.
`NIGHT_START` charges from 22:00 or arrival, whichever is later. Both use 7.2 kW AC at 90%
efficiency and stop when the need is met or the car leaves.
The final interval can contain a partial charge. The share lever takes a prefix
of a seeded car order, rounded to the nearest car.

Riverside uses fixed game prices of **1 EUR = 1 USD = 4 PLN**.
One price unit equals 1 PLN. Imports cost 1.20 units per kWh by day
and 0.60 units per kWh from 22:00 to 06:00. Exports earn zero. The estate bill sums the house bills.

US units show 120/240 V and the matching current for a 240 V load.
Metric units show 230/400 V and the current per phase for a balanced three-phase load.
The estate layout and its large shared transformer stay the same for everyone.
Cables are rated by power, so the 230 V solver gives the same loading in both displays.

The balanced radial solver uses a 230 V phase voltage, 160 A feeders and 16 A services, with
0.95 power factor for base load and unity for charging and PV. Estate A's transformer is rated at
**400 kVA**. The default arrival-charging peak of about 387 kVA uses 96.77% of it.
Each peak is the highest interval-mean loading ratio in its window. Times are local
interval starts.

| Night-start share | Evening peak, 12:00–22:00 | Night peak, 22:00–12:00 |
| --- | --- | --- |
| 0% | 18:30 · 0.9677 | 07:30 · 0.2466 |
| 25% | 19:30 · 0.8680 | 22:00 · 0.4416 |
| 50% | 19:30 · 0.7599 | 22:00 · 0.6138 |
| 75% | 18:45 · 0.6416 | 22:00 · 0.8113 |
| 100% | 19:00 · 0.5268 | 22:00 · 1.0269 |

## One car, one night

The tutorial uses Estate A house index 22 (zero-based, seed 2026) on the autumn day above.
Choose when charging starts. The house has a car and no PV.

The visit, battery levels, heater and connection limit are synthetic teaching values.
The car arrives at 19:00 with 10 kWh and needs another 20 kWh by 07:00. At 7.2 kW AC
and 90% efficiency this takes just over three hours. Starting on arrival uses three
expensive hours. Starting at 03:00 still reaches 30 kWh but buys the last fraction at
the day rate. From 04:00 there is too little time.

A 3 kW water heater runs from 22:00 until midnight. Together with the charger it exceeds
the 10 kW connection even before base demand. The limit is inclusive and scores the
interval mean without throttling the charger. Midnight, 01:00 and 02:00 avoid the heater
and finish on the night rate. The cheapest start that respects the connection limit and
readies the car sets the reference bill. The bill star requires a ready car and a full-day
import bill within 0.005 price units of that reference before rounding. Starts at
22:00 and 23:00 earn the car and bill stars despite the overload. Only all three stars
together win the night.

Playback covers arrival to departure in five seconds.
The connection, car and bill stars come directly from the selected choice. Feedback
prioritizes overload, then missing energy, then the direction of a cheaper start.

## Charging and batteries

`WorldRun.simulate(WorldScenario)` accepts night shares in 5% steps. Only night-start cars
use the timer policy. `SYNCHRONISED` starts night cars at 22:00 or arrival, whichever is later. `STAGGERED` draws a
seeded start uniformly from the 17 quarter-hours from 22:00 through 02:00. It respects arrival
and moves a late draw back to the last quarter-hour that allows a full charge by departure.

`COORDINATED` uses day-ahead valley filling. It knows each house's base load and PV profile
and includes cars charging on arrival. It places night cars in order of departure, then house ID.
For each car it first considers quarter-hour starts from 22:00 or arrival, whichever is later,
that finish by both 06:00 and departure. If none fit and departure is after 06:00, it searches
the full window to departure. `dayRateFallbacks` counts cars that need this wider window.

Within the chosen window it takes the earliest block with the lowest maximum transformer VA,
including reactive demand and cars already placed. Each car charges continuously at full power
until its need is met, so the final interval can be partial. If the block cannot fit even by
departure, the car starts as soon as possible. The run flags that forced start and reports
the shortfall in kWh.

House and block visits count quarter-hours from the simulated noon. Both use the same
staggered deadline and day-rate fallback. A forecast day that crosses a Warsaw clock
change is invalid because the model requires exactly 96 quarters. The district pass moves
only intact night blocks. It settles the resulting meter readings again, including solar
generation before 06:00 and any changes to stored energy through noon.

Battery shares advance in 25% steps, rounded to the nearest house in seeded order, PV first.
Each 5 kWh battery starts at 1 kWh, charges from local PV surplus and discharges only to
local demand (including the car) from 16:00 until 22:00. Both directions use a 2.5 kW AC
limit and √0.9 efficiency. Each step reports stored Wh before and after the interval.
The bill gives no credit for energy left at noon.

### Example loads for seed 2026 and 80 houses

With all 48 cars on the night rate, the night peak falls from 102.69% to 56.89% with staggering
and to 34.68% with coordination. All 48 cars finish by 06:00 with no day-rate fallbacks.
At each battery share the three policies cost the same. The batteries stop discharging at 22:00.

| Battery | Night | Timers | Evening peak | Night peak | Bill |
| --- | --- | --- | --- | --- | --- |
| 0% | 0% | any | 0.9677 18:30 | 0.2466 07:30 | 2601.13 |
| 0% | 50% | SYNCHRONISED | 0.7599 19:30 | 0.6138 22:00 | 2391.31 |
| 0% | 50% | STAGGERED | 0.7599 19:30 | 0.3647 00:45 | 2391.31 |
| 0% | 50% | COORDINATED | 0.7599 19:30 | 0.2466 07:30 | 2391.31 |
| 0% | 100% | SYNCHRONISED | 0.5268 19:00 | 1.0269 22:00 | 2158.53 |
| 0% | 100% | STAGGERED | 0.5268 19:00 | 0.5689 02:00 | 2158.53 |
| 0% | 100% | COORDINATED | 0.5268 19:00 | 0.3468 03:45 | 2158.53 |
| 50% | 0% | any | 0.9574 18:45 | 0.2466 07:30 | 2527.75 |
| 50% | 50% | SYNCHRONISED | 0.7599 19:30 | 0.6138 22:00 | 2317.93 |
| 50% | 50% | STAGGERED | 0.7599 19:30 | 0.3647 00:45 | 2317.93 |
| 50% | 50% | COORDINATED | 0.7599 19:30 | 0.2466 07:30 | 2317.93 |
| 50% | 100% | SYNCHRONISED | 0.5268 19:00 | 1.0269 22:00 | 2085.15 |
| 50% | 100% | STAGGERED | 0.5268 19:00 | 0.5689 02:00 | 2085.15 |
| 50% | 100% | COORDINATED | 0.5268 19:00 | 0.3468 03:45 | 2085.15 |

## Residents’ cases

The browser saves each case’s best score locally or in memory if storage is blocked.
Skipping the tutorial does not award stars.

The [resident case API](api.md#read-a-residents-case) serves five
models through `WorldCases.replay(id)`. The engine enumerates each model’s accepted
choices and uses its own star decisions before rounding replay samples. The HTTP
controller keeps each serialized answer from its first request.
The [case tables](development.md#change-the-rules) explain the results.

- `BlockCase` supplies 40 nights. The map link `?case=eight-cars` loads them together.
  A failed request offers a retry. Planning, playback and retries after a loss run
  locally. Each car starts at zero delivered Wh and has 56 interval-end readings.
- `FrostCase` supplies 20 days. Air extrema include both sides of a temperature jump.
  The connection goal applies only during the front, from step 20 to step 32 exclusive.
- `RoofCase` supplies 20 summer days for eight houses. The direction and number of
  panels per roof determine street generation. The roof samples clear-sky irradiance
  and sun position at the same quarter-hour midpoint. Campaign irradiance stays
  on its held hourly grid. The evening goal covers 17:00–20:00.
- `QuarterCase` supplies 60 busy nights. The power goal compares the highest demand
  across the whole month with the selected order. Route margin uses available charging capacity. The bill includes
  29 ordinary nights and one busy night.
- `LateCase` supplies 25 years. Each replay uses the first night with the smallest
  energy margin, including its carried battery state. The same visit simulation
  records the replay using the same house and trip assumptions. A shortage is
  attributed to the call or to the 06:00 departure, whichever left less energy.
  The annual connection peak can belong to a different night.

The five cases after the tutorial share one screen and play for about 20 seconds.

| Case | Opens with | Goals |
| --- | --- | --- |
| `eight-cars` | Earliest departure, 22:00 | Peak up to 124 kW, eight cars ready, every driver at or below 0.75 price units/kWh |
| `before-the-frost` | +0 °C, full pump power | Air from 19 to 22.5 °C, whole-house peak under 2,025 W from 17:00 to 20:00 |
| `east-west-roof` | 14 panels facing south on each of eight roofs | Export up to 30 kW, at least 240 kWh a day, at least half the demand from 17:00 to 20:00 |
| `dearest-quarter-hour` | 22:00, 50 kW ordered | Peak within the order, vans charged by 05:00, monthly bill under 11,000 price units |
| `nurse-on-call` | 10 kWh reserved, charging from midnight | Up to 10 nights a year with too little charge for a call or the morning trip, house peak up to 10 kW, at least 600 price units saved |

Open a case with `?case=<id>`. Block C has a 250 kW connection in free play.

## Free play data

The [district bundle](../apps/web/src/world/data/world-district.json) supports
0%, 50% and 100% night shares with each timer policy and no batteries. Identical watt series
share an index. Estate A reuses the bundled house metadata, base and PV profiles. Both estates
use the selected district day for car charging, readiness, net power and bills.

For other settings, free play shows the previous day or the nearest bundled day while
it [reads the district day](api.md#read-a-free-play-district-day).
After 300 ms without a lever change, it requests the selected day and any missing
comparison. Zooming keeps the same readings. If the read fails, the last display
stays visible with an unavailable message and Retry.

The [Estate A profiles](../apps/web/src/world/data/world-preview.json) contain the
clock, house metadata, base loads and PV series.

## Seasons

Each campaign day starts at Warsaw noon on the season’s date. Free play uses 60% cars,
40% PV, no house pumps and eight block visits. The campaign uses `Campaign.RIVERSIDE`.

| Season | Date | Mean °C | Cars | Heat pumps | PV | Draw 2 K | Draw 3 K |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Autumn | 7 Nov 2026 | 6 | 90% | 0% | 40% | +3 | −3 |
| Winter | 16 Jan 2027 | −4 | 90% | 45% | 40% | −12 | +2 |
| Spring | 15 May 2027 | 14 | 92% | 45% | 80% | +3 | +3 |
| Summer | 17 Jul 2027 | 27 | 95% | 60% | 85% | +5 | −2 |

Each estate rounds shares to whole houses and takes prefixes of fixed seeded rankings.
Block visits use the car share of eight chargers. At 90% adoption, longer trips overload
staggered autumn charging while leaving the forecast safe. 45% of houses adopt
pumps for winter so a cold snap can overload the substation before charging starts.
Solar adoption rises from 80% in spring to 85% in summer as more cars
charge overnight and more homes use heat pumps for cooling. Existing arrays keep their ratings
and new arrays are 10 kWp.

Both estates and the block use dated sunshine and a sinusoidal temperature with a
4 K amplitude and a 15:00 maximum. The block has a 30 kWp array. Its heating
falls linearly from 120 kW at −10 °C to zero at 18 °C.
Houses share a 2R1C trajectory (12 MJ/K, mass resistance 0.001 K/W). Heat loss
of 190 W/K requires 4.56 kW at the winter design mean of −4 °C, close to the pump's
4.6 kW capacity. A 4 kW resistive heater covers residual demand, including the 3.22 kW
shortfall at −18 °C. Both loads have unity power factor and cannot shift.

Mass starts at the thermostat target. Each quarter-hour the controller requests the
power needed to bring the air node to 20 °C in heating mode or 25 °C in summer cooling
mode. The pump curve uses outdoor °C clamped to −10 through 10. Cooling uses 35 minus
outdoor °C before clamping so efficiency falls as it gets hotter.

### Forecast and draws

The forecast uses 65% of clear sky and unscaled trip needs. The three seeded
draws are stress scenarios, not probability estimates. The table gives temperature
offsets for the cloudy and clear scenarios.

1. An ordinary day samples −2 to +2 K, 30–90% sunshine and 80–100% trip energy.
2. A cloudy day samples 25–50% sunshine and keeps forecast trips. Winter applies the −12 K
   offset from 17:00 to 22:00 to isolate the evening heating peak from night
   charging. The other seasons test warmer weather.
3. Full sunshine tests the maximum export on a mild spring or cooler summer day.
   Autumn and summer use 150% trip energy to represent longer journeys. Winter and
   spring retain forecast trips.

A seeded third of visits in each estate and block arrive one to fourteen quarters
late, allowing a 19:30 return to slip to 23:00. Departures stay fixed. Coordination
reserves enough time before departure for the season's longest trip while planning
only forecast energy. The draw reuses the forecast timer and starts at the later of
the scheduled time and actual arrival, then charges to the actual need.

Each forecast, draw and hard day reports `charge` for installed batteries at the start
of each quarter, with 0 and 100 reserved for empty and full. The plan's `reason`
explains the first draw with the highest peak when equipment accounts for a grid loss.
It is null when the grid holds or the cause is uncertain.

The plan also compares two unscored days with on-time arrivals. One uses the cloudy
offset and 37.5% sunshine. The other uses full sun and the longest seasonal trips.
Timers and battery dispatch plans still use the typical forecast. Each site adds
0.05 to positive loading at 22:00 to allow for late arrivals. Only the hard-day
readings include this allowance.

Import is safe through 95%, uncertain above 95% and below 105%, and over from 105%.
Export is safe through the limit, allowing four units in the last place for inverter
rounding, and over beyond it. Each site takes the higher risk across both directions
and considers only readings with that risk. The signed peak is the first of those
readings with the largest magnitude. A safe export at 100% can therefore give way
to a 98.9% import at 22:00. Sites and days rank by risk, then peak magnitude.
Ties follow A, B, Block C and substation order, then
prefer the cold or cloudy day.

### Random days and finale

`Season.trial` reproduces an authored synthetic day from seed, season and number.
The controller sees the forecast only. After summer, the finale adds
second cars to 15% of homes, 100 kW of public charging from 16:00 to
20:00, four electric homes per estate and heat pumps in all homes. A 140-credit grant
adds to the savings. One purchase round, night share and timer choice cover 250 days per
season. The spread fee is 8 credits. New items are a 1,000 kVA substation (TS, 120 credits)
and insulation that cuts heat loss to 120 W/K (WA for Estate A, WB for B, 60 credits each). A safe day requires no overload
and every car ready. Safe counts of 850, 950 and 980 earn one, two and three stars.

Second cars use separate meters without their own home batteries. New solar homes
join the solar-first battery order. The charging ranks of second cars and new homes
follow the original cars, so they charge on arrival at the 50% night setting.
In the winter trial generator, the ordinary day-long offset has a floor of −2 K.
A separate 4% draw selects an evening front from 17:00 to 22:00. The size of an
offset never determines its duration.

The finale summary reuses four seasonal forecasts. The summary and day reads
take the same positive 31-bit seed, drawn at the start of the year.
An overload takes precedence over a
missed departure. Forecast peaks are absolute ratios, while replay traces
retain the sign of each flow.

`Finale.day` evaluates one day. Its bill matches the replay total, including
the network charge for each upgraded transformer. The charge has no effect on
the safety verdict or stars. `Finale.evaluate` shares forecasts and daily
replays across plans, retaining the worst cause per unsafe day. Day numbers
1–1,000 cycle through seasons. The [balance report](tech-stack.md#balance-report)
compares finale plans across the same trial days.

### Whole-game rival

The browser submits the four seasonal plans, finale and trial seed.
Each round also retains every plan affordable with the player's locked summer
equipment, savings and grant. These plans share the race's earlier slices.
If the best reachable finale gains a star or more than five safe days, the
closest plan in its five-day band supplies FINALE advice. Otherwise YEAR advice
compares seasonal choices. Only the whole-game optimum decides a win.
Player and rival use the same income, fees, grant and trial seed. Total stars rank first, then safe
finale days. At equal stars the browser shows a tie within five safe days. In that
band the rival minimizes changed purchases (half for moving a purchase), then changed
settings. Ties follow campaign search order and then finale plan number.

The race checks 64, 256 and 1,000 days in seasonal rotation. A 15-star game needs a
perfect year and at most 20 unsafe days. If no such game survives, the engine ranks
all affordable finales and reopens the annual search for lower scores.
The engine tests each affordable change alone on the player’s plan. The strongest
change stands alone if it closes at least half the gap in stars or at least
half the gap in safe days. The explanation counts recovered days for the
stated season and cause. Finale comparisons reuse completed race scores.
For annual advice a purchase carries forward and each season must remain affordable.

Callers run independent portions in any order. `Rival.next` merges them by plan and day.
`Rival.play` runs the same steps in one process.

### Calibration

Campaign transformers A and B have a reverse-flow limit of 70% of their rating.
It is a rule of the game, an export restriction, and does not predict voltage or
cable load. Imports at all sites and exports at the substation and block
use the 100% thermal limit. Free play uses thermal limits in both directions.

`WorldDistrictRun.worstRelativeLoading(site)` divides each interval's loading by
the applicable directional limit before finding the maximum. The no-argument
overload returns the worst value across all four sites. A value of 1 is at the
limit. A smaller export can outweigh a larger import in this score.

## Campaign plans

The [campaign table](development.md#change-the-rules) counts affordable annual plans for seed 2026
and checks calibration on seeds 2026–2028.

Autumn brings 88 credits and each later season adds 47. Unspent credits carry
over. Permanent coordination costs 30 per estate, a community battery costs
30 at any site and either transformer upgrade costs 50 (A to 630 kVA,
B to 400 kVA). Equipment stays installed.

The player chooses 50% or 100% night charging. Uncoordinated estates start
together at 22:00 for free or share a 2-credit seasonal fee to spread starts
over 22:00–02:00. With both estates coordinated there is no timer choice
or fee. The block coordinates locally throughout. Only coordinated estates
participate in upstream rescheduling. Home batteries are off.

Each 115 kW / 500 kWh battery plans a cyclic forecast day with 90% round-trip
efficiency. The planner finds a floor and ceiling in signed apparent power and
sets the starting charge to cover the deepest cumulative withdrawal.
The substation plans after the estate batteries.

Each draw starts at that same charge. Every quarter hour the battery charges
below the floor or discharges above the ceiling using measured load, subject
to inverter power and available capacity. The substation sees actual estate
flows. The table shows each battery's closing minus opening charge in kWh
for each draw.

Smart inverters cost 50 credits per estate (IA or IB). The operator limits exports
at each transformer. After the estate battery acts, the
inverters trim only the solar output needed to reach the cap, up to 40% of
that interval’s generation. The table shows curtailed kWh and the lost solar
payment in price units. Household meters pay nothing for exports, so this cost is zero.

The three season goals are staying within every directional limit on all draws,
readying every car on all draws and retaining at least 2 credits. Each met goal
earns one star, subject to a one-star maximum if the grid overloads. Missing every
goal earns zero. The table lists grid, car and reserve goals separately from stars.
The report ranks equal scores by lower credit spend, then lower resident bills.
Bills do not affect stars. Buying nothing with the default settings
earns 4 of 12 stars.

Energy sums house and block meters across the three draws per season.
From the purchase season onward, each house served by an upgraded transformer
pays a network surcharge of 40 price units once per season to recover the investment.
Battery energy is the cost of charging the estate batteries less the value of
discharged energy, both measured on the AC side at each interval's household tariff.
The night tariff prices the AC energy needed to replace a deficit or deliverable
from a surplus, with converter losses in the corresponding direction.
The operator's substation battery has no bill effect.

The examples start with the cheapest winner of each minimal equipment set.
A set is minimal when no winning year ends with a strict subset of its purchases.
The report lists each minimal winner’s purchases in four seasonal columns.
For seed 2026, 7,907 of 33,647,120 plans earn all 12 stars. The report
identifies 16 minimal equipment sets. Every winner buys equipment
in at least three seasons. The report counts how many of ten one-credit price changes
preserve purchase timing and equipment diversity.

The [margin check](../apps/server/engine/src/tools/java/com/kilovista/engine/world/district/WorldCampaignTable.java)
tests a tuning target of 96% of the directional limit. The highest loading
among the cheapest minimal winners reaches 100% on seed 2026. A plan at
the limit still earns the grid star if it stays within every limit on all draws.

### Live campaign plans

`CampaignPlanner` supplies the rules and evaluates one season at a time for seed 2026.
The API returns its scores, bill breakdown and signed site readings.
The browser tracks income, purchases and remaining cash across seasons.

### Advice after an overload

After an overload the browser checks the next season with the same equipment and
night share, resetting timers as usual. If that plan overloads, it compares one
upgrade at a time within the new balance minus the reserve.
It also checks staggered timers when available and affordable,
and 50% night charging when set to 100%. Peaks within 1e-9 tie, with the cheaper
change preferred. The hint names the change with the lowest peak
across the three test days, only if it improves the baseline. A failed read
leaves the hint blank. Continuing never waits for the comparison.

Replay advice checks the first overload and later balances before suggesting a purchase.
A spending hint quotes that season’s balance. When no purchase or night setting
qualifies, the hint points to the season with the highest peak.
