// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Optional;
import java.util.Random;
import java.util.stream.IntStream;

/** Seeded synthetic houses and their asset profiles, shared by every charging policy. */
public final class WorldEstate {
  public static final long DEFAULT_SEED = 2026;

  public static final int DEFAULT_HOUSE_COUNT = 80;

  public static final int TRANSFORMER_KVA = 400;

  private static final int HOUSES_PER_FEEDER = 20;

  private static final int PLOTS_PER_SIDE = 10;

  private static final int PLOT_PITCH_M = 20;

  private static final List<Double> GHI =
      ClearSky.clearSkyGhi(WorldTime.START, WorldTime.STEP_SECONDS, WorldTime.STEPS);

  private final List<House> generatedHouses;

  private final int carCount;

  private final int[] pvRanks;

  private final long generationSeed;

  WorldEstate(List<House> houses, int carCount, int[] pvRanks, long seed) {
    this.pvRanks = Arrays.copyOf(pvRanks, houses.size());
    generationSeed = seed;
    generatedHouses = List.copyOf(houses);
    this.carCount = carCount;
  }

  public static WorldEstate generate(long seed, int houseCount) {
    if (houseCount <= 0) {
      throw new IllegalArgumentException("Expected a positive house count");
    }
    var random = new Random(seed);
    int carCount = (int) Math.round(houseCount * 0.60);
    int pvCount = (int) Math.round(houseCount * 0.40);
    int[] carRanks = shuffledRanks(houseCount, random);
    int[] pvRanks = shuffledRanks(houseCount, random);
    var houses = new ArrayList<House>(houseCount);
    for (int id = 0; id < houseCount; id++) {
      var car =
          carRanks[id] < carCount ? Optional.of(car(carRanks[id], random)) : Optional.<Car>empty();
      double pvWp = pvRanks[id] < pvCount ? random.nextDouble(3000, 8000) : 0;
      houses.add(house(id, random, car, pvWp));
    }
    return new WorldEstate(houses, carCount, pvRanks, seed);
  }

  /** Keep the same draws across seasons, including the base profiles of later adopters. */
  public WorldEstate seasonal(Season season, WorldDay day) {
    return seasonal(season, day, Campaign.RIVERSIDE);
  }

  public WorldEstate seasonal(Season season, WorldDay day, Campaign candidate) {
    int count = generatedHouses.size();
    int cars = (int) Math.round(count * candidate.carShare(season));
    var ranks = shuffledRanks(count, new Random(generationSeed));
    var pumps = shuffledRanks(count, new Random(generationSeed ^ 0xD157L));
    var load = WorldHeating.profile(season, day, candidate);
    var houses = new ArrayList<House>();
    for (var old : generatedHouses) {
      int id = old.id();
      var car = old.car();
      if (car.isEmpty() && ranks[id] < cars) {
        car = Optional.of(car(ranks[id], new Random(generationSeed + 1009L * (id + 1))));
      }
      double wp = old.pvWp();
      if (!old.hasPv() && pvRanks[id] < Math.round(count * candidate.panelShare(season))) {
        wp = candidate.newWp();
      }
      double scale = wp * 0.85 * day.sun() / 1000;
      var pv = IntStream.range(0, WorldTime.STEPS).mapToObj(i -> scale * season.ghi(i)).toList();
      var pump =
          pumps[id] < Math.round(count * candidate.pumpShare(season)) ? load : List.<Double>of();
      houses.add(new House(id, old.feeder(), old.x(), old.y(), old.baseW(), pv, car, wp, pump));
    }
    if (candidate.finished()) {
      cars = extend(houses, cars, candidate, load, day, season);
    }
    return new WorldEstate(houses, cars, pvRanks, generationSeed);
  }

