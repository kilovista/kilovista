// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

final class PvSpaAngles {
  private static final double FULL_TURN = 360;

  private static final double DOMAIN_LIMIT = 1;

  private static final double UNIT_ROUNDOFF_LIMIT = 4 * StrictMath.ulp(1.0);

  private PvSpaAngles() {}

  static double normalize(double degrees) {
    if (!Double.isFinite(degrees)) {
      throw new IllegalArgumentException("SPA angle must be finite");
    }
    double normalized = degrees % FULL_TURN;
    if (normalized < 0) {
      normalized += FULL_TURN;
    }
    return normalized == 0 || normalized >= FULL_TURN ? 0 : normalized;
  }

  static double asin(double value) {
    if (!Double.isFinite(value)) {
      throw new IllegalArgumentException("SPA inverse sine requires a finite argument");
    }
    double magnitude = StrictMath.abs(value);
    double bounded = value;
    if (magnitude > DOMAIN_LIMIT) {
      if (magnitude - DOMAIN_LIMIT > UNIT_ROUNDOFF_LIMIT) {
        throw new IllegalArgumentException("SPA inverse sine exceeds the roundoff allowance");
      }
      bounded = StrictMath.copySign(DOMAIN_LIMIT, value);
    }
    return StrictMath.asin(bounded);
  }
}
