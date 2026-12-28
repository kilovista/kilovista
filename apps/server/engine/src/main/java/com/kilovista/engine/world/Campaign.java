// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

/** Shared seasonal adoption floors and stress-day assumptions. */
public record Campaign(
    double cars,
    double pumps,
    double lossWPerK,
    double coldK,
    double longTrip,
    double pv,
    double newWp,
    double springCars,
    double summerCars,
    double summerPumps,
    double springPv,
    boolean finished,
    int secondCarPercent,
    int homes) {
  public Campaign installed(int extraCars, boolean allPumps, int extraHomes, boolean insulated) {
    return new Campaign(
        cars,
        pumps,
        insulated ? 120 : lossWPerK,
        coldK,
        longTrip,
        pv,
        newWp,
        springCars,
        summerCars,
        allPumps ? 1 : summerPumps,
        springPv,
        true,
        extraCars,
        extraHomes);
  }

  public static final Campaign RIVERSIDE =
      new Campaign(0.90, 0.45, 190, 12, 1.50, 0.85, 10000, .92, .95, .60, .80, false, 0, 0);

  /** Export restriction at estate transformers, a rule of the game. */
  public double reverseLimit() {
    return 0.70;
  }

  public double carShare(Season season) {
    if (finished) {
      return summerCars;
    }
    return switch (season) {
      case AUTUMN, WINTER -> cars;
      case SPRING -> springCars;
      case SUMMER -> summerCars;
    };
  }

  public double pumpShare(Season season) {
    return switch (finished ? Season.SUMMER : season) {
      case AUTUMN -> 0;
      case WINTER, SPRING -> pumps;
      case SUMMER -> summerPumps;
    };
  }

  public double panelShare(Season season) {
    return switch (finished ? Season.SUMMER : season) {
      case AUTUMN, WINTER -> .40;
      case SPRING -> springPv;
      case SUMMER -> pv;
    };
  }

  public double tripLimit(Season season) {
    return season == Season.AUTUMN || season == Season.SUMMER ? longTrip : 1;
  }
}
