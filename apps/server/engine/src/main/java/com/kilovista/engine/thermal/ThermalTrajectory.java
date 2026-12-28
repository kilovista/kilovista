// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.thermal;

import java.util.OptionalDouble;

public record ThermalTrajectory(
    double initialC, double equilibriumC, double tauSeconds, double durationSeconds) {
  private static final double SERIES_LIMIT = 0.1;

  private static final double LOG_FRACTION_LIMIT = 0.5;

  public ThermalTrajectory {
    ThermalNetwork.finite(initialC);
    ThermalNetwork.finite(equilibriumC - initialC);
    ThermalNetwork.positive(tauSeconds);
    ThermalNetwork.nonnegative(durationSeconds);
  }

  public double temperatureAt(double seconds) {
    checkTime(seconds);
    double value =
        seconds / tauSeconds <= SERIES_LIMIT
            ? initialC + changeAt(seconds)
            : equilibriumC + (initialC - equilibriumC) * StrictMath.exp(-seconds / tauSeconds);
    return ThermalNetwork.finite(value);
  }

  public double terminalC() {
    return temperatureAt(durationSeconds);
  }

  double integralDifferenceBetween(double referenceC, double startSeconds, double endSeconds) {
    checkTime(startSeconds);
    checkTime(endSeconds);
    ThermalNetwork.nonnegative(endSeconds - startSeconds);
    double width = endSeconds - startSeconds;
    double startC = temperatureAt(startSeconds);
    double z = width / tauSeconds;
    if (z > SERIES_LIMIT) {
      double decayIntegral = tauSeconds * -StrictMath.expm1(-z);
      return ThermalNetwork.finite(
          (equilibriumC - referenceC) * width + (startC - equilibriumC) * decayIntegral);
    }
    double change = (equilibriumC - startC) * oneMinusPhi(z);
    return ThermalNetwork.finite(((startC - referenceC) + change) * width);
  }

  double changeAt(double seconds) {
    return (equilibriumC - initialC) * -StrictMath.expm1(-seconds / tauSeconds);
  }

  public OptionalDouble crossingSeconds(double targetC) {
    ThermalNetwork.finite(targetC);
    if (targetC == initialC) {
      return OptionalDouble.of(0);
    }
    if (!strictlyBetween(targetC, initialC, equilibriumC)) {
      return OptionalDouble.empty();
    }
    double fraction = (targetC - initialC) / (equilibriumC - initialC);
    double logarithm =
        fraction <= LOG_FRACTION_LIMIT
            ? -StrictMath.log1p(-fraction)
            : StrictMath.log(StrictMath.abs(initialC - equilibriumC))
                - StrictMath.log(StrictMath.abs(targetC - equilibriumC));
    double seconds = tauSeconds * logarithm;
    return seconds <= durationSeconds ? OptionalDouble.of(seconds) : OptionalDouble.empty();
  }

  private static boolean strictlyBetween(double target, double initial, double equilibrium) {
    return initial < equilibrium
        ? target > initial && target < equilibrium
        : target < initial && target > equilibrium;
  }

  private void checkTime(double seconds) {
    ThermalNetwork.nonnegative(seconds);
    if (seconds > durationSeconds) {
      throw new IllegalArgumentException("Time lies outside thermal segment");
    }
  }

  private static double oneMinusPhi(double value) {
    double term = value / 2;
    double sum = term;
    for (int index = 2; index <= 12; index++) {
      term *= -value / (index + 1);
      sum += term;
    }
    return sum;
  }
}
