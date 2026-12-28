// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import com.kilovista.engine.heatpump.HeatPumpModel;
import com.kilovista.engine.thermal.ThermalKernel;
import com.kilovista.engine.thermal.ThermalNetwork;
import java.util.ArrayList;
import java.util.List;

final class WorldHeating {
  private static final double BACKUP_W = 4000;

  private WorldHeating() {}

  // Identical buildings start at setpoint, so one trajectory serves every equipped house.
  static List<Double> profile(Season season, WorldDay day, Campaign candidate) {
    var house = new ThermalNetwork(12_000_000, 1 / candidate.lossWPerK(), 0.001);
    boolean cooling = season == Season.SUMMER;
    double target = cooling ? 25 : 20;
    int sign = cooling ? -1 : 1;
    double mass = target;
    var watts = new ArrayList<Double>();
    for (int step = 0; step < WorldTime.STEPS; step++) {
      double outside = season.outdoorC(step, day);
      // Solve the algebraic air-node balance at the start of the interval.
      double heat =
          (target - outside) / house.outdoorResistanceKPerW()
              + (target - mass) / house.massResistanceKPerW();
      double source = cooling ? 35 - outside : outside;
      var pump = HeatPumpModel.operate(Math.clamp(source, -10, 10), Math.max(0, sign * heat));
      double backup = cooling ? 0 : Math.min(BACKUP_W, pump.unmetW());
      var segment =
          ThermalKernel.propagate(
              house, mass, outside, sign * pump.deliveredW() + backup, WorldTime.STEP_SECONDS);
      mass = segment.massTrajectory().terminalC();
      watts.add(pump.electricW() + backup);
    }
    return List.copyOf(watts);
  }
}
