// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

final class PvSpaGeocentric {
  private PvSpaGeocentric() {}

  static Coordinates evaluate(
      PvSpaTime time, PvSpaHeliocentric.Coordinates earth, PvSpaNutation.Correction nutation) {
    double longitude = PvSpaAngles.normalize(earth.longitudeDegrees() + 180);
    double latitude = StrictMath.toRadians(-earth.latitudeDegrees());
    double aberration = -20.4898 / (3600 * earth.radiusAu());
    double apparent = StrictMath.toRadians(longitude + nutation.longitudeDegrees() + aberration);
    double obliquity = StrictMath.toRadians(nutation.trueObliquityDegrees());
    double rightAscension =
        StrictMath.atan2(
            StrictMath.sin(apparent) * StrictMath.cos(obliquity)
                - StrictMath.tan(latitude) * StrictMath.sin(obliquity),
            StrictMath.cos(apparent));
    double declination =
        PvSpaAngles.asin(
            StrictMath.sin(latitude) * StrictMath.cos(obliquity)
                + StrictMath.cos(latitude) * StrictMath.sin(obliquity) * StrictMath.sin(apparent));
    return new Coordinates(
        PvSpaAngles.normalize(StrictMath.toDegrees(rightAscension)),
        declination,
        sidereal(time) + nutation.longitudeDegrees() * StrictMath.cos(obliquity),
        earth.radiusAu());
  }

  private static double sidereal(PvSpaTime time) {
    double century = time.julianCentury();
    return PvSpaAngles.normalize(
        280.46061837
            + 360.98564736629 * (time.julianDay() - 2451545)
            + 0.000387933 * century * century
            - century * century * century / 38710000);
  }

  record Coordinates(
      double rightAscensionDegrees,
      double declinationRadians,
      double siderealDegrees,
      double radiusAu) {}
}
