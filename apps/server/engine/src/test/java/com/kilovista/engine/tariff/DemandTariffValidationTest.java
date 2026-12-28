// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.tariff;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
import java.math.BigInteger;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import org.junit.jupiter.api.Test;

@SuppressWarnings({
  "PMD.UnitTestContainsTooManyAsserts",
  "PMD.UnitTestAssertionsShouldIncludeMessage"
})
class DemandTariffValidationTest {
  private static final Instant START = Instant.parse("2026-03-31T12:00:00Z");

  private static final String CURRENCY_CODE = "PLN";

  private static final TariffRounding ROUNDING = new TariffRounding(2, 4, RoundingMode.HALF_EVEN);

  @Test
  void rejectsPartialWindowsAtEitherRunBoundary() {
    var definition = definition(900, BigDecimal.ONE, List.of(period(0, 900)));
    assertThrows(
        IllegalArgumentException.class,
        () -> DemandTariffEvaluator.evaluate(definition, ROUNDING, List.of(grid(300, 900))));
    assertThrows(
        IllegalArgumentException.class,
        () -> DemandTariffEvaluator.evaluate(definition, ROUNDING, List.of(grid(0, 600))));
  }

  @Test
  void rejectsCrossedWindowsAndNoncontiguousGridEnergy() {
    var definition = definition(900, BigDecimal.ONE, List.of(period(-900, 1800)));
    for (List<GridEnergyInterval> invalid :
        List.of(
            List.<GridEnergyInterval>of(),
            List.of(grid(0, 1800)),
            List.of(grid(0, 600), grid(900, 1800)),
            List.of(grid(0, 900), grid(600, 1800)),
            List.of(grid(900, 1800), grid(0, 900)))) {
      assertThrows(
          IllegalArgumentException.class,
          () -> DemandTariffEvaluator.evaluate(definition, ROUNDING, invalid));
    }
  }

  @Test
  void rejectsPeriodsThatDoNotCoverTheWholeRun() {
    for (DemandBillingPeriod period : List.of(period(900, 1800), period(-900, 900))) {
      assertThrows(
          IllegalArgumentException.class,
          () ->
              DemandTariffEvaluator.evaluate(
                  definition(900, BigDecimal.ONE, List.of(period)),
                  ROUNDING,
                  List.of(grid(0, 900), grid(900, 1800))));
    }
  }

  @Test
  void rejectsUnorderedGappedOverlappingAndEmptyPeriods() {
    for (List<DemandBillingPeriod> periods :
        List.of(
            List.<DemandBillingPeriod>of(),
            List.of(period(0, 900), period(1800, 2700)),
            List.of(period(0, 1800), period(900, 2700)),
            List.of(period(900, 1800), period(0, 900)))) {
      assertThrows(IllegalArgumentException.class, () -> definition(900, BigDecimal.ONE, periods));
    }
  }

  @Test
  void rejectsInvalidDurationAlignmentOriginRate() {
    for (int duration : List.of(0, 86401)) {
      assertThrows(
          IllegalArgumentException.class,
          () -> definition(duration, BigDecimal.ONE, List.of(period(0, 900))));
      assertThrows(
          IllegalArgumentException.class,
          () ->
              new DemandPeriodCharge(
                  START, START.plusSeconds(900), BigDecimal.ZERO, duration, BigDecimal.ZERO));
    }
    assertThrows(
        IllegalArgumentException.class,
        () -> definition(900, BigDecimal.ONE.negate(), List.of(period(0, 900))));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            definition(
                900, new BigDecimal(BigInteger.ONE, Integer.MIN_VALUE), List.of(period(0, 900))));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            new DemandChargeDefinition(
                CURRENCY_CODE, BigDecimal.ONE, 900, START.plusNanos(1), List.of(period(0, 900))));
    assertThrows(
        IllegalArgumentException.class,
        () -> definition(900, BigDecimal.ONE, List.of(period(0, 901))));
  }

  @Test
  void rejectsExtremeRateScale() {
    assertThrows(
        IllegalArgumentException.class,
        () ->
            definition(
                900, new BigDecimal(BigInteger.ONE, Integer.MAX_VALUE), List.of(period(0, 900))));
  }

  @Test
  void admitsOnlyRatesExactlyRepresentableAtTheDeclaredScale() {
    assertThrows(
        IllegalArgumentException.class,
        () ->
            DemandTariffEvaluator.evaluate(
                definition(900, new BigDecimal("0.001"), List.of(period(-900, 900))),
                ROUNDING,
                List.of(grid(0, 900))));
    var bill =
        DemandTariffEvaluator.evaluate(
            definition(900, new BigDecimal("0.2000"), List.of(period(-900, 900))),
            ROUNDING,
            List.of(grid(0, 900)));
    assertEquals(new BigDecimal("0.0008"), bill.calculatedCharge());
  }

  @Test
  void boundsWindowExpansionBeforeAllocation() {
    var definition = definition(1, BigDecimal.ONE, List.of(period(0, 200001)));
    var failure =
        assertThrows(
            IllegalArgumentException.class,
            () -> DemandTariffEvaluator.evaluate(definition, ROUNDING, List.of(grid(0, 200001))));
    assertTrue(Objects.requireNonNull(failure.getMessage()).contains("200000"));
    List<GridEnergyInterval> energy = new ArrayList<>();
    for (int index = 0; index < 200000; index++) {
      energy.add(grid(index, index + 1));
    }
    var bill =
        DemandTariffEvaluator.evaluate(
            definition(1, BigDecimal.ONE, List.of(period(0, 200000))), ROUNDING, energy);
    assertEquals(200000, bill.windows().size());
    assertEquals(new BigDecimal("3.6000"), bill.calculatedCharge());
  }

  @Test
  void alignsWindowsBeforeAnOriginLaterThanTheRun() {
    var definition =
        new DemandChargeDefinition(
            CURRENCY_CODE,
            BigDecimal.ONE,
            900,
            START.plusSeconds(1800),
            List.of(period(-900, 900)));
    var bill = DemandTariffEvaluator.evaluate(definition, ROUNDING, List.of(grid(0, 900)));
    assertEquals(START, bill.windows().getFirst().start());
    assertEquals(START.plusSeconds(900), bill.windows().getFirst().end());
  }

  @Test
  @SuppressWarnings("NullAway")
  void rejectsMissingRate() {
    assertThrows(NullPointerException.class, () -> definition(900, null, List.of(period(0, 900))));
  }

  private static DemandChargeDefinition definition(
      int duration, BigDecimal rate, List<DemandBillingPeriod> periods) {
    return new DemandChargeDefinition(CURRENCY_CODE, rate, duration, START, periods);
  }

  private static DemandBillingPeriod period(long start, long end) {
    return new DemandBillingPeriod(START.plusSeconds(start), START.plusSeconds(end));
  }

  private static GridEnergyInterval grid(long start, long end) {
    return new GridEnergyInterval(
        START.plusSeconds(start), START.plusSeconds(end), BigDecimal.ONE, BigDecimal.ZERO);
  }
}
