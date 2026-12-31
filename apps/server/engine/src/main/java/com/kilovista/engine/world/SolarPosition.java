// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import java.time.Instant;
import java.time.ZoneOffset;

/** Solar position for the clear-sky irradiance model. */
final class SolarPosition {
  private static final long DAY_MS = 86_400_000;

  private static final double RADIANS = Math.PI / 180;

  private SolarPosition() {}

  static int dayOfYear(long millis) {
    return Instant.ofEpochMilli(millis).atZone(ZoneOffset.UTC).getDayOfYear();
  }

  static double cosineZenith(long millis) {
    var solar = coordinates(millis);
    double utcMinutes = Math.floorMod(millis, DAY_MS) / 60_000.0;
    double hourAngle = (utcMinutes + solar.equationMinutes() + 4 * 21) / 4 - 180;
    double cosine =
        sin(52) * sin(solar.declination()) + cos(52) * cos(solar.declination()) * cos(hourAngle);
    return Math.max(-1, Math.min(1, cosine));
  }

  private static Coordinates coordinates(long millis) {
    double centuries = (millis / (double) DAY_MS + 2_440_587.5 - 2_451_545) / 36_525;
    double longitude = (280.46646 + centuries * (36_000.76983 + centuries * 0.0003032)) % 360;
    double anomaly = 357.52911 + centuries * (35_999.05029 - centuries * 0.0001537);
    double eccentricity = 0.016708634 - centuries * (0.000042037 + centuries * 0.0000001267);
    double centre =
        sin(anomaly) * (1.914602 - centuries * (0.004817 + centuries * 0.000014))
            + sin(2 * anomaly) * (0.019993 - centuries * 0.000101)
            + sin(3 * anomaly) * 0.000289;
    double node = 125.04 - 1934.136 * centuries;
    double apparentLongitude = longitude + centre - 0.00569 - 0.00478 * sin(node);
    double meanObliquity =
        23
            + (26
                    + (21.448 - centuries * (46.815 + centuries * (0.00059 - centuries * 0.001813)))
                        / 60)
                / 60;
    double obliquity = meanObliquity + 0.00256 * cos(node);
    double y = StrictMath.pow(StrictMath.tan((obliquity * RADIANS) / 2), 2);
    double equation =
        y * sin(2 * longitude)
            - 2 * eccentricity * sin(anomaly)
            + 4 * eccentricity * y * sin(anomaly) * cos(2 * longitude)
            - 0.5 * y * y * sin(4 * longitude)
            - 1.25 * eccentricity * eccentricity * sin(2 * anomaly);
    return new Coordinates(
        StrictMath.asin(sin(obliquity) * sin(apparentLongitude)) / RADIANS,
        4 * (equation / RADIANS));
  }

  private static double sin(double degrees) {
    return StrictMath.sin(degrees * RADIANS);
  }

  private static double cos(double degrees) {
    return StrictMath.cos(degrees * RADIANS);
  }

  private record Coordinates(double declination, double equationMinutes) {}
}
