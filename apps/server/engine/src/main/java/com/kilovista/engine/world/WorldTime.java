// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;

public final class WorldTime {
  public static final ZoneId ZONE = ZoneId.of("Europe/Warsaw");

  static final Instant START = noon(LocalDate.of(2026, 11, 7));

  public static final int STEP_MINUTES = 15;

  static final int STEP_SECONDS = STEP_MINUTES * 60;

  static final double STEP_HOURS = STEP_MINUTES / 60.0;

  public static final int STEPS = 24 * 60 / STEP_MINUTES;

  static final int EVENING_STEP = 16;

  public static final int NIGHT_STEP = 40;

  public static final int DAY_STEP = 72;

  private WorldTime() {}

  /** The fixed 96-quarter tariff grid requires an ordinary Warsaw day. */
  static Instant noon(LocalDate day) {
    var start = day.atTime(12, 0).atZone(ZONE);
    var end = start.plusDays(1);
    if (!start.getOffset().equals(end.getOffset())) {
      throw new IllegalArgumentException("The forecast day crosses a clock change");
    }
    return start.toInstant();
  }

  static Instant at(int step) {
    return START.plusSeconds((long) step * STEP_SECONDS);
  }

  static int localQuarter(int step) {
    return Math.floorMod(48 + step, STEPS);
  }

  public static double ratePerKwh(int step) {
    return step >= NIGHT_STEP && step < DAY_STEP ? 0.60 : 1.20;
  }
}
