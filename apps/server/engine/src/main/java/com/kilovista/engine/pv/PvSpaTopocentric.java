// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

final class PvSpaTopocentric {
  private static final double FLATTENING = 0.99664719;

  private static final double EARTH_RADIUS_M = 6378140;

  private PvSpaTopocentric() {}

  static PvSolarPosition evaluate(PvSite site, PvSpaGeocentric.Coordinates sun) {
    double latitude = StrictMath.toRadians(site.latitudeDegrees());
    double hour =
        StrictMath.toRadians(
            PvSpaAngles.normalize(
                sun.siderealDegrees() + site.longitudeDegrees() - sun.rightAscensionDegrees()));
    double parallax = StrictMath.toRadians(8.794 / (3600 * sun.radiusAu()));
    double u = StrictMath.atan(FLATTENING * StrictMath.tan(latitude));
    double height = site.altitudeM() / EARTH_RADIUS_M;
    double x = StrictMath.cos(u) + height * StrictMath.cos(latitude);
    double y = FLATTENING * StrictMath.sin(u) + height * StrictMath.sin(latitude);
    double denominator =
        StrictMath.cos(sun.declinationRadians())
            - x * StrictMath.sin(parallax) * StrictMath.cos(hour);
    double ascension =
        StrictMath.atan2(-x * StrictMath.sin(parallax) * StrictMath.sin(hour), denominator);
    double declination =
        StrictMath.atan2(
            (StrictMath.sin(sun.declinationRadians()) - y * StrictMath.sin(parallax))
                * StrictMath.cos(ascension),
            denominator);
    return position(latitude, declination, hour - ascension);
  }

  private static PvSolarPosition position(double latitude, double declination, double hour) {
    double elevation =
        PvSpaAngles.asin(
            StrictMath.sin(latitude) * StrictMath.sin(declination)
                + StrictMath.cos(latitude) * StrictMath.cos(declination) * StrictMath.cos(hour));
    double azimuth =
        StrictMath.atan2(
            StrictMath.sin(hour),
            StrictMath.cos(hour) * StrictMath.sin(latitude)
                - StrictMath.tan(declination) * StrictMath.cos(latitude));
    return new PvSolarPosition(
        90 - StrictMath.toDegrees(elevation),
        PvSpaAngles.normalize(StrictMath.toDegrees(azimuth) + 180));
  }
}
