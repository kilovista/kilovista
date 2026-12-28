// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.thermal;

public record ThermalNetwork(
    double capacitanceJPerK, double outdoorResistanceKPerW, double massResistanceKPerW) {
  public ThermalNetwork {
    positive(capacitanceJPerK);
    positive(outdoorResistanceKPerW);
    positive(massResistanceKPerW);
    positive(capacitanceJPerK * finite(outdoorResistanceKPerW + massResistanceKPerW));
  }

  static double finite(double value) {
    if (!Double.isFinite(value)) {
      throw new IllegalArgumentException("Thermal arithmetic must be finite");
    }
    return value;
  }

  static void positive(double value) {
    if (finite(value) <= 0) {
      throw new IllegalArgumentException("Thermal parameter must be positive");
    }
  }

  static void nonnegative(double value) {
    if (finite(value) < 0) {
      throw new IllegalArgumentException("Thermal quantity must be nonnegative");
    }
  }
}
