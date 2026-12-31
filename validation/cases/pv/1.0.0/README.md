<!--
SPDX-FileCopyrightText: 2026 Kilovista contributors
SPDX-License-Identifier: CC0-1.0
-->

# East-west roof references

[Reda and Andreas, NREL/TP-560-34302](https://docs.nlr.gov/docs/fy08osti/34302.pdf)
gives the solar position algorithm and Tables A4.2 and A4.3 in
`spa-coefficients.json`. The 16 cases in `spa-geometric.json` check geometric
zenith and clockwise azimuth to 0.000001° with fixed delta-T.

`pvwatts-v5-reference.json` checks eight DC and eight inverter examples against
[pvlib 0.14.0](https://pypi.org/project/pvlib/0.14.0/) and follows 1,640 minute
midpoints through plane irradiance, Faiman temperature, DC and AC power.
The tests also compare interval energy and totals for each of eight runs.
Java enforces tighter limits than the original data file for irradiance
(1e-7 W/m²), temperature (1e-8 °C) and power (1e-6 W). The energy limits
scale with duration.

`RoofReferenceTest` uses the first minute of the daylight, night and
low-load examples with monthly ΔT from pvlib, a coefficient of −0.004/K,
5% other DC loss, 1% soiling and a separate 7 W standby load. The final
command below reproduces those three observations. The standby rule is
applied to the pvlib inverter output when AC generation is zero.

The roof uses AC power to calculate generation, shared use, peak export and
dinner coverage. These examples cover south at 35° and 75° and east at 75°.
The game supplies its own sky, daylight cutoff, irradiance split, east-west
mix and household demand. The examples check equations, not site accuracy.

The JSON data are CC0-1.0. pvlib is BSD-3-Clause. Both Apache-2.0 scripts
print results to stdout. Run from the repository root with Python 3.12,
NumPy 2.3.5 and pvlib 0.14.0 installed.

```sh
python tools/validation/reproduce-spa.py
python tools/validation/reproduce-pvwatts-v5.py
python tools/validation/reproduce-pvwatts-v5.py --roof-checks
```

Compare parsed numbers using the fixture tolerances. The SPA script groups
the two documents under `geometry` and `coefficients`.
