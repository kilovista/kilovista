// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

record WorldCharging(WorldEstate.Car car, Policy policy, int start, boolean forced) {
  private static final double BATTERY_W = WorldPower.CHARGER_W * WorldPower.CHARGER_EFFICIENCY;

  enum Policy {
    ON_ARRIVAL,
    NIGHT_START
  }

  static WorldCharging assign(WorldEstate.Car car, int nightCarCount) {
    if (car.nightRank() >= nightCarCount) {
      return new WorldCharging(car, Policy.ON_ARRIVAL, car.arrivalStep(), false);
    }
    int start = Math.max(car.arrivalStep(), WorldTime.NIGHT_STEP);
    return new WorldCharging(car, Policy.NIGHT_START, start, false);
  }

  WorldCharging stagger(int offset) {
    return new WorldCharging(car, policy, car.staggeredStart(offset), false);
  }

  int requiredSteps() {
    // Round up so that a partial last interval still fits.
    return (int) Math.ceil(car.needWh() / (BATTERY_W * WorldTime.STEP_HOURS));
  }

  double deliveredWh(int step) {
    int elapsed = Math.max(0, Math.min(step, car.departureStep()) - start);
    return Math.min(car.needWh(), elapsed * WorldTime.STEP_HOURS * BATTERY_W);
  }

  double meanAcW(int step) {
    return (deliveredWh(step + 1) - deliveredWh(step))
        / (WorldTime.STEP_HOURS * WorldPower.CHARGER_EFFICIENCY);
  }
}
