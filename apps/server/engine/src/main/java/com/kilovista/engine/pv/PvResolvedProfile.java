// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

import java.util.Objects;

public record PvResolvedProfile(
    PvParameter groundAlbedo,
    PvParameter temperatureCoefficientPerCelsius,
    PvParameter heatLossCoefficient,
    PvParameter windLossCoefficient,
    PvParameter nominalInverterEfficiency,
    PvParameter standbyPowerW,
    PvParameter otherDcLossFraction,
    PvParameter soilingLossFraction,
    PvParameter shadingLossFraction,
    PvParameter snowLossFraction,
    PvDeltaT deltaT) {
  public PvResolvedProfile {
    Objects.requireNonNull(groundAlbedo, "groundAlbedo").requireKind(PvParameterKind.GROUND_ALBEDO);
    Objects.requireNonNull(temperatureCoefficientPerCelsius, "temperatureCoefficientPerCelsius")
        .requireKind(PvParameterKind.TEMPERATURE_COEFFICIENT);
    Objects.requireNonNull(heatLossCoefficient, "heatLossCoefficient")
        .requireKind(PvParameterKind.HEAT_LOSS_COEFFICIENT);
    Objects.requireNonNull(windLossCoefficient, "windLossCoefficient")
        .requireKind(PvParameterKind.WIND_LOSS_COEFFICIENT);

    Objects.requireNonNull(nominalInverterEfficiency, "nominalInverterEfficiency")
        .requireKind(PvParameterKind.NOMINAL_INVERTER_EFFICIENCY);
    Objects.requireNonNull(standbyPowerW, "standbyPowerW")
        .requireKind(PvParameterKind.STANDBY_POWER);
    Objects.requireNonNull(otherDcLossFraction, "otherDcLossFraction")
        .requireKind(PvParameterKind.OTHER_DC_LOSS);
    Objects.requireNonNull(soilingLossFraction, "soilingLossFraction")
        .requireKind(PvParameterKind.SOILING_LOSS);
    Objects.requireNonNull(shadingLossFraction, "shadingLossFraction")
        .requireKind(PvParameterKind.SHADING_LOSS);
    Objects.requireNonNull(snowLossFraction, "snowLossFraction")
        .requireKind(PvParameterKind.SNOW_LOSS);
    Objects.requireNonNull(deltaT, "deltaT");
  }
}