  private int extend(
      List<House> houses,
      int first,
      Campaign city,
      List<Double> heat,
      WorldDay day,
      Season season) {
    int count = houses.size();
    int extra = (int) StrictMath.round(count * city.secondCarPercent() / 100.0);
    var empty = Collections.nCopies(WorldTime.STEPS, 0.0);
    // Each second car has its own meter at its owner's plot, with no duplicate house demand.
    for (var h : generatedHouses) {
      var owner = houses.get(h.id()).car();
      if (owner.isPresent() && owner.orElseThrow().nightRank() < extra) {
        int rank = first + owner.orElseThrow().nightRank();
        var visit = car(rank, new Random(generationSeed + 7717L * (h.id() + 1)));
        houses.add(
            new House(
                houses.size(), h.feeder(), h.x(), h.y(), empty, empty, Optional.of(visit), 0));
      }
    }
    double scale = city.newWp() * .85 * day.sun() / 1000;
    var roof = IntStream.range(0, WorldTime.STEPS).mapToObj(i -> scale * season.ghi(i)).toList();
    for (int i = 0; i < city.homes(); i++) {
      var random = new Random(generationSeed + 99173L * (i + 1));
      var visit = car(first + extra + i, random);
      var h = house(count + i, random, Optional.of(visit), city.newWp());
      houses.add(
          new House(
              houses.size(),
              h.feeder(),
              h.x(),
              h.y(),
              h.baseW(),
              roof,
              h.car(),
              city.newWp(),
              heat));
    }
    return first + extra + city.homes();
  }

  public List<House> houses() {
    return generatedHouses;
  }

  public int feederCount() {
    return Math.ceilDiv(generatedHouses.size(), HOUSES_PER_FEEDER);
  }

  public long seed() {
    return generationSeed;
  }

  boolean hasBattery(int id, double share) {
    // The seeded PV order already places every PV house ahead of every other house.
    return pvRanks[id] < Math.round(share * generatedHouses.size());
  }

  int nightCarCount(double nightShare) {
    // Multiply by whole ticks first so half-car ties always round up.
    long ticks = Math.round(nightShare * 20);
    return (int) Math.round(carCount * ticks / 20.0);
  }

  static int[] shuffledRanks(int count, Random random) {
    var order = new ArrayList<>(IntStream.range(0, count).boxed().toList());
    Collections.shuffle(order, random);
    int[] ranks = new int[count];
    for (int rank = 0; rank < count; rank++) {
      ranks[order.get(rank)] = rank;
    }
    return ranks;
  }

  private static Car car(int rank, Random random) {
    return new Car(
        WorldTime.at(random.nextInt(16, 31)),
        WorldTime.at(random.nextInt(72, 81)),
        random.nextDouble(6000, 20000),
        rank);
  }

  private static House house(int id, Random random, Optional<Car> car, double pvWp) {
    int feeder = id / HOUSES_PER_FEEDER;
    int street = (id % HOUSES_PER_FEEDER) / PLOTS_PER_SIDE;
    int plot = id % PLOTS_PER_SIDE;
    int y = feeder * 160 + street * 60 + (plot % 2) * PLOT_PITCH_M;
    var base = baseProfile(random);
    var pv = GHI.stream().map(ghi -> pvWp * 0.85 * ghi / 1000).toList();
    return new House(id, feeder, plot * PLOT_PITCH_M, y, base, pv, car, pvWp);
  }

  private static List<Double> baseProfile(Random random) {
    double floorW = random.nextDouble(200, 550);
    double peakW = random.nextDouble(1500, 4000);
    int eveningQuarter = random.nextInt(72, 81);
    return IntStream.range(0, WorldTime.STEPS)
        .map(WorldTime::localQuarter)
        .mapToObj(quarter -> floorW + (peakW - floorW) * loadFraction(quarter, eveningQuarter))
        .toList();
  }

  private static double loadFraction(int quarter, int eveningQuarter) {
    return 0.35 * triangle(quarter, 30, 8)
        + 0.25 * triangle(quarter, 49, 12)
        + triangle(quarter, eveningQuarter, 14);
  }

  private static double triangle(int quarter, int centre, int halfWidth) {
    return Math.max(0, 1 - Math.abs(quarter - centre) / (double) halfWidth);
  }

  public record House(
      int id,
      int feeder,
      int x,
      int y,
      List<Double> baseW,
      List<Double> pvW,
      Optional<Car> car,
      double pvWp,
      List<Double> pumpW) {
    public House(
        int id,
        int feeder,
        int x,
        int y,
        List<Double> baseW,
        List<Double> pvW,
        Optional<Car> car,
        double pvWp) {
      this(id, feeder, x, y, baseW, pvW, car, pvWp, List.of());
    }

    public double heatPumpW(int step) {
      return pumpW.isEmpty() ? 0 : pumpW.get(step);
    }

    public House {
      pumpW = List.copyOf(pumpW);
      baseW = List.copyOf(baseW);
      pvW = List.copyOf(pvW);
    }

    public boolean hasPv() {
      return pvWp > 0;
    }
  }

  public record Car(Instant arrival, Instant departure, double needWh, int nightRank) {}
}
