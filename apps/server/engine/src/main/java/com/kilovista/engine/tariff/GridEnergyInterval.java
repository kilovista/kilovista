// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.tariff;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Objects;

public record GridEnergyInterval(
    Instant start, Instant end, BigDecimal importEnergyWh, BigDecimal exportEnergyWh) {
  public GridEnergyInterval {
    TariffValues.interval(start, end);
    requireEnergy(importEnergyWh);
    requireEnergy(exportEnergyWh);
  }

  static void requireEnergy(BigDecimal energy) {
    Objects.requireNonNull(energy, "energyWh");
    if (energy.signum() < 0) {
      throw new IllegalArgumentException("Grid energy must be nonnegative");
    }
  }
}
