// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.kilovista.engine.RandomCases;
import com.kilovista.engine.RandomCases.IntRange;
import com.kilovista.engine.world.Campaign;
import com.kilovista.engine.world.Season;
import com.kilovista.engine.world.WorldDay;
import com.kilovista.engine.world.WorldEstate;
import com.kilovista.engine.world.WorldRun;
import com.kilovista.engine.world.WorldScenario;
import com.kilovista.engine.world.WorldScenario.Timers;
import com.kilovista.engine.world.WorldTime;
import com.kilovista.engine.world.district.WorldDistrictRun.Site;
import java.util.Arrays;
import java.util.List;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

class WorldSeasonTest {
  private static final WorldScenario SCENARIO =
      new WorldScenario(2026, 140, 1, Timers.COORDINATED, 0);

  @RandomCases(tries = 30, seed = 20261220L)
  void adoptionPersists(long seed, @IntRange(min = 1, max = 120) int count) {
    var baseline = WorldEstate.generate(seed, count);
    var previous = baseline;
    for (var season : Season.values()) {
      var next = baseline.seasonal(season, season.forecast());
      for (var old : previous.houses()) {
        var house = next.houses().get(old.id());
        assertEquals(old.baseW(), house.baseW(), "Stable household profile");
        assertTrue(old.car().isEmpty() || old.car().equals(house.car()), "Retained vehicle");
        assertTrue(!old.hasPv() || old.pvWp() == house.pvWp(), "Retained PV capacity");
        assertTrue(old.pumpW().isEmpty() || !house.pumpW().isEmpty(), "Retained pump");
      }
      previous = next;
    }
  }

  @Test
  void replayAndEnergy() {
    var scenario = new WorldScenario(2026, 140, 0.5, Timers.COORDINATED, 0.5);
    for (var season : Season.values()) {
      for (int index : List.of(1, 2, 3)) {
        var day = season.draw(2026, index);
        assertAll(
            () -> assertEquals(day, season.draw(2026, index), "Repeatable weather"),
            () -> verifyReplay(scenario, season, day));
      }
    }
  }

  private static void verifyReplay(WorldScenario scenario, Season season, WorldDay day) {
    var forecast = WorldDistrictRun.simulate(scenario, season, season.forecast());
    assertEquals(
        forecast,
        WorldDistrictRun.simulate(scenario, season, new WorldDay(0, 0.65, 0)),
        "Zero deviations reproduce forecast");
    var run = WorldDistrictRun.simulate(scenario, season, day);
    assertEquals(run, WorldDistrictRun.simulate(scenario, season, day), "Repeatable district day");
    assertEquals(season.start(), run.steps().getFirst().start(), "Local noon");
    for (var step : run.steps()) {
      double total = balance(step.estateA()) + balance(step.estateB()) + step.block().connectionW();
      assertEquals(total, step.substationW(), 1e-6, "District bus balance");
    }
    var a = verifyCars(run.estateA(), forecast.estateA(), season, day);
    var b = verifyCars(run.estateB(), forecast.estateB(), season, day);
    assertTrue(a + b > 0, "Delayed on-arrival visits");
  }

  private static double balance(WorldRun.Step step) {
    double total = 0;
    for (var reading : step.houses()) {
      var p = reading.power();
      double storage = p.battery().map(b -> b.powerW()).orElse(0.0);
      double demand = p.baseW() + p.heatPumpW() + p.chargingW() + storage;
      assertEquals(demand * 0.25, (p.netW() + p.pvW()) * 0.25, 1e-7, "House energy balance");
      total += p.netW();
    }
    assertEquals(total, step.transformerW(), 1e-6, "Estate bus balance");
    return total;
  }

  private static int verifyCars(WorldRun run, WorldRun forecast, Season season, WorldDay day) {
    int shifted = 0;
    var scenario = run.scenario();
    var houses =
        WorldEstate.generate(scenario.seed(), scenario.houseCount()).seasonal(season, day).houses();
    var delays = day.delays(scenario.seed(), run.cars().size());
    for (var car : run.cars()) {
      int id = car.houseId();
      var planned = houses.get(id).car().orElseThrow();
      var actual = day.visit(planned, delays[planned.nightRank()]);
      int first = firstCharge(forecast, id);
      int expected = Math.max(first, WorldTime.step(actual.arrival()));
      assertEquals(expected, firstCharge(run, id), "Only late arrivals move forecast starts");
      if (expected > first) {
        shifted++;
      }
      double wh =
          run.steps().stream()
              .mapToDouble(s -> s.houses().get(id).power().chargingW() * 0.25 * 0.9)
              .sum();
      assertEquals(car.deliveredWh(), wh, 1e-7, "Car battery energy");
      assertEquals(planned.needWh() * day.tripFactor(), wh, 1e-7, "Trip-adjusted energy");
    }
    return shifted;
  }

