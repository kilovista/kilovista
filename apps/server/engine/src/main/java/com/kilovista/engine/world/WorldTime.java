// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.stream.IntStream;

public final class WorldTime {
  public static final ZoneId ZONE = ZoneId.of("Europe/Warsaw");

  static final Instant START = LocalDate.of(2026, 11, 7).atTime(12, 0).atZone(ZONE).toInstant();

  public static final int STEP_MINUTES = 15;

  static final int STEP_SECONDS = STEP_MINUTES * 60;

  static final double STEP_HOURS = STEP_MINUTES / 60.0;

  static final int STEPS = 96;

  static final int EVENING_STEP = 16;

  public static final int NIGHT_STEP = 40;

  public static final int DAY_STEP = 72;

  private static final Instant[] GRID =
      IntStream.rangeClosed(0, STEPS)
          .mapToObj(i -> START.plusSeconds((long) i * STEP_SECONDS))
          .toArray(Instant[]::new);

  static final Instant NIGHT_START = at(NIGHT_STEP);

  private WorldTime() {}

  static Instant at(int step) {
    return step >= 0 && step <= STEPS ? GRID[step] : START.plusSeconds((long) step * STEP_SECONDS);
  }

  public static int step(Instant at) {
    return Math.toIntExact((at.getEpochSecond() - START.getEpochSecond()) / STEP_SECONDS);
  }

  static int localQuarter(int step) {
    return (48 + step) % STEPS;
  }

  public static double ratePerKwh(int step) {
    return step >= NIGHT_STEP && step < DAY_STEP ? 0.60 : 1.20;
  }
}
