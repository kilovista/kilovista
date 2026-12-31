// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.kilovista.engine.RandomCases;
import com.kilovista.engine.RandomCases.IntRange;
import com.kilovista.engine.world.Campaign;
import com.kilovista.engine.world.Season;
import com.kilovista.engine.world.WorldDay;
import com.kilovista.engine.world.district.CampaignPhysics.Day;
import com.kilovista.engine.world.district.CampaignPhysics.Settings;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.function.ToDoubleFunction;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

class TrialDaysTest {
  private static final Campaign CITY = Campaign.RIVERSIDE;

  @RandomCases(tries = 500, seed = 20261222L)
  void bounded(Season season, long seed, @IntRange(min = 1) int n) {
    var day = season.trial(seed, n, CITY);
    assertTrue(day.sun() >= .2 && day.sun() <= 1, "Sunlight");
    assertTrue(day.offsetK() >= -16.8 && day.offsetK() <= 10.5, "Temperature");
    assertTrue(day.tripFactor() >= .8 && day.tripFactor() <= CITY.tripLimit(season), "Trips");
    assertTrue(day.lateShare() >= .04 && day.lateShare() <= .63, "Late share");
    for (int size : List.of(8, 50, 80)) {
      var delays = day.delays(17, size);
      assertEquals(
          StrictMath.round(size * day.lateShare()),
          Arrays.stream(delays).filter(i -> i > 0).count(),
          "Late count");
      assertTrue(Arrays.stream(delays).allMatch(i -> i >= 0 && i <= 14), "Delay");
    }
  }

  @RandomCases(tries = 50, seed = 20261223L)
  void independent(Season season, long seed) {
    var days = IntStream.rangeClosed(1, 32).mapToObj(n -> season.trial(seed, n, CITY)).toList();
    assertEquals(32, days.stream().distinct().count(), "Different days");
    var reverse =
        CompletableFuture.supplyAsync(
                () ->
                    IntStream.range(0, 32).mapToObj(i -> season.trial(seed, 32 - i, CITY)).toList())
            .join();
    assertEquals(days, reverse.reversed(), "Exact replay on a different thread");
  }

  @RandomCases(tries = 12, seed = 20261224L)
  void weather(long seed) {
    for (var season : Season.values()) {
      var sample =
          IntStream.rangeClosed(1, 3000).mapToObj(i -> season.trial(seed, i, CITY)).toList();
      var bright = sample.stream().filter(d -> d.sun() > .8).toList();
      var dark = sample.stream().filter(d -> d.sun() < .4).toList();
      assertTrue(mean(bright, WorldDay::lateShare) < mean(dark, WorldDay::lateShare), "Traffic");
      assertEquals(
          season == Season.SUMMER || season == Season.SPRING,
          mean(bright, WorldDay::offsetK) > mean(dark, WorldDay::offsetK),
          season.name());
    }
  }

  private static double mean(List<WorldDay> days, ToDoubleFunction<WorldDay> value) {
    return days.stream().mapToDouble(value).average().orElseThrow();
  }

  @Test
  void rejectsZero() {
    var winter = Season.WINTER;
    assertThrows(IllegalArgumentException.class, () -> winter.trial(1, 0, CITY), "One based");
  }

  @Test
  void eveningOnly() {
    var winter = Season.WINTER;
    var snap =
        IntStream.rangeClosed(1, 1000)
            .mapToObj(n -> winter.trial(1, n, CITY))
            .filter(d -> d.offsetK() < -2)
            .findFirst()
            .orElseThrow();
    for (int step = 0; step < 96; step++) {
      double expected = step >= 20 && step < 40 ? snap.offsetK() : 0;
      assertEquals(winter.outdoorC(step) + expected, winter.outdoorC(step, snap), "Snap");
    }
  }

