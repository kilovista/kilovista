// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;

record PvSpaTime(
    double julianDay, double julianCentury, double ephemerisCentury, double ephemerisMillennium) {
  private static final long EPOCH_DAY = LocalDate.of(2000, 1, 1).toEpochDay();

  private static final double EPOCH_JULIAN_DAY = 2451545;

  private static final double DAYS_PER_CENTURY = 36525;

  private static final double NANOS_PER_DAY = 86400000000000.0;

  static PvSpaTime at(Instant midpoint, double deltaTSeconds) {
    PvChecks.midpoint(midpoint);
    PvChecks.range(deltaTSeconds, 0, 300, "deltaTSeconds");
    LocalDate date = midpoint.atOffset(ZoneOffset.UTC).toLocalDate();
    Instant midnight = date.atStartOfDay().toInstant(ZoneOffset.UTC);
    double fraction = Duration.between(midnight, midpoint).toNanos() / NANOS_PER_DAY;
    double day = EPOCH_JULIAN_DAY + date.toEpochDay() - EPOCH_DAY - 0.5 + fraction;
    double ephemerisDay = day + deltaTSeconds / 86400;
    double century = (day - EPOCH_JULIAN_DAY) / DAYS_PER_CENTURY;
    double ephemerisCentury = (ephemerisDay - EPOCH_JULIAN_DAY) / DAYS_PER_CENTURY;
    return new PvSpaTime(day, century, ephemerisCentury, ephemerisCentury / 10);
  }
}
