// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.heatpump;

/** Authored heating-only performance at fixed 35 degrees Celsius supply. */
public final class HeatPumpModel {
  private HeatPumpModel() {}

  public static Performance performance(double outdoorC) {
    if (!Double.isFinite(outdoorC) || outdoorC < -10 || outdoorC > 10) {
      throw new IllegalArgumentException("Outdoor temperature must be within [-10, 10] Celsius");
    }
    return new Performance(5000 + 100 * outdoorC, 3 + outdoorC / 10);
  }

  public static Operation operate(double outdoorC, double requestedW) {
    nonnegative(requestedW);
    var performance = performance(outdoorC);
    double delivered = Math.min(requestedW, performance.capacityW());
    double electric = delivered / performance.cop();
    return new Operation(
        requestedW, delivered, electric, delivered - electric, requestedW - delivered);
  }

  static void nonnegative(double value) {
    if (!Double.isFinite(value) || value < 0) {
      throw new IllegalArgumentException("Heat-pump quantity must be finite and nonnegative");
    }
  }

  public record Performance(double capacityW, double cop) {}

  public record Operation(
      double requestedW, double deliveredW, double electricW, double ambientW, double unmetW) {}
}
