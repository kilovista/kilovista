// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.thermal;

public record ThermalEnergy(
    double deliveredJ, double envelopeLossJ, double storedChangeJ, double residualJ) {
  public ThermalEnergy {
    ThermalNetwork.finite(deliveredJ);
    ThermalNetwork.finite(envelopeLossJ);
    ThermalNetwork.finite(storedChangeJ);
    ThermalNetwork.finite(residualJ);
  }
}
