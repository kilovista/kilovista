// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import java.util.SplittableRandom;

/** Authored synthetic assumptions for offline trials. No measured frequencies. */
public record TrialDays(
    double dim, // retain diffuse sunlight under heavy cloud
    double clear, // point mass at full irradiance for export stress
    double contrast, // cool clear winter, hot clear summer
    double autumn, // weaker autumn cooling
    double spring, // weaker spring warming
    double noise, // ordinary winter and summer variability
    double mildNoise, // quieter shoulder seasons
    double front, // occasional air mass unrelated to cloud cover
    double excursion, // allow cool clear and hot cloudy extremes
    double snap, // fraction of winter evenings with a front
    double severity, // spread around the known cold shock
    double baseLate, // occasional routine delays
    double cloudLate, // wet commutes delay more drivers
    double scatter, // independent traffic variation
    double disruption, // traffic incidents can delay even a sunny commute
    double extraLate, // extra share held up by an incident
    double shortfall, // ordinary journeys just below forecast
    double tail, // occasional longer journeys
    double longest // fraction of tail days at the planner's limit
    ) {
  public static final TrialDays BASELINE =
      new TrialDays(
          .2, .02, 2.5, 1.5, 1, 3.5, 2, .08, 8, .04, .4, .04, .21, .13, .02, .25, .20, .08, .25);

  public WorldDay sample(long seed, Season season, int index, Campaign candidate) {
    if (index <= 0) {
      throw new IllegalArgumentException("Expected a positive trial day");
    }
    long key = (season.start().getEpochSecond() << 32) | index;
    var random = new SplittableRandom(new SplittableRandom(seed).nextLong() ^ key);
    double sky = StrictMath.min(1, random.nextDouble() / (1 - clear));
    double sun = dim + (1 - dim) * sky;
    double late = baseLate + cloudLate * (1 - sky) + scatter * random.nextDouble();
    if (random.nextDouble() < disruption) {
      late += extraLate;
    }
    double offset = temperature(season, sky, random, candidate);
    long arrivals = random.nextLong();
    return new WorldDay(
        offset, sun, arrivals == 0 ? 1 : arrivals, trip(random, candidate.tripLimit(season)), late);
  }

  private double temperature(
      Season season, double sky, SplittableRandom random, Campaign candidate) {
    double range = season == Season.AUTUMN || season == Season.SPRING ? mildNoise : noise;
    if (random.nextDouble() < front) {
      range = excursion;
    }
    double offset = slope(season) * (2 * sky - 1) + random.nextDouble(-range, range);
    if (season == Season.WINTER) {
      // Reserve offsets below -2 K for Season's evening-only snap.
      offset =
          random.nextDouble() < snap
              ? -candidate.coldK() * (1 + random.nextDouble(-severity, severity))
              : StrictMath.max(-2, offset);
    }
    return offset;
  }

  private double slope(Season season) {
    return switch (season) {
      case WINTER -> -contrast;
      case AUTUMN -> -autumn;
      case SUMMER -> contrast;
      case SPRING -> spring;
    };
  }

  private double trip(SplittableRandom random, double limit) {
    double trip = 1 - shortfall * random.nextDouble();
    if (random.nextDouble() < tail) {
      double fraction = StrictMath.min(1, random.nextDouble() / (1 - longest));
      trip = 1 + fraction * (limit - 1);
    }
    return StrictMath.min(limit, trip);
  }
}
