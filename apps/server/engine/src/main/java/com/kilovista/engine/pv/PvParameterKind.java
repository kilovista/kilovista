// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

public enum PvParameterKind {
  GROUND_ALBEDO(0, 1),
  TEMPERATURE_COEFFICIENT(-0.01, 0),
  HEAT_LOSS_COEFFICIENT(1, 100),
  WIND_LOSS_COEFFICIENT(0, 30),
  NOMINAL_INVERTER_EFFICIENCY(0.8, 1),
  STANDBY_POWER(0, 1000000),
  OTHER_DC_LOSS(0, 1),
  SOILING_LOSS(0, 1),
  SHADING_LOSS(0, 1),
  SNOW_LOSS(0, 1),
  DELTA_T_SECONDS(0, 300);

  private final double minimum;

  private final double maximum;

  PvParameterKind(double minimum, double maximum) {

    this.minimum = minimum;
    this.maximum = maximum;
  }

  void validate(double value) {
    PvChecks.range(value, minimum, maximum, name());
  }
}
