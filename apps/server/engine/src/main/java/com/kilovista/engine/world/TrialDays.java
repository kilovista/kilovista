// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import com.kilovista.engine.world.WorldDay.Temperature;
import java.util.SplittableRandom;

/** Authored synthetic assumptions for offline trials. No measured frequencies. */
final class TrialDays {
  private static final Sky SKY = new Sky(.2, .02);

  private static final Traffic TRAFFIC = new Traffic(.04, .21, .13, .02, .25);

  private static final Variability WEATHER = new Variability(3.5, 2, .08, 8);

  private static final ColdFront WINTER = new ColdFront(.04, .4, -2);

  private static final Trips TRIPS = new Trips(.20, .08, .25);

  private TrialDays() {}

  /** Preserve draw order so a trial seed can be replayed independently in either JVM. */
  static WorldDay sample(long seed, Season season, int index, Campaign candidate) {
    if (index <= 0) {
      throw new IllegalArgumentException("Expected a positive trial day");
    }
    long key = (season.start().getEpochSecond() << 32) | index;
    var random = new SplittableRandom(new SplittableRandom(seed).nextLong() ^ key);
    double sky = SKY.brightness(random);
    double late = TRAFFIC.lateShare(random, sky);
    double offset = WEATHER.offset(random, season, sky);
    var temperature =
        season == Season.WINTER
            ? WINTER.sample(random, candidate.coldK(), offset)
            : new Temperature(offset, false);
    long arrivals = random.nextLong();
    double trip = TRIPS.sample(random, candidate.tripLimit(season));
    return new WorldDay(temperature, SKY.sun(sky), arrivals == 0 ? 1 : arrivals, trip, late);
  }

  private record Sky(double diffuse, double clearChance) {
    double brightness(SplittableRandom random) {
      return StrictMath.min(1, random.nextDouble() / (1 - clearChance));
    }

    double sun(double brightness) {
      return diffuse + (1 - diffuse) * brightness;
    }
  }

  private record Traffic(double base, double cloud, double scatter, double incident, double extra) {
    double lateShare(SplittableRandom random, double sky) {
      double late = base + cloud * (1 - sky) + scatter * random.nextDouble();
      return random.nextDouble() < incident ? late + extra : late;
    }
  }

  private record Variability(double noise, double mildNoise, double front, double excursion) {
    double offset(SplittableRandom random, Season season, double sky) {
      double range = season == Season.AUTUMN || season == Season.SPRING ? mildNoise : noise;
      if (random.nextDouble() < front) {
        range = excursion;
      }
      double slope =
          switch (season) {
            case WINTER -> -2.5;
            case AUTUMN -> -1.5;
            case SUMMER -> 2.5;
            case SPRING -> 1;
          };
      return slope * (2 * sky - 1) + random.nextDouble(-range, range);
    }
  }

  private record ColdFront(double chance, double severity, double ordinaryFloor) {
    Temperature sample(SplittableRandom random, double coldK, double offset) {
      if (random.nextDouble() < chance) {
        return new Temperature(-coldK * (1 + random.nextDouble(-severity, severity)), true);
      }
      return new Temperature(StrictMath.max(ordinaryFloor, offset), false);
    }
  }

  private record Trips(double shortfall, double tail, double longest) {
    double sample(SplittableRandom random, double limit) {
      double trip = 1 - shortfall * random.nextDouble();
      if (random.nextDouble() < tail) {
        double fraction = StrictMath.min(1, random.nextDouble() / (1 - longest));
        trip = 1 + fraction * (limit - 1);
      }
      return StrictMath.min(limit, trip);
    }
  }
}
