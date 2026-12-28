// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

import java.util.Objects;

public record PvAcPower(
    double acPowerW,
    double clippedAcPowerW,
    double inverterConversionLossPowerW,
    double standbyAcPowerW) {
  private static final double REFERENCE_EFFICIENCY = 0.9637;

  public PvAcPower {
    PvChecks.range(acPowerW, 0, Double.MAX_VALUE, "acPowerW");
    PvChecks.range(clippedAcPowerW, 0, Double.MAX_VALUE, "clippedAcPowerW");
    PvChecks.range(
        inverterConversionLossPowerW, 0, Double.MAX_VALUE, "inverterConversionLossPowerW");
    PvChecks.range(standbyAcPowerW, 0, Double.MAX_VALUE, "standbyAcPowerW");
  }

  public static PvAcPower evaluate(PvEquipment equipment, PvDcPower dc) {
    Objects.requireNonNull(equipment, "equipment");
    Objects.requireNonNull(dc, "dc");

    var profile = equipment.resolvedProfile();
    double power = dc.powerW();
    double standby = profile.standbyPowerW().value();
    if (power == 0) {
      return new PvAcPower(0, 0, 0, standby);
    }
    double nominalEfficiency = profile.nominalInverterEfficiency().value();
    double dcReference = equipment.acRatingW() / nominalEfficiency;
    double load = power / dcReference;
    double unclipped =
        (nominalEfficiency / REFERENCE_EFFICIENCY)
            * dcReference
            * (-0.0162 * load * load + 0.9858 * load - 0.0059);
    if (!Double.isFinite(unclipped)) {
      throw new IllegalArgumentException("PV inverter intermediate power must be finite");
    }
    double available = StrictMath.max(0, StrictMath.min(power, unclipped));
    double ac = StrictMath.min(equipment.acRatingW(), available);
    return new PvAcPower(ac, available - ac, power - available, ac == 0 ? standby : 0);
  }
}
