// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

import java.util.Objects;

public record PvEquipment(
    double dcRatingW,
    double acRatingW,
    double tiltDegrees,
    double azimuthDegrees,
    PvResolvedProfile resolvedProfile) {
  public PvEquipment {
    Objects.requireNonNull(resolvedProfile, "resolvedProfile");
    validateRatings(dcRatingW, acRatingW);
    PvChecks.range(tiltDegrees, 0, 90, "tiltDegrees");
    PvChecks.range(azimuthDegrees, 0, 360, "azimuthDegrees");
    PvChecks.below(azimuthDegrees, 360, "azimuthDegrees");
    PvChecks.range(resolvedProfile.standbyPowerW().value(), 0, acRatingW, "standbyPowerW");
  }

  private static void validateRatings(double dcRatingW, double acRatingW) {

    PvChecks.range(dcRatingW, 1, 1000000, "dcRatingW");
    PvChecks.range(acRatingW, 1, 1000000, "acRatingW");
    PvChecks.range(dcRatingW / acRatingW, 0.1, 2, "DC to AC ratio");
  }
}
