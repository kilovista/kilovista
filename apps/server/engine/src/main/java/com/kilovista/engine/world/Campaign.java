// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

/** Shared seasonal adoption floors and stress-day assumptions. */
public record Campaign(
    Adoption autumn,
    Adoption winter,
    Adoption spring,
    Adoption summer,
    double lossWPerK,
    double coldK,
    double longTrip,
    double newWp,
    boolean finished,
    int secondCarPercent,
    int homes) {
  public record Adoption(double cars, double pumps, double panels) {
    public Adoption {
      for (double share : new double[] {cars, pumps, panels}) {
        if (!(share >= 0 && share <= 1)) {
          throw new IllegalArgumentException("Expected an adoption share between zero and one");
        }
      }
    }
  }

  public static final Campaign RIVERSIDE =
      new Campaign(
          new Adoption(.90, 0, .40),
          new Adoption(.90, .45, .40),
          new Adoption(.92, .45, .80),
          new Adoption(.95, .60, .85),
          190,
          12,
          1.50,
          10000,
          false,
          0,
          0);

  public Campaign installed(int extraCars, boolean allPumps, int extraHomes, boolean insulated) {
    if (extraCars < 0 || extraCars > 100 * summer.cars() || extraHomes < 0) {
      throw new IllegalArgumentException(
          "Second cars require owners and housing growth must be nonnegative");
    }
    var finalSummer = allPumps ? new Adoption(summer.cars(), 1, summer.panels()) : summer;
    return new Campaign(
        autumn,
        winter,
        spring,
        finalSummer,
        insulated ? 120 : lossWPerK,
        coldK,
        longTrip,
        newWp,
        true,
        extraCars,
        extraHomes);
  }

  /** Export restriction at estate transformers, a rule of the game. */
  public double reverseLimit() {
    return 0.70;
  }

  private Adoption adoption(Season season) {
    return switch (finished ? Season.SUMMER : season) {
      case AUTUMN -> autumn;
      case WINTER -> winter;
      case SPRING -> spring;
      case SUMMER -> summer;
    };
  }

  public double carShare(Season season) {
    return adoption(season).cars();
  }

  public double pumpShare(Season season) {
    return adoption(season).pumps();
  }

  public double panelShare(Season season) {
    return adoption(season).panels();
  }

  public double tripLimit(Season season) {
    return season == Season.AUTUMN || season == Season.SUMMER ? longTrip : 1;
  }
}
