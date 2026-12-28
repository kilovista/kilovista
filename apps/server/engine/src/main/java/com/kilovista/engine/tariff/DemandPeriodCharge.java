// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.tariff;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Objects;

public record DemandPeriodCharge(
    Instant start,
    Instant end,
    BigDecimal observedPeakEnergyWh,
    int windowDurationSeconds,
    BigDecimal calculatedAmount) {
  public DemandPeriodCharge {
    TariffValues.interval(start, end);
    GridEnergyInterval.requireEnergy(observedPeakEnergyWh);
    if (windowDurationSeconds < 1 || windowDurationSeconds > 86400) {
      throw new IllegalArgumentException(
          "Demand window duration must be between 1 and 86400 seconds");
    }
    Objects.requireNonNull(calculatedAmount, "calculatedAmount");
    GridEnergyInterval.requireEnergy(calculatedAmount);
  }
}
