// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Instant;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;

@SuppressWarnings({
  "PMD.UnitTestAssertionsShouldIncludeMessage",
  "PMD.UnitTestContainsTooManyAsserts"
})
class PvDeltaTEvaluatorTest {
  private static final PvDeltaT DEFAULT = new PvDeltaT.EspenakMeeus2007();

  @ParameterizedTest
  @MethodSource("calendarCases")
  void matchesIndependentDecimalEvaluation(String instant, double expected) {
    assertEquals(expected, PvDeltaTEvaluator.seconds(DEFAULT, Instant.parse(instant)), 1e-12);
  }

  static Stream<Arguments> calendarCases() {
    return Stream.of(
        Arguments.of("2000-01-01T00:00:00Z", 63.87383281095921),
        Arguments.of("2004-12-31T23:59:59.500Z", 64.70995596369829),
        Arguments.of("2005-01-01T00:00:00.500Z", 64.686337203125),
        Arguments.of("2049-12-31T23:59:59.500Z", 92.964298453125),
        Arguments.of("2050-01-01T00:00:00.500Z", 93.0847888888889),
        Arguments.of("2100-12-31T23:59:59.999999999Z", 204.99962222222223));
  }

  @Test
  void defaultUsesUtcMonthWithoutInterpolatingWithinIt() {
    assertEquals(
        PvDeltaTEvaluator.seconds(DEFAULT, Instant.parse("2026-06-01T00:00:00Z")),
        PvDeltaTEvaluator.seconds(DEFAULT, Instant.parse("2026-06-30T23:59:59.500Z")));
    assertTrue(
        PvDeltaTEvaluator.seconds(DEFAULT, Instant.parse("2026-07-01T00:00:00Z"))
            > PvDeltaTEvaluator.seconds(DEFAULT, Instant.parse("2026-06-30T23:59:59.500Z")));
  }

  @ParameterizedTest
  @ValueSource(doubles = {0, 67, 300})
  void fixedValueIsIndependentOfCalendar(double seconds) {
    PvDeltaT fixed = new PvDeltaT.Fixed(new PvParameter(PvParameterKind.DELTA_T_SECONDS, seconds));
    for (String instant : new String[] {"2000-01-01T00:00:00Z", "2100-12-31T23:59:59.500Z"}) {
      assertEquals(seconds, PvDeltaTEvaluator.seconds(fixed, Instant.parse(instant)));
    }
  }

  @ParameterizedTest
  @ValueSource(strings = {"1999-12-31T23:59:59.999999999Z", "2101-01-01T00:00:00Z"})
  void rejectsUnsupportedYearsInBothModes(String value) {
    Instant instant = Instant.parse(value);
    PvDeltaT fixed = new PvDeltaT.Fixed(PvTestValues.parameter(PvParameterKind.DELTA_T_SECONDS));
    assertThrows(IllegalArgumentException.class, () -> PvDeltaTEvaluator.seconds(DEFAULT, instant));
    assertThrows(IllegalArgumentException.class, () -> PvDeltaTEvaluator.seconds(fixed, instant));
  }

  @Test
  @SuppressWarnings("NullAway")
  void rejectsMissingModeAndMidpoint() {
    assertThrows(
        NullPointerException.class,
        () -> PvDeltaTEvaluator.seconds(null, Instant.parse("2026-01-01T00:00:00Z")));
    assertThrows(NullPointerException.class, () -> PvDeltaTEvaluator.seconds(DEFAULT, null));
  }
}
