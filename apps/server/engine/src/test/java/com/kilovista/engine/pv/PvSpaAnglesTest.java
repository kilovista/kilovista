// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

class PvSpaAnglesTest {
  @ParameterizedTest
  @CsvSource({
    "0,0",
    "360,0",
    "720,0",
    "-360,0",
    "-10,350",
    "10,10",
    "360000000045,45",
    "-360000000045,315"
  })
  void normalizesFiniteTurns(double input, double expected) {
    assertEquals(expected, PvSpaAngles.normalize(input), "Clockwise angle in one full turn");
  }

  @Test
  void canonicalizesNegativeZeroAndRoundedUpNegativeRemainder() {
    assertAll(
        () ->
            assertEquals(
                0L,
                Double.doubleToRawLongBits(PvSpaAngles.normalize(-0.0)),
                "Negative zero becomes positive zero"),
        () ->
            assertEquals(0, PvSpaAngles.normalize(-Double.MIN_VALUE), "Rounded 360 becomes zero"));
  }

  @ParameterizedTest
  @ValueSource(doubles = {Double.NaN, Double.POSITIVE_INFINITY, Double.NEGATIVE_INFINITY})
  void rejectsNonfiniteAnglesAndInverseSineArguments(double value) {
    assertAll(
        () ->
            assertThrows(
                IllegalArgumentException.class,
                () -> PvSpaAngles.normalize(value),
                "Nonfinite angles reject"),
        () ->
            assertThrows(
                IllegalArgumentException.class,
                () -> PvSpaAngles.asin(value),
                "Nonfinite inverse sine arguments reject"));
  }

  @Test
  void admitsExactlyFourUlpsOfDomainRoundoffOnBothSides() {
    double limit = 1 + 4 * StrictMath.ulp(1.0);
    assertAll(
        () ->
            assertEquals(StrictMath.PI / 2, PvSpaAngles.asin(limit), "Positive four-ULP overshoot"),
        () ->
            assertEquals(
                -StrictMath.PI / 2, PvSpaAngles.asin(-limit), "Negative four-ULP overshoot"),
        () -> assertEquals(0, PvSpaAngles.asin(0), "Interior argument"),
        () -> assertEquals(StrictMath.PI / 2, PvSpaAngles.asin(1), "Exact domain endpoint"));
  }

  @Test
  void rejectsFiveUlpsAndLargerDomainViolations() {
    double outside = 1 + 5 * StrictMath.ulp(1.0);
    assertAll(
        () ->
            assertThrows(
                IllegalArgumentException.class,
                () -> PvSpaAngles.asin(outside),
                "Positive five-ULP overshoot"),
        () ->
            assertThrows(
                IllegalArgumentException.class,
                () -> PvSpaAngles.asin(-outside),
                "Negative five-ULP overshoot"),
        () ->
            assertThrows(
                IllegalArgumentException.class,
                () -> PvSpaAngles.asin(2),
                "Large violations are not roundoff"));
  }
}
