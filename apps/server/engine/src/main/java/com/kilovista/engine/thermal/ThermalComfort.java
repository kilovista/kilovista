// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.thermal;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

public final class ThermalComfort {
  private ThermalComfort() {}

  public static Assessment assess(ThermalTrajectory air, double lowerC, double upperC) {
    ThermalNetwork.finite(lowerC);
    ThermalNetwork.finite(upperC);
    if (lowerC > upperC) {
      throw new IllegalArgumentException("Comfort band must be ordered");
    }
    List<Double> boundaries = new ArrayList<>(List.of(0.0, air.durationSeconds()));
    air.crossingSeconds(lowerC).ifPresent(boundaries::add);
    air.crossingSeconds(upperC).ifPresent(boundaries::add);
    boundaries.sort(Comparator.naturalOrder());
    double underSeconds = 0;
    double overSeconds = 0;
    double underDegreeSeconds = 0;
    double overDegreeSeconds = 0;
    for (int index = 1; index < boundaries.size(); index++) {
      double start = boundaries.get(index - 1);
      double end = boundaries.get(index);
      double middle = start + (end - start) / 2;
      if (comparisonTemperature(air, middle, lowerC) < lowerC) {
        underSeconds += end - start;
        // Crossing and integral evaluations can round to opposite sides of the boundary.
        underDegreeSeconds += Math.max(0, -air.integralDifferenceBetween(lowerC, start, end));
      } else if (comparisonTemperature(air, middle, upperC) > upperC) {
        overSeconds += end - start;
        overDegreeSeconds += Math.max(0, air.integralDifferenceBetween(upperC, start, end));
      }
    }
    return new Assessment(underSeconds, overSeconds, underDegreeSeconds, overDegreeSeconds);
  }

  private static double comparisonTemperature(
      ThermalTrajectory trajectory, double seconds, double boundaryC) {
    double temperature = trajectory.temperatureAt(seconds);
    // An exponential approaches its equilibrium without reaching it at finite time.
    return temperature == boundaryC && trajectory.equilibriumC() == boundaryC
        ? trajectory.initialC()
        : temperature;
  }

  public record Assessment(
      double underSeconds,
      double overSeconds,
      double underDegreeSeconds,
      double overDegreeSeconds) {
    public Assessment {
      ThermalNetwork.nonnegative(underSeconds);
      ThermalNetwork.nonnegative(overSeconds);
      ThermalNetwork.nonnegative(underDegreeSeconds);
      ThermalNetwork.nonnegative(overDegreeSeconds);
    }
  }
}
