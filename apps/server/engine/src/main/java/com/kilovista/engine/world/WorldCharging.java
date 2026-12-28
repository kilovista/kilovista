// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import java.time.Instant;
import java.time.temporal.ChronoUnit;

record WorldCharging(WorldEstate.Car car, Policy policy, Instant start, boolean forced) {
  private static final double BATTERY_W = WorldPower.CHARGER_W * WorldPower.CHARGER_EFFICIENCY;

  enum Policy {
    ON_ARRIVAL,
    NIGHT_START
  }

  static WorldCharging assign(WorldEstate.Car car, int nightCarCount) {
    if (car.nightRank() >= nightCarCount) {
      return new WorldCharging(car, Policy.ON_ARRIVAL, car.arrival(), false);
    }
    var start =
        car.arrival().isAfter(WorldTime.NIGHT_START) ? car.arrival() : WorldTime.NIGHT_START;
    return new WorldCharging(car, Policy.NIGHT_START, start, false);
  }

  WorldCharging stagger(int offset) {
    var drawn = WorldTime.at(WorldTime.NIGHT_STEP + offset);
    var latest = latestStart();
    var clamped = drawn.isAfter(latest) ? latest : drawn;
    return new WorldCharging(car, policy, clamped.isBefore(start) ? start : clamped, false);
  }

  int requiredSteps() {
    // Round up so that a partial last interval still fits.
    return (int) Math.ceil(car.needWh() / (BATTERY_W * WorldTime.STEP_HOURS));
  }

  private Instant latestStart() {
    var latest = car.departure().minusSeconds((long) requiredSteps() * WorldTime.STEP_SECONDS);
    return latest.isBefore(start) ? start : latest;
  }

  double deliveredWh(Instant at) {
    var end = at.isBefore(car.departure()) ? at : car.departure();
    double hours = Math.max(0, ChronoUnit.NANOS.between(start, end) / 3.6e12);
    return Math.min(car.needWh(), hours * BATTERY_W);
  }

  double meanAcW(Instant from, Instant to) {
    return (deliveredWh(to) - deliveredWh(from))
        / (WorldTime.STEP_HOURS * WorldPower.CHARGER_EFFICIENCY);
  }
}
