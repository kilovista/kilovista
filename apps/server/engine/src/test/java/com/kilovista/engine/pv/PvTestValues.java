// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

import java.util.function.Function;

final class PvTestValues {

  private PvTestValues() {}

  static PvParameter parameter(PvParameterKind kind) {
    double value =
        switch (kind) {
          case GROUND_ALBEDO -> 0.2;
          case TEMPERATURE_COEFFICIENT -> -0.004;
          case HEAT_LOSS_COEFFICIENT -> 25;
          case WIND_LOSS_COEFFICIENT -> 6.84;
          case NOMINAL_INVERTER_EFFICIENCY -> 0.96;
          case DELTA_T_SECONDS -> 67;
          default -> 0;
        };
    return new PvParameter(kind, value);
  }

  static PvResolvedProfile profile(Function<PvParameterKind, PvParameter> parameters) {
    return new PvResolvedProfile(
        parameters.apply(PvParameterKind.GROUND_ALBEDO),
        parameters.apply(PvParameterKind.TEMPERATURE_COEFFICIENT),
        parameters.apply(PvParameterKind.HEAT_LOSS_COEFFICIENT),
        parameters.apply(PvParameterKind.WIND_LOSS_COEFFICIENT),
        parameters.apply(PvParameterKind.NOMINAL_INVERTER_EFFICIENCY),
        parameters.apply(PvParameterKind.STANDBY_POWER),
        parameters.apply(PvParameterKind.OTHER_DC_LOSS),
        parameters.apply(PvParameterKind.SOILING_LOSS),
        parameters.apply(PvParameterKind.SHADING_LOSS),
        parameters.apply(PvParameterKind.SNOW_LOSS),
        new PvDeltaT.EspenakMeeus2007());
  }

  static PvEquipment equipment(double dc, double ac, double standby) {
    return new PvEquipment(
        dc,
        ac,
        35,
        180,
        profile(
            kind ->
                kind == PvParameterKind.STANDBY_POWER
                    ? new PvParameter(kind, standby)
                    : parameter(kind)));
  }
}
