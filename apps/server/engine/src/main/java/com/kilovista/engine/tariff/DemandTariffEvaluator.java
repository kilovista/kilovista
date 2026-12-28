// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.tariff;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

public final class DemandTariffEvaluator {
  private DemandTariffEvaluator() {}

  public static DemandBill evaluate(
      DemandChargeDefinition definition,
      TariffRounding rounding,
      List<GridEnergyInterval> intervals) {
    Objects.requireNonNull(definition, "definition");
    Objects.requireNonNull(rounding, "rounding");
    List<GridEnergyInterval> energy = List.copyOf(intervals);
    requireContiguous(energy);
    Instant start = energy.getFirst().start();
    Instant end = energy.getLast().end();
    requirePeriods(definition.periods(), start, end);
    BigDecimal rate = normalizedRate(definition.ratePerKw(), rounding.rateScale());
    int duration = definition.windowDurationSeconds();
    DemandChargeDefinition.requireAlignment(start, definition.windowOrigin(), duration);
    DemandChargeDefinition.requireAlignment(end, definition.windowOrigin(), duration);
    int count = windowCount(start, end, duration);
    var cursor = new DemandEnergyCursor(energy);
    List<DemandWindow> windows = new ArrayList<>(count);
    List<DemandPeriodCharge> charges = new ArrayList<>();
    for (DemandBillingPeriod period : definition.periods()) {
      if (period.end().isAfter(start) && period.start().isBefore(end)) {
        BigDecimal peak = periodWindows(period, definition, cursor, start, end, windows);
        charges.add(charge(period, peak, definition.windowDurationSeconds(), rate, rounding));
      }
    }
    BigDecimal total = BigDecimal.ZERO.setScale(rounding.calculationScale());
    for (DemandPeriodCharge charge : charges) {
      total = total.add(charge.calculatedAmount());
    }
    return new DemandBill(definition.currency(), windows, charges, total);
  }

  private static BigDecimal periodWindows(
      DemandBillingPeriod period,
      DemandChargeDefinition definition,
      DemandEnergyCursor cursor,
      Instant first,
      Instant runEnd,
      List<DemandWindow> windows) {
    Instant start = period.start().isAfter(first) ? period.start() : first;
    BigDecimal peak = BigDecimal.ZERO;
    while (start.isBefore(period.end()) && start.isBefore(runEnd)) {
      Instant end = start.plusSeconds(definition.windowDurationSeconds());
      BigDecimal energy = cursor.energy(end);
      windows.add(new DemandWindow(start, end, energy));
      peak = peak.max(energy);
      start = end;
    }
    return peak;
  }

  private static DemandPeriodCharge charge(
      DemandBillingPeriod period,
      BigDecimal peak,
      int duration,
      BigDecimal rate,
      TariffRounding rounding) {
    BigDecimal denominator = BigDecimal.valueOf(duration).multiply(BigDecimal.valueOf(1000));
    BigDecimal amount =
        peak.multiply(BigDecimal.valueOf(3600))
            .multiply(rate)
            .divide(denominator, rounding.calculationScale(), rounding.calculationMode());
    return new DemandPeriodCharge(period.start(), period.end(), peak, duration, amount);
  }

  private static void requireContiguous(List<GridEnergyInterval> energy) {
    if (energy.isEmpty()) {
      throw new IllegalArgumentException("Demand billing requires nonempty grid energy");
    }
    Instant cursor = energy.getFirst().start();
    for (GridEnergyInterval interval : energy) {
      if (!interval.start().equals(cursor)) {
        throw new IllegalArgumentException("Demand grid energy must be ordered and contiguous");
      }
      cursor = interval.end();
    }
  }

  private static void requirePeriods(
      List<DemandBillingPeriod> periods, Instant start, Instant end) {
    if (periods.getFirst().start().isAfter(start) || periods.getLast().end().isBefore(end)) {
      throw new IllegalArgumentException("Demand billing periods must cover the entire run");
    }
  }

  private static int windowCount(Instant first, Instant end, int duration) {
    long count = (Duration.between(first, end).toSeconds() - 1) / duration + 1;
    if (count > TariffValues.MAX_VALUES) {
      throw new IllegalArgumentException("Demand billing exceeds 200000 fixed windows");
    }
    return (int) count;
  }

  private static BigDecimal normalizedRate(BigDecimal rate, int scale) {
    try {
      return rate.setScale(scale, RoundingMode.UNNECESSARY);
    } catch (ArithmeticException exception) {
      throw new IllegalArgumentException("Demand rate must fit the declared rate scale", exception);
    }
  }
}