  private static int firstCharge(WorldRun run, int id) {
    return IntStream.range(0, 96)
        .filter(i -> run.steps().get(i).houses().get(id).power().chargingW() > 0)
        .findFirst()
        .orElseThrow();
  }

  @Test
  @Tag("campaign-calibration")
  void seasonalDecisions() {
    var result = WorldSeasonSweep.evaluate(Campaign.RIVERSIDE, 2026);
    assertAll(
        () -> assertTrue(result.autumn(), "Autumn staggered charging fails only on a draw"),
        () -> assertTrue(result.winter(), "Winter cold evening overload across timers"),
        () ->
            assertTrue(
                result.spring(), "Safe spring forecast and sunny transformer export overload"),
        () ->
            assertTrue(result.summer(), "Summer export and staggered import overload on one draw"),
        () ->
            assertTrue(
                result.maximum() <= 1.60, "Coordinated loading within 160% of directional limits"),
        () -> assertTrue(result.ready(), "All coordinated cars ready"));
  }

  @Test
  void directionalLoadingComparesEveryInterval() {
    var staggered = new WorldScenario(2026, 140, 1, Timers.STAGGERED, 0);
    var run = WorldDistrictRun.simulate(staggered, Season.SUMMER, Season.SUMMER.draw(2026, 3));
    var november = WorldDistrictRun.simulate(staggered);
    assertAll(
        () ->
            assertEquals(
                1.089,
                SeasonForecastRow.peaks(run).get(1).ratio(),
                0.001,
                "A's thermal peak is night import"),
        () ->
            assertEquals(
                0.78566 / 0.70,
                run.worstRelativeLoading(Site.A),
                0.0001,
                "Midday export wins at A"),
        () -> assertEquals(0.768 / 0.70, run.worstRelativeLoading(Site.B), 0.001, "B export limit"),
        () ->
            assertEquals(
                run.worstRelativeLoading(Site.A), run.worstRelativeLoading(), "District score"),
        () ->
            assertEquals(
                SeasonForecastRow.peaks(run).getFirst().ratio(),
                run.worstRelativeLoading(Site.SUBSTATION),
                "Substation thermal limit"),
        () ->
            assertEquals(
                SeasonForecastRow.peaks(run).getLast().ratio(),
                run.worstRelativeLoading(Site.BLOCK),
                "Block thermal limit"),
        () -> assertEquals(1.0, november.estateExportLimit(), "November thermal limit"));
  }

  @Test
  void solarLossUsesHouseholdSettlement() {
    var physics = new CampaignPhysics(2026);
    var battery = WorldCampaignTable.BATTERY;
    var both = CampaignPhysics.INVERTERS;
    var summer = physics.evaluate(Season.SUMMER, both, true, false, battery);
    var winter = physics.evaluate(Season.WINTER, both, true, false, battery);
    var storage =
        physics.evaluate(Season.SUMMER, both | CampaignPhysics.BAT_A, true, false, battery);
    assertAll(
        () -> assertTrue(summer.curtailedKwh() > 0, "Sunny exports curtailed"),
        () -> assertTrue(storage.curtailedKwh() < summer.curtailedKwh(), "Battery acts first"),
        () -> assertEquals(0, summer.lostSolar(), "No export payment"),
        () -> assertEquals(summer.energy(), summer.bill(), "No other bill charges"),
        () -> assertEquals(0, winter.curtailedKwh(), "No winter curtailment"));
  }

  @Test
  void coordinatedForecastGolden() {
    var expected =
        List.of(
            "56.0% 19:00 import | 52.7% 19:00 import | 51.4% 19:00 import"
                + " | 34.7% 23:15 import | — | 133/133 | 5544.00",
            "77.6% 00:15 import | 72.3% 01:15 import | 72.7% 04:00 import"
                + " | 51.8% 23:15 import | — | 133/133 | 9419.63",
            "49.4% 19:00 import | 51.4% 01:45 import | 49.0% 19:00 import"
                + " | 21.0% 23:15 import | A 40.8% 13:45 export | 136/136 | 3760.56",
            "46.0% 19:00 import | 49.5% 23:15 import | 46.5% 19:00 import"
                + " | 10.2% 23:30 import | A 44.1% 13:45 export | 141/141 | 3154.26");
    var actual =
        Arrays.stream(Season.values())
            .map(s -> WorldDistrictRun.simulate(SCENARIO, s, s.forecast()))
            .map(SeasonForecastRow::row)
            .toList();
    assertEquals(expected, actual, "Seasonal forecast rows");
  }
}
