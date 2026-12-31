<!--
SPDX-FileCopyrightText: 2026 Kilovista contributors
SPDX-License-Identifier: CC-BY-4.0
-->

# PV irradiance and power

In **East-west roof**, [RoofSun](../apps/server/engine/src/main/java/com/kilovista/engine/world/cases/RoofSun.java)
samples clear-sky light at the midpoint of each quarter hour and splits it into
direct and diffuse parts with the Boland model. For a split roof,
it averages east and west DC power before applying the inverter curve.

The synthetic weather generator and the panel model have separate roles.
`ClearSky` supplies the same rounded global horizontal irradiance used in the
game, with its simplified UTC solar cycle. SPA supplies the angle for the
Boland split and for each panel. The extraterrestrial reference follows
the Warsaw calendar. Above 87° zenith the model assigns all light to diffuse
irradiance. Summer uses the clear stress day, 2 K below the mean daily
temperature curve. These choices keep the roof puzzle reproducible.

## Solar position

`PvSpaGeometry` uses the SPA equations for geometric zenith and azimuth clockwise
from north, without refraction. UT1 minus UTC is zero. The [reference angles](../validation/cases/pv/1.0.0/README.md)
use fixed delta-T with an angular tolerance of 0.000001°. For UTC years 2000–2100,
the [NASA polynomials](https://eclipse.gsfc.nasa.gov/SEhelp/deltatpoly2004.html) give monthly delta-T in seconds.

```text
y = year + (month - 0.5) / 12
t = y - 2000
if 2000 <= y < 2005:
  deltaT = 63.86 + 0.3345*t - 0.060374*t^2 + 0.0017275*t^3
           + 0.000651814*t^4 + 0.00002373599*t^5
if 2005 <= y < 2050:
  deltaT = 62.92 + 0.32217*t + 0.005589*t^2
if 2050 <= y < 2101:
  deltaT = -20 + 32*((y - 1820)/100)^2 - 0.5628*(2150 - y)
```

## Panel-plane irradiance

`PvIrradiance.project` combines checked solar geometry, array orientation,
resolved albedo, and aligned weather into beam, sky, and ground components
in W/m². Its result is immutable and retains each component separately.
`totalWPerM2` sums them for subsequent temperature and power calculations.

The incidence projection uses tilt from horizontal and both azimuths clockwise
from north. Beam uses the supplied DNI and the front-facing projection clamped
to `[0, 1]`. At or below the horizon, beam is zero. Isotropic sky uses the
supplied DHI and the panel's sky view factor. Reflected ground uses GHI, albedo,
and the ground view factor. Positive diffuse weather still contributes below
the horizon. The calculation does not reconstruct one irradiance input from
the others.

For zenith `z`, tilt `beta`, solar and array azimuths `as` and `a` in radians,
and albedo `rho`, the total incident irradiance is `Gpoa`.

```text
c = cos(z) * cos(beta) + sin(z) * sin(beta) * cos(as - a)
beam = DNI * max(0, min(1, c)) if z < pi/2, otherwise 0
sky = DHI * (1 + cos(beta)) / 2
ground = GHI * rho * (1 - cos(beta)) / 2
Gpoa = beam + sky + ground
```

Metamorphic tests cover simultaneous azimuth rotation and irradiance scaling.
Seeded tests check finite, nonnegative components and their physical bounds.

## Temperature and DC output

`PvDcPower.evaluate` uses incident panel-plane irradiance in the Faiman
temperature equation. Ambient temperature sets the baseline. The resolved
heat-loss coefficients and wind determine the irradiance-driven temperature
rise. The model uses the result directly as cell temperature, without a module-to-cell offset.

The DC calculation scales the array's STC rating by irradiance and its linear
temperature correction. Negative corrected power becomes zero. Cold conditions
may produce more than the STC rating. The four resolved DC loss fractions apply
as a product of retained fractions after the temperature calculation. They do
not reduce the irradiance used for heating. No additional default loss applies.
The output gives cell temperature, ideal DC and DC after losses.

The wind in `PvWeatherSample` is the effective speed for the heat-loss
profile. The roof case supplies 2 m/s directly at module height. The
PVWatts reference weather supplies speed at 9.144 m. Its Java fixture
reader and Python reproduction both multiply that value by
`(2 / 9.144)^0.2` to obtain the 2 m input. The DC stage uses the resolved
value once.

With ambient temperature `Ta`, wind speed `v`, heat-loss coefficients `u0`
and `u1`, and power temperature coefficient `gamma`, the calculation is

```text
Tc = Ta + Gpoa / (u0 + u1 * v)
PdcIdeal = max(0, Pstc * (Gpoa / 1000) * (1 + gamma * (Tc - 25)))
retained = (1 - lOther) * (1 - lSoiling) * (1 - lShading) * (1 - lSnow)
Pdc = PdcIdeal * retained
```

For 800 W/m², ambient temperature 20 °C, wind 3 m/s, and coefficients 25 and 5,
cell temperature is 40 °C. A 5 kW array with coefficient -0.004 per °C produces
3760 W before losses. Fractions 0.1, 0.2, 0.3, and 0.4 retain 0.3024 of that
power, or 1137.024 W.

## Inverter and standby

`PvAcPower.evaluate` derives the inverter DC reference from its AC rating
divided by nominal efficiency. This reference differs from the array STC
rating. The part-load polynomial uses DC after system losses and the resolved
nominal efficiency. The calculation rejects a nonfinite intermediate before
applying power bounds. Available power is between zero and DC input. The AC
rating then limits generation. The output records generation, AC clipping,
inverter conversion loss, and standby separately.

For AC rating `Pac0`, nominal efficiency `etaNom` and reference efficiency
`etaRef = 0.9637`, the inverter uses the following polynomial.

```text
Pdc0 = Pac0 / etaNom
x = Pdc / Pdc0
Punclipped = (etaNom / etaRef) * Pdc0 * (-0.0162*x*x + 0.9858*x - 0.0059)
Pavailable = max(0, min(Pdc, Punclipped))
pvAcPower = min(Pac0, Pavailable)
clippedAcPower = Pavailable - pvAcPower
inverterConversionLossPower = Pdc - Pavailable
pvStandbyAcPower = Pstandby if pvAcPower == 0, otherwise 0
```

Zero DC bypasses the polynomial. The inverter draws its explicit standby
power whenever generation is zero, including low-load cases whose available
power clamps to zero. Standby is a separate AC demand. It does not make PV
generation negative and does not enter the DC loss balance.

See the [PVWatts reference data](../validation/cases/pv/1.0.0/README.md).

## Method sources

- [isotropic sky model](https://pvlib-python.readthedocs.io/en/v0.14.0/reference/generated/pvlib.irradiance.isotropic.html)
- [Faiman defaults](https://pvlib-python.readthedocs.io/en/v0.14.0/reference/generated/pvlib.temperature.faiman.html)
- [PVWatts v5 DC equation](https://pvlib-python.readthedocs.io/en/v0.10.2/reference/generated/pvlib.pvsystem.pvwatts_dc.html)
- [PVWatts v5 inverter equation](https://pvlib-python.readthedocs.io/en/v0.14.0/reference/generated/pvlib.inverter.pvwatts.html)
- [NREL v5 manual](https://pvwatts.nlr.gov/downloads/pvwattsv5.pdf)
