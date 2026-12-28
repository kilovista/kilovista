// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.time.Instant;
import org.junit.jupiter.api.Test;

class PvSpaTimeTest {
  @Test
  void anchorsGregorianUtcJulianDayAtJ2000Noon() {
    var time = PvSpaTime.at(Instant.parse("2000-01-01T12:00:00Z"), 0);
    assertAll(
        () -> assertEquals(2451545, time.julianDay(), "J2000 noon Julian day"),
        () -> assertEquals(0, time.julianCentury(), "J2000 century"),
        () -> assertEquals(0, time.ephemerisCentury(), "Zero delta-T ephemeris century"),
        () -> assertEquals(0, time.ephemerisMillennium(), "J2000 millennium"));
  }

  @Test
  void retainsFractionalSecondsAndSeparatesUtFromEphemerisTime() {
    var time = PvSpaTime.at(Instant.parse("2000-01-01T00:00:00.500Z"), 67);
    double day = 2451544.5 + 0.5 / 86400;
    assertAll(
        () -> assertEquals(day, time.julianDay(), "Half-second UTC day fraction"),
        () ->
            assertEquals(
                (day + 67.0 / 86400 - 2451545) / 36525,
                time.ephemerisCentury(),
                "Delta-T changes ephemeris time only"),
        () ->
            assertEquals(
                time.ephemerisCentury() / 10,
                time.ephemerisMillennium(),
                "Millennium follows ephemeris century"));
  }

  @Test
  void followsGregorianLeapDayWithoutAJulianCalendarBranch() {
    var leap = PvSpaTime.at(Instant.parse("2000-02-29T00:00:00Z"), 0);
    var next = PvSpaTime.at(Instant.parse("2000-03-01T00:00:00Z"), 0);
    assertEquals(1, next.julianDay() - leap.julianDay(), "One UTC day across Gregorian leap day");
  }

  @Test
  void rejectsUnsupportedDeltaTValues() {
    Instant midpoint = Instant.parse("2026-01-01T00:00:00Z");
    assertAll(
        () ->
            assertThrows(
                IllegalArgumentException.class,
                () -> PvSpaTime.at(midpoint, -1),
                "Negative delta-T"),
        () ->
            assertThrows(
                IllegalArgumentException.class,
                () -> PvSpaTime.at(midpoint, 301),
                "Delta-T above admitted range"),
        () ->
            assertThrows(
                IllegalArgumentException.class,
                () -> PvSpaTime.at(midpoint, Double.NaN),
                "Nonfinite delta-T"));
  }
}
