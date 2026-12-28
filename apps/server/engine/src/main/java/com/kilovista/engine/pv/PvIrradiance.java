// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

import java.util.Objects;

public record PvIrradiance(double beamWPerM2, double skyWPerM2, double groundWPerM2) {
  private static final double HORIZON_DEGREES = 90;

  public PvIrradiance {
    PvChecks.range(beamWPerM2, 0, 2000, "beamWPerM2");
    PvChecks.range(skyWPerM2, 0, 2000, "skyWPerM2");
    PvChecks.range(groundWPerM2, 0, 1000, "groundWPerM2");
  }

  public static PvIrradiance project(
      PvSolarPosition sun, PvEquipment equipment, PvWeatherSample weather) {
    Objects.requireNonNull(sun, "sun");
    Objects.requireNonNull(equipment, "equipment");
    Objects.requireNonNull(weather, "weather");
    double zenith = StrictMath.toRadians(sun.zenithDegrees());
    double tilt = StrictMath.toRadians(equipment.tiltDegrees());
    double azimuthDifference =
        StrictMath.toRadians(sun.azimuthDegrees() - equipment.azimuthDegrees());
    double tiltCosine = StrictMath.cos(tilt);
    double incidence =
        StrictMath.cos(zenith) * tiltCosine
            + StrictMath.sin(zenith) * StrictMath.sin(tilt) * StrictMath.cos(azimuthDifference);
    double beam =
        sun.zenithDegrees() < HORIZON_DEGREES
            ? weather.dniWPerM2() * StrictMath.max(0, StrictMath.min(1, incidence))
            : 0;
    double sky = weather.dhiWPerM2() * (1 + tiltCosine) / 2;
    double ground =
        weather.ghiWPerM2()
            * equipment.resolvedProfile().groundAlbedo().value()
            * (1 - tiltCosine)
            / 2;
    return new PvIrradiance(beam, sky, ground);
  }

  public double totalWPerM2() {
    return beamWPerM2 + skyWPerM2 + groundWPerM2;
  }
}
