// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.kilovista.engine.RandomCases;
import com.kilovista.engine.RandomCases.IntRange;
import com.kilovista.engine.WorldCampaign;
import com.kilovista.engine.world.Campaign;
import com.kilovista.engine.world.Season;
import com.kilovista.engine.world.WorldEstate;
import java.util.Arrays;
import java.util.List;
import java.util.Objects;
import java.util.concurrent.ForkJoinPool;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class FinaleTest {
  @Test
  void planningPeaksAreIndependentOfTrialSeed() {
    for (var key : List.of("half-sync", "half-spread-CA-BB-TS-WA", "full-sync-CA-CB-WB")) {
      var forecast = WorldCampaign.forecast(key);
      for (int seed : List.of(1, 2026)) {
        assertEquals(WorldCampaign.finale(key, seed).forecast(), forecast, key);
      }
    }
  }

  private static final Campaign CITY = Campaign.RIVERSIDE;

  @ParameterizedTest
  @CsvSource({"0, 0", "32, 3200", "64, 2400", "96, 5600", "124, 5600"})
  void directAndReplayedBillsIncludeTheSameNetworkCharge(int equipment, int charge) {
    var plan = new Finale(equipment, false, false);
    var direct = plan.day(1, 1);
    var replay = plan.replay(1, 1);
    var bill = replay.day().bill();
    assertAll(
        () -> assertEquals(charge, bill.network(), "Upgraded transformers"),
        () -> assertEquals(bill.total(), direct.bill(), "Total for the same day"),
        () -> assertEquals(replay.safe(), direct.safe(), "Same verdict"));
  }

  @RandomCases(tries = 1000, seed = 20261227L)
  void ownersStay(@IntRange(min = 2026, max = 2028) int seed) {
    var district = WorldDistrict.generate(seed);
    for (var estate : List.of(district.estateA(), district.estateB())) {
      var prior = estate.seasonal(Season.SUMMER, Season.SUMMER.forecast());
      int count = estate.houses().size();
      var event = FinaleEvent.CITY;
      int homes = event.homes();
      var city = CITY.installed(event.secondCarPercent(), true, homes, false);
      for (var season : Season.values()) {
        var next = estate.seasonal(season, season.forecast(), city);
        assertEquals(CITY.carShare(Season.SUMMER), city.carShare(season), "Base car share");
        checkOwners(prior, next);
        assertEquals(
            count + homes + count * event.secondCarPercent() / 100,
            next.houses().size(),
            "All homes and second meters");
        prior = next;
      }
    }
  }

  private static void checkOwners(WorldEstate prior, WorldEstate next) {
    for (var house : prior.houses()) {
      var now = next.houses().get(house.id());
      assertTrue(house.car().isEmpty() || house.car().equals(now.car()), "Car retained");
      assertTrue(house.pumpW().isEmpty() || !now.pumpW().isEmpty(), "Pump retained");
      assertTrue(!house.hasPv() || house.pvWp() == now.pvWp(), "Panel retained");
    }
  }

  @RandomCases(tries = 32, seed = 20261226L)
  void combination(Season season, @IntRange(min = 0, max = 4095) int mask, int mode, long seed) {
    int setting = Math.floorMod(mode, (mask & 3) == 3 ? 2 : 4);
    var plan = new FinalePhysics(FinaleEvent.CITY, season, mask, setting);
    var weather = season.trial(seed, 1, CITY);
    var compact = plan.compact(weather);
    var full = plan.full(weather);
    assertEquals(full.a(), compact.a(), "Estate A");
    assertEquals(full.b(), compact.b(), "Estate B");
    assertEquals(full.sub(), compact.sub(), "Station");
    assertEquals(full.solarA(), compact.solarA(), "Solar A");
    assertEquals(full.solarB(), compact.solarB(), "Solar B");
    assertEquals(full.bill(), compact.bill(), "Meter totals");
    assertEquals(full.carsReady(), compact.carsReady(), "Cars ready");
    var preview =
        new CampaignPhysics(2026)
            .draws(plan.forecastDay(), mask, CampaignRules.BATTERY)
            .apply(full);
    int rating = (mask & 512) == 0 ? WorldDistrict.SUBSTATION_KVA : 1000;
    var peaks =
        CampaignPlanner.readings(preview, rating).stream()
            .mapToDouble(site -> Arrays.stream(site).map(StrictMath::abs).max().orElseThrow())
            .toArray();
    var found = new double[4];
    var station = new double[2];
    plan.combine(
        compact,
        (index, a, b, c, s, ready, cause) -> {
          if (index / 4 == mask) {
            found[0] = a;
            found[1] = b;
            found[2] = c;
            found[3] = s;
            assertEquals(full.ready(), ready, "No unready cars missed");
          }
          if ((index / 4 & ~512) == (mask & ~512)) {
            station[(index / 4 & 512) / 512] = s;
          }
        });
    assertArrayEquals(peaks, found, "All peak bits");
    assertTrue(station[1] <= station[0], "Every day's upgraded station has no higher loading");
  }

  @RandomCases(tries = 30, seed = 20261227L)
  void insulation(long seed) {
    var estate = WorldDistrict.generate(2026).estateA();
    var weather = Season.WINTER.trial(seed, 1, CITY);
    var city = CITY.installed(0, true, 0, false);
    var old = estate.seasonal(Season.WINTER, weather, city).houses().getFirst().pumpW();
    var lower =
        estate
            .seasonal(Season.WINTER, weather, CITY.installed(0, true, 0, true))
            .houses()
            .getFirst()
            .pumpW();
    for (int i = 0; i < 96; i++) {
      assertTrue(lower.get(i) <= old.get(i), "Winter pump plus backup");
    }
  }

  @RandomCases(tries = 1000, seed = 20261227L)
  void monotone(@IntRange(min = 0, max = 999) int safe) {
    assertTrue(Finale.stars(safe) <= Finale.stars(safe + 1), "Another safe day");
  }

  @RandomCases(tries = 1000, seed = 20261227L)
  void square(Season season) {
    var event = FinaleEvent.CITY;
    var day = new FinalePhysics(new FinaleEvent(15, 0, 4), season, 0, 0).full(season.forecast());
    var next = event.supply(day);
    for (int i = 0; i < 96; i++) {
      double load = i >= 16 && i < 32 ? 100000 : 0;
      assertEquals(
          day.sub().get(i).watts() + load, next.sub().get(i).watts(), "Evening fast charging");
    }
    assertEquals(day.bill() + 480, next.bill(), "400 kWh at daytime price");
  }

  // Compare gross loads before timers, upstream redistribution or PV netting.
  @RandomCases(tries = 16, seed = 20261227L)
  void additionalLoads(long seed) {
    var estate = WorldDistrict.generate(2026).estateB();
    var winter = Season.WINTER.trial(seed, 1, CITY);
    var old = estate.seasonal(Season.WINTER, winter, CITY.installed(0, false, 0, false));
    var cars = estate.seasonal(Season.WINTER, winter, CITY.installed(15, false, 0, false));
    var pumps = estate.seasonal(Season.WINTER, winter, CITY.installed(0, true, 0, false));
    assertTrue(trips(cars) > trips(old), "Second EV energy");
    var spring = Season.SPRING.trial(seed, 1, CITY);
    var before = estate.seasonal(Season.SPRING, spring, CITY.installed(0, false, 0, false));
    var homes = estate.seasonal(Season.SPRING, spring, CITY.installed(0, false, 4, false));
    for (int i = 0; i < 96; i++) {
      int step = i;
      assertTrue(
          pumps.houses().stream().mapToDouble(h -> h.heatPumpW(step)).sum()
              >= old.houses().stream().mapToDouble(h -> h.heatPumpW(step)).sum(),
          "Boilers");
      assertTrue(
          homes.houses().stream().mapToDouble(h -> h.pvW().get(step)).sum()
              >= before.houses().stream().mapToDouble(h -> h.pvW().get(step)).sum(),
          "New roofs");
      assertTrue(
          homes.houses().stream().mapToDouble(h -> h.baseW().get(step)).sum()
              >= before.houses().stream().mapToDouble(h -> h.baseW().get(step)).sum(),
          "New homes");
    }
  }

  private static double trips(WorldEstate estate) {
    return estate.houses().stream()
        .flatMap(h -> h.car().stream())
        .mapToDouble(WorldEstate.Car::needWh)
        .sum();
  }

  @RandomCases(tries = 5, seed = 20261223L)
  void order(long seed) {
    var plans =
        List.of(
            new Finale(0, false, false),
            new Finale(512, false, false),
            new Finale(4095, true, false));
    try (var one = new ForkJoinPool(1);
        var four = new ForkJoinPool(4)) {
      var serial = Finale.evaluate(plans, seed, 12, one);
      var parallel = Finale.evaluate(plans.reversed(), seed, 12, four);
      for (var plan : plans) {
        for (int i = 12; i > 0; i--) {
          var single = plan.day(seed, i);
          assertEquals(
              single.safe(), Objects.requireNonNull(parallel.get(plan)).safe(i), "Independent day");
          assertEquals(single.cause(), Objects.requireNonNull(serial.get(plan)).cause(i), "Cause");
          assertEquals(
              Objects.requireNonNull(serial.get(plan)).cause(i),
              Objects.requireNonNull(parallel.get(plan)).cause(i),
              "Thread order");
        }
      }
    }
  }

  @Test
  void boundaries() {
    assertAll(
        () -> assertEquals(0, Finale.stars(849), "No stars"),
        () -> assertEquals(1, Finale.stars(850), "One star"),
        () -> assertEquals(2, Finale.stars(950), "Two stars"),
        () -> assertEquals(3, Finale.stars(980), "Three stars"));
  }

  @RandomCases(tries = 12, seed = 20261227L)
  void money(@IntRange(min = 0, max = 200) int extra) {
    var study = new FinaleStudy();
    var poor =
        study.legal(
            new FinaleStudy.Start("A", 3, 0, 0, 0, new CampaignSearch.Year(List.of(), 0, 0, 0)));
    var rich =
        study.legal(
            new FinaleStudy.Start(
                "B", 3, extra, 0, 0, new CampaignSearch.Year(List.of(), 0, 0, 0)));
    assertTrue(rich.containsAll(poor), "Every affordable plan remains possible");
  }
}
