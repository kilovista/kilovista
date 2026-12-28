// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;

@SuppressWarnings({
  "PMD.UnitTestAssertionsShouldIncludeMessage",
  "PMD.UnitTestContainsTooManyAsserts"
})
class PvWeatherSampleTest {
  private static final Instant START = Instant.parse("2026-01-01T00:00:00Z");

  private static PvWeatherSample sample(Instant instant) {
    return new PvWeatherSample(instant, 500, 100, 400, 10, 2);
  }

  @Test
  void admitsSupportedYearEdgesAndRejectsFractionalOrUnsupportedInstants() {
    assertEquals(
        Instant.parse("2000-01-01T00:00:00Z"),
        sample(Instant.parse("2000-01-01T00:00:00Z")).instant());
    assertEquals(
        Instant.parse("2100-12-31T23:59:59Z"),
        sample(Instant.parse("2100-12-31T23:59:59Z")).instant());
    for (Instant instant :
        List.of(
            Instant.parse("1999-12-31T23:59:59Z"),
            Instant.parse("2101-01-01T00:00:00Z"),
            START.plusNanos(1))) {
      assertThrows(IllegalArgumentException.class, () -> sample(instant));
    }
  }

  @Test
  void admitsWeatherBoundsAndRejectsNonfiniteOrOutOfRangeComponents() {
    assertEquals(-90, new PvWeatherSample(START, 0, 0, 0, -90, 0).ambientTemperatureCelsius());
    assertEquals(75, new PvWeatherSample(START, 2000, 2000, 2000, 65, 75).windSpeedMPerSecond());
    for (double value : new double[] {-1, 2001, Double.NaN, Double.POSITIVE_INFINITY}) {
      assertThrows(
          IllegalArgumentException.class, () -> new PvWeatherSample(START, value, 0, 0, 0, 0));
      assertThrows(
          IllegalArgumentException.class, () -> new PvWeatherSample(START, 0, value, 0, 0, 0));
      assertThrows(
          IllegalArgumentException.class, () -> new PvWeatherSample(START, 0, 0, value, 0, 0));
    }
    for (double value : new double[] {-91, 66, Double.NaN, Double.POSITIVE_INFINITY}) {
      assertThrows(
          IllegalArgumentException.class, () -> new PvWeatherSample(START, 0, 0, 0, value, 0));
    }
    for (double value : new double[] {-1, 76, Double.NaN, Double.POSITIVE_INFINITY}) {
      assertThrows(
          IllegalArgumentException.class, () -> new PvWeatherSample(START, 0, 0, 0, 0, value));
    }
  }
}
