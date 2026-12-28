// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import java.util.Random;

/** Absolute sunlight fraction and deviations from forecast. Zero arrival seed means on time. */
public record WorldDay(
    double offsetK, double sun, long arrivalSeed, double tripFactor, double lateShare) {
  public WorldDay(double offsetK, double sun, long arrivalSeed, double tripFactor) {
    this(offsetK, sun, arrivalSeed, tripFactor, arrivalSeed == 0 ? 0 : 1.0 / 3);
  }

  public WorldDay(double offsetK, double sun, long arrivalSeed) {
    this(offsetK, sun, arrivalSeed, 1);
  }

  public WorldEstate.Car visit(WorldEstate.Car car, int delay) {
    int latest = 44 - WorldTime.step(car.arrival());
    return new WorldEstate.Car(
        car.arrival().plusSeconds((long) Math.min(latest, delay) * WorldTime.STEP_SECONDS),
        car.departure(),
        car.needWh() * tripFactor,
        car.nightRank());
  }

  public static int latestStart(WorldEstate.Car car, double limit) {
    double perStep = WorldPower.CHARGER_W * WorldPower.CHARGER_EFFICIENCY * WorldTime.STEP_HOURS;
    return WorldTime.step(car.departure()) - (int) Math.ceil(car.needWh() * limit / perStep);
  }

  public int[] delays(long stream, int count) {
    int[] result = new int[count];
    if (arrivalSeed != 0) {
      var random = new Random(arrivalSeed ^ stream);
      var ranks = WorldEstate.shuffledRanks(count, random);
      for (int i = 0; i < count; i++) {
        if (ranks[i] < StrictMath.round(count * lateShare)) {
          result[i] = random.nextInt(1, 15);
        }
      }
    }
    return result;
  }
}
