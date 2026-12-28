<!--
SPDX-FileCopyrightText: 2026 Kilovista contributors
SPDX-License-Identifier: CC-BY-4.0
-->

# The bakery’s peak demand charge

In **The dearest quarter hour**, the bakery repeats 29 ordinary days and
takes a large order on day 30. The meter combines bakery and van loads.
The highest average import across 2,880 quarter hours sets the demand charge.

For example, importing 10 kWh in 15 minutes averages 40 kW. If that is the
monthly peak, the charge is 40 × 25 = 1,000 price units. The bakery also pays for
energy, 70 price units per ordered kW and 20 price units per kW above the order.

## Calculation

`DemandTariffEvaluator` takes contiguous intervals of grid energy. The run
and billing periods align with fixed windows. Each interval must fit inside
one window. Only import counts. The evaluator sums Wh in each window and
keeps the largest sum for each billing period.

```text
charge = peakWh × 3600 × ratePerKw / (1000 × windowSeconds)
```

The evaluator rounds each period’s charge after division and sums the charges.
The bakery uses six decimal places and rounds ties to even.
Run `./gradlew quarterTable` and open `build/world-cases/quarter-table.md`
to compare orders and charging hours.
