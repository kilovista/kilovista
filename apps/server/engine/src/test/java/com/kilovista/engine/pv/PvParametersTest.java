// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.MethodSource;

@SuppressWarnings({
  "PMD.UnitTestAssertionsShouldIncludeMessage",
  "PMD.UnitTestContainsTooManyAsserts"
})
class PvParametersTest {
  @ParameterizedTest
  @EnumSource(PvParameterKind.class)
  void rejectsNonfiniteParameters(PvParameterKind kind) {
    for (double value :
        new double[] {Double.NaN, Double.POSITIVE_INFINITY, Double.NEGATIVE_INFINITY}) {
      assertThrows(IllegalArgumentException.class, () -> new PvParameter(kind, value));
    }
  }

  @ParameterizedTest
  @MethodSource("bounds")
  void admitsBoundsAndRejectsOutside(PvParameterKind kind, double lower, double upper) {
    assertEquals(lower, new PvParameter(kind, lower).value());
    assertEquals(upper, new PvParameter(kind, upper).value());
    assertThrows(IllegalArgumentException.class, () -> new PvParameter(kind, Math.nextDown(lower)));
    assertThrows(IllegalArgumentException.class, () -> new PvParameter(kind, Math.nextUp(upper)));
  }

  static Stream<Arguments> bounds() {
    return Stream.of(
        Arguments.of(PvParameterKind.GROUND_ALBEDO, 0.0, 1.0),
        Arguments.of(PvParameterKind.TEMPERATURE_COEFFICIENT, -0.01, 0.0),
        Arguments.of(PvParameterKind.HEAT_LOSS_COEFFICIENT, 1.0, 100.0),
        Arguments.of(PvParameterKind.WIND_LOSS_COEFFICIENT, 0.0, 30.0),
        Arguments.of(PvParameterKind.NOMINAL_INVERTER_EFFICIENCY, 0.8, 1.0),
        Arguments.of(PvParameterKind.STANDBY_POWER, 0.0, 1000000.0),
        Arguments.of(PvParameterKind.OTHER_DC_LOSS, 0.0, 1.0),
        Arguments.of(PvParameterKind.SOILING_LOSS, 0.0, 1.0),
        Arguments.of(PvParameterKind.SHADING_LOSS, 0.0, 1.0),
        Arguments.of(PvParameterKind.SNOW_LOSS, 0.0, 1.0),
        Arguments.of(PvParameterKind.DELTA_T_SECONDS, 0.0, 300.0));
  }

  @Test
  void rejectsWrongDeltaTKind() {
    assertThrows(
        IllegalArgumentException.class,
        () -> new PvDeltaT.Fixed(PvTestValues.parameter(PvParameterKind.STANDBY_POWER)));
  }

  @Test
  @SuppressWarnings("NullAway")
  void rejectsWrongParameterKindAndNullProfileFields() {
    assertThrows(
        IllegalArgumentException.class,
        () -> PvTestValues.profile(kind -> PvTestValues.parameter(PvParameterKind.GROUND_ALBEDO)));
    assertThrows(NullPointerException.class, () -> PvTestValues.profile(kind -> null));
    assertThrows(NullPointerException.class, () -> new PvParameter(null, 0));
    assertThrows(NullPointerException.class, () -> new PvDeltaT.Fixed(null));
  }
}
