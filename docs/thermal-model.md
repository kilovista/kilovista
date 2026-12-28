<!--
SPDX-FileCopyrightText: 2026 Kilovista contributors
SPDX-License-Identifier: CC-BY-4.0
-->

# Building temperatures and heat pumps

The thermal model connects outdoor air to indoor air and indoor air to a
single heat-storing mass through two thermal resistances. The air has no
heat capacity. Delivered heat enters the air node.

`ThermalKernel.propagate` solves each constant-input segment analytically.
`ThermalTrajectory` evaluates temperatures, integrals and threshold crossings.
`ThermalComfort` uses those crossings to integrate exposure outside a comfort band.

## Heat stored in the building

For outdoor temperature `To`, mass temperature `Tm` and delivered power `Q`
in watts, let `Ro` and `Rm` be the outdoor-to-air and air-to-mass resistances
in K/W. The mass has capacity `C` in J/K. For a segment of `h` seconds,

```text
Ta = (To/Ro + Tm/Rm + Q) / (1/Ro + 1/Rm)
Teq = To + Q Ro
tau = C (Ro + Rm)
Tm(h) = Teq + (Tm(0) - Teq) exp(-h/tau)
integral(Tm) = Teq h + (Tm(0) - Teq) tau (1 - exp(-h/tau))
```

Air temperature `Ta` can jump when heating changes. Compare mass temperatures
to check whether two schedules leave the same stored heat.

## Heat pump

The synthetic heating curve assumes a fixed 35 °C supply. From −10 to +10 °C
outdoors, capacity rises linearly from 4 to 6 kW and the coefficient of
performance rises from 2 to 4. The model rejects temperatures outside that
range. It assumes ideal modulation with no standby, cycling or defrost losses.
[EnergyPlus](https://energyplus.readthedocs.io/en/stable/guides/engineering-reference/16.6-plant-loop-heat-pumps.html)
describes those effects. The curve itself is an authored example.

`HeatPumpModel` takes outdoor temperature and a heat request. Its capacity
limits delivered heat. Dividing delivered power by the coefficient of
performance gives electrical demand. `HeatPumpBuilding` passes the delivered
heat to the thermal model for each request.

## Before the frost

The case uses the pump and thermal model to test heating schedules.
The [campaign houses](simulation.md#seasons) use the same models.
See the [case readings](api.md#read-a-residents-case) for
indoor air, wall temperature and electrical demand.
