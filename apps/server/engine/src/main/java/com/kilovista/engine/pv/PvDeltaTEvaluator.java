// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Objects;

public final class PvDeltaTEvaluator {
  private static final double HISTORICAL_LIMIT = 2005;

  private static final double PREDICTION_LIMIT = 2050;

  private PvDeltaTEvaluator() {}

  public static double seconds(PvDeltaT mode, Instant midpoint) {
    Objects.requireNonNull(mode, "mode");
    PvChecks.midpoint(midpoint);
    return switch (mode) {
      case PvDeltaT.Fixed fixed -> fixed.seconds().value();
      case PvDeltaT.EspenakMeeus2007 ignored -> polynomial(midpoint);
    };
  }

  private static double polynomial(Instant midpoint) {
    var utc = midpoint.atOffset(ZoneOffset.UTC);
    double year = utc.getYear() + (utc.getMonthValue() - 0.5) / 12;
    double t = year - 2000;
    if (year < HISTORICAL_LIMIT) {
      return 63.86
          + t
              * (0.3345
                  + t * (-0.060374 + t * (0.0017275 + t * (0.000651814 + t * 0.00002373599))));
    }
    if (year < PREDICTION_LIMIT) {
      return 62.92 + 0.32217 * t + 0.005589 * t * t;
    }
    double centuries = (year - 1820) / 100;
    return -20 + 32 * centuries * centuries - 0.5628 * (2150 - year);
  }
}
