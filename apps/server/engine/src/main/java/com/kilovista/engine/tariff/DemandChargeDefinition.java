// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.tariff;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.List;

public record DemandChargeDefinition(
    String currency,
    BigDecimal ratePerKw,
    int windowDurationSeconds,
    Instant windowOrigin,
    List<DemandBillingPeriod> periods) {
  public DemandChargeDefinition {
    currency = TariffValues.currency(currency);
    TariffValues.amount(ratePerKw.stripTrailingZeros());
    TariffValues.instant(windowOrigin);
    if (windowDurationSeconds < 1 || windowDurationSeconds > 86400) {
      throw new IllegalArgumentException(
          "Demand window duration must be between 1 and 86400 seconds");
    }
    periods = List.copyOf(periods);
    validatePeriods(periods, windowOrigin, windowDurationSeconds);
  }

  private static void validatePeriods(
      List<DemandBillingPeriod> periods, Instant origin, int duration) {
    if (periods.isEmpty()) {
      throw new IllegalArgumentException("Demand billing requires explicit billing periods");
    }
    Instant cursor = periods.getFirst().start();
    for (DemandBillingPeriod period : periods) {
      if (!period.start().equals(cursor)) {
        throw new IllegalArgumentException("Demand billing periods must be ordered and contiguous");
      }
      requireAlignment(period.start(), origin, duration);
      requireAlignment(period.end(), origin, duration);
      cursor = period.end();
    }
  }

  static void requireAlignment(Instant boundary, Instant origin, int duration) {
    if (Math.floorMod(Duration.between(origin, boundary).toSeconds(), duration) != 0) {
      throw new IllegalArgumentException(
          "Demand billing boundaries must align to the window origin");
    }
  }
}
