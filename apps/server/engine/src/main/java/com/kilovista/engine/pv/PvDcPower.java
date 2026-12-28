// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

import java.util.Objects;

public record PvDcPower(double cellTemperatureCelsius, double idealPowerW, double powerW) {
  public PvDcPower {
    PvChecks.range(
        cellTemperatureCelsius, -Double.MAX_VALUE, Double.MAX_VALUE, "cellTemperatureCelsius");
    PvChecks.range(idealPowerW, 0, Double.MAX_VALUE, "idealPowerW");
    PvChecks.range(powerW, 0, idealPowerW, "powerW");
  }

  public static PvDcPower evaluate(
      PvEquipment equipment, PvWeatherSample weather, PvIrradiance irradiance) {
    Objects.requireNonNull(equipment, "equipment");
    Objects.requireNonNull(weather, "weather");
    Objects.requireNonNull(irradiance, "irradiance");
    return evaluate(equipment.dcRatingW(), equipment.resolvedProfile(), weather, irradiance);
  }

  // The PVWatts zero-rating reference exercises the equation without a physical array.
  static PvDcPower evaluate(
      double ratingW, PvResolvedProfile profile, PvWeatherSample weather, PvIrradiance irradiance) {
    double temperature =
        weather.ambientTemperatureCelsius()
            + irradiance.totalWPerM2()
                / (profile.heatLossCoefficient().value()
                    + profile.windLossCoefficient().value() * weather.windSpeedMPerSecond());
    double ideal =
        StrictMath.max(
            0,
            ratingW
                * (irradiance.totalWPerM2() / 1000)
                * (1 + profile.temperatureCoefficientPerCelsius().value() * (temperature - 25)));
    double retained =
        (1 - profile.otherDcLossFraction().value())
            * (1 - profile.soilingLossFraction().value())
            * (1 - profile.shadingLossFraction().value())
            * (1 - profile.snowLossFraction().value());
    return new PvDcPower(temperature, ideal, ideal * retained);
  }
}
