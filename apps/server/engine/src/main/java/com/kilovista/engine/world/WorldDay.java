// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import java.util.Random;

/** Absolute sunlight fraction and deviations from forecast. Zero arrival seed means on time. */
public record WorldDay(
    Temperature temperature, double sun, long arrivalSeed, double tripFactor, double lateShare) {
  public record Temperature(double offsetK, boolean eveningOnly) {
    private static final int FRONT_START = 20;

    double at(int step) {
      return eveningOnly && (step < FRONT_START || step >= WorldTime.NIGHT_STEP) ? 0 : offsetK;
    }
  }

  public static WorldDay eveningFront(double offsetK, double sun, long arrivalSeed) {
    return new WorldDay(
        new Temperature(offsetK, true), sun, arrivalSeed, 1, delaysFor(arrivalSeed));
  }

  private static double delaysFor(long seed) {
    return seed == 0 ? 0 : 1.0 / 3;
  }

  public double offsetK() {
    return temperature.offsetK();
  }

  public WorldDay(double offsetK, double sun, long arrivalSeed, double tripFactor) {
    this(new Temperature(offsetK, false), sun, arrivalSeed, tripFactor, delaysFor(arrivalSeed));
  }

  public WorldDay(double offsetK, double sun, long arrivalSeed) {
    this(offsetK, sun, arrivalSeed, 1);
  }

  public WorldEstate.Car visit(WorldEstate.Car car, int delay) {
    int latest = Math.min(44, car.departureStep());
    int actual =
        Math.clamp(
            car.arrivalStep() + delay, car.arrivalStep(), Math.max(car.arrivalStep(), latest));
    return new WorldEstate.Car(
        actual, car.departureStep(), car.needWh() * tripFactor, car.nightRank());
  }

  public static int latestStart(WorldEstate.Car car, double limit) {
    double perStep = WorldPower.CHARGER_W * WorldPower.CHARGER_EFFICIENCY * WorldTime.STEP_HOURS;
    return car.departureStep() - (int) Math.ceil(car.needWh() * limit / perStep);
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
