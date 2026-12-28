// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.tariff;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

@SuppressWarnings({
  "PMD.UnitTestContainsTooManyAsserts",
  "PMD.UnitTestAssertionsShouldIncludeMessage"
})
class DemandTariffEvaluatorTest {
  private static final Instant START = Instant.parse("2026-03-31T12:00:00Z");

  private static final String CURRENCY_CODE = "PLN";

  private static final String RATE = "20";

  private static final TariffRounding ROUNDING = new TariffRounding(2, 4, RoundingMode.HALF_EVEN);

  @ParameterizedTest
  @CsvSource({"1500, 120.0000", "2500, 200.0000"})
  void billsPeakImportWithoutDeductingExports(String energy, String charge) {
    var definition = definition(900, RATE, List.of(period(-900, 900)));
    var bill =
        DemandTariffEvaluator.evaluate(definition, ROUNDING, List.of(grid(0, 900, energy, "9999")));
    assertEquals(new BigDecimal(charge), bill.calculatedCharge());
    assertEquals(new BigDecimal(energy), bill.periods().getFirst().observedPeakEnergyWh());
    assertEquals(900, bill.periods().getFirst().windowDurationSeconds());
  }

  @ParameterizedTest
  @CsvSource({"0, 900, -1, 0", "0, 900, 0, -1", "900, 0, 1, 0", "0, 0, 1, 0"})
  void rejectsNegativeEnergyAndNonpositiveIntervals(
      long start, long end, String imported, String exported) {
    assertThrows(IllegalArgumentException.class, () -> grid(start, end, imported, exported));
  }

  @ParameterizedTest
  @CsvSource({"2, 2, 2.057142857142857143", "0.00000000000000000875, 1, 0.000000000000000004"})
  void roundsOnlyTheFinalSevenSecondCharge(String energy, String rate, String charge) {
    var definition = definition(7, rate, List.of(period(0, 7)));
    var rounding = new TariffRounding(2, 18, RoundingMode.HALF_EVEN);
    var bill =
        DemandTariffEvaluator.evaluate(definition, rounding, List.of(grid(0, 7, energy, "0")));
    assertEquals(new BigDecimal(charge), bill.calculatedCharge());
  }

  @Test
  void evaluatesEachPeriodIndependentlyAndSkipsUnusedPeriods() {
    var definition =
        definition(
            900,
            RATE,
            List.of(period(-1800, -900), period(-900, 900), period(900, 1800), period(1800, 2700)));
    var bill =
        DemandTariffEvaluator.evaluate(
            definition, ROUNDING, List.of(grid(0, 900, "2500", "0"), grid(900, 1800, "1000", "0")));
    assertEquals(new BigDecimal("280.0000"), bill.calculatedCharge());
    assertEquals(2, bill.periods().size());
    assertEquals(new BigDecimal("200.0000"), bill.periods().getFirst().calculatedAmount());
    assertEquals(new BigDecimal("80.0000"), bill.periods().getLast().calculatedAmount());
    assertEquals(START.plusSeconds(900), bill.periods().getLast().start());
    assertEquals(2, bill.windows().size());
  }

  @ParameterizedTest
  @CsvSource({"2026-03-29, 92", "2026-10-25, 100"})
  void evaluatesCompleteWarsawDaysInElapsedFifteenMinuteWindows(String date, int count) {
    var day = LocalDate.parse(date);
    var zone = ZoneId.of("Europe/Warsaw");
    Instant start = day.atStartOfDay(zone).toInstant();
    Instant end = day.plusDays(1).atStartOfDay(zone).toInstant();
    var period = new DemandBillingPeriod(start, end);
    var definition =
        new DemandChargeDefinition(
            CURRENCY_CODE, new BigDecimal(RATE), 900, start, List.of(period));
    List<GridEnergyInterval> energy = new ArrayList<>();
    for (Instant cursor = start; cursor.isBefore(end); cursor = cursor.plusSeconds(900)) {
      energy.add(
          new GridEnergyInterval(
              cursor, cursor.plusSeconds(900), new BigDecimal("225"), BigDecimal.ZERO));
    }
    var bill = DemandTariffEvaluator.evaluate(definition, ROUNDING, energy);
    assertEquals(count, bill.windows().size());
    assertEquals(new BigDecimal("18.0000"), bill.calculatedCharge());
    assertEquals(end, bill.windows().getLast().end());
    assertThrows(
        IllegalArgumentException.class,
        () ->
            new DemandChargeDefinition(
                CURRENCY_CODE, BigDecimal.ONE, 900, start.plusSeconds(1), List.of(period)));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            new DemandChargeDefinition(
                CURRENCY_CODE, BigDecimal.ONE, 1001, start, List.of(period)));
  }

  @Test
  void seededPhysicalSubdivisionPreservesWindowsAndPeriodCharges() {
    long seed = 470_029L;
    Random random = new Random(seed);
    var definition = definition(900, RATE, List.of(period(-900, 1800)));
    var expected =
        DemandTariffEvaluator.evaluate(
            definition, ROUNDING, List.of(grid(0, 900, "2700", "0"), grid(900, 1800, "2700", "0")));
    List<GridEnergyInterval> energy = new ArrayList<>();
    int cursor = 0;
    while (cursor < 1800) {
      int boundary = cursor < 900 ? 900 : 1800;
      int next = Math.min(cursor + random.nextInt(1, 80), boundary);
      energy.add(grid(cursor, next, Integer.toString((next - cursor) * 3), "0"));
      cursor = next;
    }
    assertEquals(
        expected,
        DemandTariffEvaluator.evaluate(definition, ROUNDING, energy),
        "Replay demand subdivision seed " + seed);
  }

  @Test
  void copiesInputsAndReturnsImmutableWindowAndPeriodLists() {
    List<DemandBillingPeriod> periods = new ArrayList<>(List.of(period(-900, 900)));
    var definition = definition(900, RATE, periods);
    periods.clear();
    List<GridEnergyInterval> energy = new ArrayList<>(List.of(grid(0, 900, "250", "0")));
    var bill = DemandTariffEvaluator.evaluate(definition, ROUNDING, energy);
    energy.clear();
    assertEquals(1, bill.windows().size());
    assertThrows(UnsupportedOperationException.class, () -> definition.periods().clear());
    assertThrows(UnsupportedOperationException.class, () -> bill.windows().clear());
    assertThrows(UnsupportedOperationException.class, () -> bill.periods().clear());
    List<DemandWindow> windows = new ArrayList<>(bill.windows());
    List<DemandPeriodCharge> charges = new ArrayList<>(bill.periods());
    var copy = new DemandBill(bill.currency(), windows, charges, bill.calculatedCharge());
    windows.clear();
    charges.clear();
    assertEquals(1, copy.windows().size());
    assertEquals(1, copy.periods().size());
  }

  private static DemandChargeDefinition definition(
      int duration, String rate, List<DemandBillingPeriod> periods) {
    return new DemandChargeDefinition(
        CURRENCY_CODE, new BigDecimal(rate), duration, START, periods);
  }

  private static DemandBillingPeriod period(long start, long end) {
    return new DemandBillingPeriod(START.plusSeconds(start), START.plusSeconds(end));
  }

  private static GridEnergyInterval grid(long start, long end, String imported, String exported) {
    return new GridEnergyInterval(
        START.plusSeconds(start),
        START.plusSeconds(end),
        new BigDecimal(imported),
        new BigDecimal(exported));
  }
}