  @RandomCases(tries = 12, seed = 20261225L)
  void equipmentAndTraffic(Season season, long seed) {
    var replay = new Settings(season, 0, true, false).forecast(2026);
    var weather = season.trial(seed, 1, CITY);
    var more =
        new WorldDay(
            weather.offsetK(), weather.sun(), weather.arrivalSeed(), weather.tripFactor(), 1);
    var day = Day.from(replay.apply(weather));
    var later = Day.from(replay.apply(more));
    var physics = new CampaignPhysics(2026);
    var forecast = Day.from(replay.apply(season.forecast()));
    var small =
        CampaignPlanner.readings(physics.draws(forecast, 0, WorldCampaignTable.BATTERY).apply(day));
    var large =
        CampaignPlanner.readings(
            physics
                .draws(forecast, CampaignPhysics.UPGRADES, WorldCampaignTable.BATTERY)
                .apply(day));
    for (int i = 0; i < day.a().length; i++) {
      assertEquals(day.solarA()[i], later.solarA()[i], "Solar A");
      assertEquals(day.solarB()[i], later.solarB()[i], "Solar B");
      for (int site : List.of(0, 1)) {
        assertTrue(
            StrictMath.abs(large.get(site)[i]) <= StrictMath.abs(small.get(site)[i]),
            "Transformer");
      }
    }
  }

  @Test
  void standaloneDay() {
    var season = Season.SUMMER;
    var physics = new CampaignPhysics(2026);
    int owned =
        CampaignPhysics.BAT_A
            | CampaignPhysics.COORD_A
            | CampaignPhysics.LARGE_B
            | CampaignPhysics.INV_A;
    int target = 900;
    var plan = new FinalePhysics(FinaleEvent.CITY, season, owned, 0);
    var controller = physics.draws(plan.forecastDay(), owned, WorldCampaignTable.BATTERY);
    var single = controller.apply(plan.compact(season.trial(1, target, CITY)));
    double network = CampaignPhysics.networkCharge(owned);
    var replay = new FinalePhysics(FinaleEvent.CITY, season, owned, 0);
    var control = physics.draws(replay.forecastDay(), owned, WorldCampaignTable.BATTERY);
    for (int i = 1; i <= 1000; i++) {
      var actual = control.apply(replay.compact(season.trial(1, i, CITY)));
      if (i == target) {
        assertAll(
            () ->
                assertEquals(
                    TrialStats.read(single, WorldDistrict.SUBSTATION_KVA),
                    TrialStats.read(actual, WorldDistrict.SUBSTATION_KVA),
                    "Same loading, driver and readiness"),
            () ->
                assertEquals(
                    CampaignPlanner.bill(single, network),
                    CampaignPlanner.bill(actual, network),
                    "Same bill"));
      }
    }
  }

  @Test
  void knownDays() {
    // Riverside seed 2026, three seasonal draws.
    var expected =
        List.of(
            new WorldDay(
                -1.9750023518188118, 0.7605795638148678, 4081083401455973387L, 0.8390487878491959),
            new WorldDay(3.0, 0.42135323323347945, 5609698777055367408L, 1.0),
            new WorldDay(-3.0, 1.0, 1730773906727763558L, 1.5),
            new WorldDay(
                0.3486236082991043, 0.3357534637641429, 1105002386705814965L, 0.9435412452293864),
            new WorldDay(-12.0, 0.4573099744334552, -8724251419805918814L, 1.0),
            new WorldDay(2.0, 1.0, 5231783712202307640L, 1.0),
            new WorldDay(
                1.2289010781795415, 0.35453257386840215, -190164540010105846L, 0.8290659426890231),
            new WorldDay(3.0, 0.3972917732884217, -8329175564007245111L, 1.0),
            new WorldDay(3.0, 1.0, 544266760935313838L, 1.0),
            new WorldDay(
                1.418268306955456, 0.5976306665806408, -904570310301731012L, 0.889852557940077),
            new WorldDay(5.0, 0.30567208413457014, 8459223447836101075L, 1.0),
            new WorldDay(-2.0, 1.0, -2348095213874235968L, 1.5));
    var actual =
        Arrays.stream(Season.values())
            .flatMap(s -> IntStream.rangeClosed(1, 3).mapToObj(i -> s.draw(2026, i)))
            .toList();
    assertEquals(expected, actual, "Known draws");
  }
}
