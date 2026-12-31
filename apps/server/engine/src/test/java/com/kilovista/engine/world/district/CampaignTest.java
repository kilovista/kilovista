// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.kilovista.engine.RandomCases;
import com.kilovista.engine.RandomCases.IntRange;
import com.kilovista.engine.world.Campaign;
import com.kilovista.engine.world.PowerSeries;
import com.kilovista.engine.world.Season;
import com.kilovista.engine.world.WorldRun;
import com.kilovista.engine.world.WorldTime;
import com.kilovista.engine.world.district.CampaignPhysics.Outcome;
import com.kilovista.engine.world.district.CampaignPhysics.Settings;
import com.kilovista.engine.world.district.CampaignPhysics.SiteFlow;
import com.kilovista.engine.world.district.CampaignSearch.Choice;
import com.kilovista.engine.world.district.CommunityBattery.Load;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

class CampaignTest {
  @Test
  void hardForecastUsesOnTimeArrivalsAndKnownTripLimits() {
    for (var season : Season.values()) {
      var days = season.hardDays();
      assertAll(
          () -> assertEquals(.375, days.getFirst().sun(), "Midpoint cloud cover"),
          () -> assertEquals(1, days.getLast().sun(), "Clear sky"),
          () ->
              assertEquals(
                  Campaign.RIVERSIDE.tripLimit(season),
                  days.getLast().tripFactor(),
                  "Published trip stress"),
          () ->
              assertTrue(days.stream().allMatch(day -> day.arrivalSeed() == 0), "No arrival draw"));
    }
  }

  @RandomCases(tries = 150, seed = 20261108L)
  void cyclicPeakShaving(long seed, boolean estate) {
    var random = new Random(seed);
    var loads = new Load[96];
    double reverse = estate ? .7 : 1;
    double before = 0;
    for (int i = 0; i < loads.length; i++) {
      loads[i] = new Load(random.nextDouble(-500000, 600000), random.nextDouble(250000));
      before = Math.max(before, loads[i].relative(0, 400, reverse));
    }
    var battery = CampaignRules.BATTERY;
    var plan = battery.schedule(loads);
    double start = CommunityBattery.initialWh(plan);
    double soc = start;
    double input = 0;
    double output = 0;
    for (int i = 0; i < plan.length; i++) {
      assertTrue(Math.abs(plan[i]) <= battery.kw() * 1000, "Inverter rating");
      assertTrue(loads[i].relative(plan[i], 400, reverse) <= before + 1e-10, "Forecast peak");
      input += Math.max(0, plan[i]) * .25;
      output -= Math.min(0, plan[i]) * .25;
      soc += CommunityBattery.storedWh(plan[i]);
      assertTrue(soc >= -1e-6 && soc <= battery.kwh() * 1000 + 1e-6, "Usable capacity");
    }
    assertTrue(input > 0, "Active cycle");
    assertEquals(input * .9, output, 1e-6, "Round trip");
    assertEquals(start, soc, 1e-6, "Cyclic SOC");
  }

  @RandomCases(tries = 100, seed = 20261111L)
  void measuredDispatch(long seed, @IntRange(min = 0, max = 94) int k) {
    var random = new Random(seed);
    var battery = CampaignRules.BATTERY;
    var forecast = randomLoads(random);
    var plan = battery.plan(List.of(forecast));
    assertArrayEquals(
        plan.scheduled().toArray(),
        battery.follow(plan, List.of(forecast)).watts().toArray(),
        1e-6,
        "Tracking reproduces the forecast");
    var actual = randomLoads(random);
    var run = battery.follow(plan, List.of(actual));
    var edited = randomLoads(random);
    System.arraycopy(actual, 0, edited, 0, k + 1);
    var changed = battery.follow(plan, List.of(edited));
    double soc = plan.startWh();
    double cost = 0;
    for (int i = 0; i < actual.length; i++) {
      double watts = run.watts().at(i);
      if (i <= k) {
        assertEquals(watts, changed.watts().at(i), "Causal prefix");
      }
      assertTrue(Math.abs(watts) <= battery.kw() * 1000 + 1e-6, "AC power");
      soc += watts * .25 * (watts > 0 ? Math.sqrt(.9) : 1 / Math.sqrt(.9));
      assertTrue(soc >= -1e-6 && soc <= battery.kwh() * 1000 + 1e-6, "Stored energy");
      cost += watts / 4000 * WorldTime.ratePerKwh(i);
    }
    double delta = soc - plan.startWh();
    assertEquals(delta, run.changeWh(), 1e-6, "AC losses and closing balance");
    double night = delta > 0 ? -delta * Math.sqrt(.9) : -delta / Math.sqrt(.9);
    assertEquals(cost + night * .60 / 1000, run.cost(), 1e-8, "Night settlement at the meter");
  }

  private static Load[] randomLoads(Random random) {
    var loads = new Load[96];
    for (int i = 0; i < loads.length; i++) {
      loads[i] = new Load(random.nextDouble(-500000, 600000), random.nextDouble(250000));
    }
    return loads;
  }

  @RandomCases(tries = 8, seed = 20261109L)
  void onlyEstateFlowsReachMeters(Season season, boolean estateA) {
    var settings = new Settings(season, 0, true, false);
    var battery = CampaignRules.BATTERY;
    var plan = battery.plan(loads(settings, estateA, 0));
    double cost = 0;
    for (int draw = 1; draw <= 3; draw++) {
      cost += battery.follow(plan, loads(settings, estateA, draw)).cost();
    }
    int owned = CampaignPhysics.BAT_SUB | (estateA ? CampaignPhysics.BAT_A : CampaignPhysics.BAT_B);
    var result = new CampaignPhysics(2026).evaluate(season, owned, true, false, battery);
    assertEquals(cost, result.batteryEnergy(), 1e-8, "Only estate energy");
    assertEquals(result.energy() + cost, result.bill(), 1e-8, "Battery cost");
  }

  private static List<Load> loads(Settings settings, boolean estateA, int draw) {
    return settings.simulate(2026, draw).steps().stream()
        .map(
            step -> {
              var estate = estateA ? step.estateA() : step.estateB();
              return new Load(estate.transformerW(), DistrictGrid.baseW(estate));
            })
        .toList();
  }

  @RandomCases(tries = 25, seed = 20261110L)
  void networkFollowsPurchaseDates(
      @IntRange(min = 0, max = 4) int boughtA, @IntRange(min = 0, max = 4) int boughtB) {
    var physics = new CampaignPhysics(2026);
    int index = 0;
    for (var season : Season.values()) {
      boolean a = index >= boughtA;
      boolean b = index >= boughtB;
      index++;
      int owned = (a ? CampaignPhysics.LARGE_A : 0) | (b ? CampaignPhysics.LARGE_B : 0);
      var result = physics.evaluate(season, owned, true, false, CampaignRules.BATTERY);
      int houses = (a ? 80 : 0) + (b ? 60 : 0);
      assertEquals(houses * 40, result.network(), "One seasonal payment per affected house");
      assertEquals(result.energy() + result.network(), result.bill(), 1e-8, "Network charge");
    }
  }

  @RandomCases(tries = 120, seed = 20261221L)
  void inverterFollowsMeasuredExport(long seed, @IntRange(min = 0, max = 94) int k) {
    var random = new Random(seed);
    var loads = new Load[96];
    var solar = new double[96];
    var battery = new double[96];
    double depth = random.nextDouble(.2, .6);
    for (int i = 0; i < 96; i++) {
      solar[i] = random.nextDouble(800000);
      double demand = random.nextDouble(300000);
      loads[i] = new Load(demand - solar[i], demand);
      battery[i] = random.nextDouble(-Math.min(demand, 100000), 100000);
    }
    var run = new CommunityBattery.Run(new PowerSeries(battery), 0);
    var flow = SiteFlow.dispatch(run, List.of(loads), new PowerSeries(solar), depth, 280000);
    double energy = 0;
    double lost = 0;
    for (int i = 0; i < 96; i++) {
      double cut = flow.delta().at(i) - battery[i];
      checkTrim(loads[i], battery[i], solar[i], depth, cut);
      energy += cut / 4000;
      lost -= WorldRun.meterCost(-cut, WorldTime.ratePerKwh(i));
    }
    assertEquals(energy, flow.curtailedKwh(), 1e-8, "Total energy removed");
    assertEquals(lost, flow.lostSolar(), 1e-8, "Foregone export settlement");
    for (int i = k + 1; i < 96; i++) {
      loads[i] = new Load(0, 0);
      solar[i] = 0;
    }
    var changed = SiteFlow.dispatch(run, List.of(loads), new PowerSeries(solar), depth, 280000);
    for (int i = 0; i <= k; i++) {
      assertEquals(
          flow.delta().at(i), changed.delta().at(i), "Future solar cannot affect dispatch");
    }
  }

  private static void checkTrim(Load load, double battery, double solar, double depth, double cut) {
    double net = load.watts() + battery;
    double before = load.relative(battery, 400, .7);
    double after = load.relative(battery + cut, 400, .7);
    assertTrue(cut >= 0 && cut <= solar * depth + 1e-8, "Depth cap");
    assertTrue(after <= before + 1e-10, "Never increases transformer flow");
    if (net >= 0 || before <= 1) {
      assertEquals(0, cut, "No action on imports or safe exports");
    } else {
      assertTrue(after >= 1 - 1e-10, "No over-trim");
      assertTrue(
          after <= 1 + 1e-10 || Math.abs(cut - solar * depth) < 1e-8, "Limit or depth binds");
    }
    double used = Math.min(solar, solar + net);
    double exported = Math.max(0, -net - cut);
    assertEquals(solar, used + exported + cut, 1e-8, "Solar balance");
  }

  @Test
  void partialCycleFlattensSmallPeak() {
    var flows = CampaignRules.BATTERY.schedule(new Load(1000, 0), new Load(0, 0));
    assertAll(
        () -> assertEquals(1000 + flows[0], flows[1], 1e-8, "Equal net loads"),
        () -> assertEquals(-flows[0], flows[1] * .9, 1e-8, "Partial cycle losses"));
  }

  @Test
  void upgradesScaleBothDirections() {
    var load = new Load(400000, 0);
    var export = new Load(-280000, 0);
    int upgrades = CampaignPhysics.LARGE_A | CampaignPhysics.LARGE_B;
    assertAll(
        () -> assertEquals(1, load.relative(0, CampaignPhysics.ratingA(0), .7), "Base A"),
        () ->
            assertEquals(
                400.0 / 630, load.relative(0, CampaignPhysics.ratingA(upgrades), .7), "Larger A"),
        () ->
            assertEquals(
                400.0 / 630,
                export.relative(0, CampaignPhysics.ratingA(upgrades), .7),
                "Reverse A"),
        () ->
            assertEquals(
                4.0 / 3, export.relative(0, CampaignPhysics.ratingB(0), .7), "Base reverse B"),
        () ->
            assertEquals(
                1, export.relative(0, CampaignPhysics.ratingB(upgrades), .7), "Larger reverse B"));
  }

  @Test
  void upstreamLeavesOtherEstateUntouched() {
    for (boolean spread : new boolean[] {false, true}) {
      var fixed = new Settings(Season.AUTUMN, 0, true, spread);
      var left = new Settings(Season.AUTUMN, CampaignPhysics.COORD_A, true, spread);
      var right = new Settings(Season.AUTUMN, CampaignPhysics.COORD_B, true, spread);
      for (int index = 0; index <= 3; index++) {
        var baseline = fixed.simulate(2026, index);
        int draw = index;
        assertAll(
            () -> assertEquals(baseline.estateB(), left.simulate(2026, draw).estateB(), "Fixed B"),
            () ->
                assertEquals(baseline.estateA(), right.simulate(2026, draw).estateA(), "Fixed A"));
      }
    }
  }

  @Test
  void coldSnapOverridesSafeForecast() {
    var outcome =
        new CampaignPhysics(2026)
            .evaluate(Season.WINTER, CampaignPhysics.BOTH, true, false, CampaignRules.BATTERY);
    var cold = new Settings(Season.WINTER, CampaignPhysics.BOTH, true, false).simulate(2026, 2);
    assertAll(
        () -> assertEquals(cold.worstRelativeLoading(), outcome.worst(), 1e-10, "Worst draw"),
        () -> assertTrue(outcome.forecast() < 1 && outcome.worst() > 1, "Forecast misses overload"),
        () ->
            assertEquals(
                1, new Choice(1, 3, true, false, outcome).stars(true), "Overload caps stars"));
  }

  @Test
  void reserveAfterFeesAndCarry() {
    var prices = CampaignRules.PRICES;
    var choice =
        new Choice(
            0,
            CampaignPhysics.BAT_A,
            true,
            true,
            new Outcome(1.1, 1, false, 10, 0, 0, 0, 0, List.of()));
    int left = choice.balance(prices, 0, 0);
    assertAll(
        () -> assertEquals(56, left, "Fee after purchase"),
        () -> assertEquals(2, choice.stars(left >= prices.reserve()), "Reserve inclusive"),
        () -> assertEquals(1, choice.stars(false), "No reserve"),
        () ->
            assertEquals(
                101,
                new Choice(1, choice.owned(), true, true, choice.result())
                    .balance(prices, choice.owned(), left),
                "No repeat purchase"));
  }

  @Test
  @Tag("campaign-calibration")
  void deterministicSearchAndChecks() {
    var first = search();
    var second = search();
    assertAll(() -> verifySearch(first, second), () -> verifyChecks(first));
  }

  private static void verifySearch(CampaignSearch first, CampaignSearch second) {
    assertEquals(33647120, first.total(), "Affordable years");
    assertEquals(4, first.rule(0).stars(), "Buy nothing");
    assertEquals(7907, first.count(12), "Perfect years");
    for (int i = 0; i <= 12; i++) {
      assertEquals(first.count(i), second.count(i), "Histogram");
    }
    assertEquals(first.topFive(), second.topFive(), "Ranked examples");
    assertEquals(
        WorldCampaignTable.checks(first), WorldCampaignTable.checks(second), "Check evidence");
  }

  private static void verifyChecks(CampaignSearch first) {
    var checks = WorldCampaignTable.checks(first);
    // Minimal winners reach the loading limit.
    assertEquals(
        List.of(true, true, true, false, true, true),
        checks.stream().map(WorldCampaignTable.Check::held).toList(),
        checks.toString());
    assertEquals(
        List.of(101, 105, 113, 124, 197, 201, 209, 220, 295, 299, 307, 316, 391, 395, 403, 412),
        first.minimal().stream().map(CampaignSearch.Year::owned).sorted().toList(),
        "Minimal winning equipment");
    double peak =
        first.minimal().stream()
            .flatMap(y -> y.path().stream())
            .mapToDouble(c -> c.result().worst())
            .max()
            .orElseThrow();
    assertEquals(1, peak, .00001, "Peak loading");
    assertEquals(0, first.shortYears(), "Every winner buys in at least three seasons");
    assertEquals(7745, first.summerBuyers(), "Summer purchases");
    assertEquals(11, first.summerExamples(), "Minimal set with a summer purchase");
    var robustness = WorldCampaignTable.robustness(first);
    assertTrue(robustness.held(), robustness.detail());
    var variants = first.variations();
    assertEquals(
        10, CampaignRules.PRICES.neighbours().stream().distinct().count(), "Two changes per price");
    assertTrue(
        variants.stream().allMatch(CampaignSearch::paced),
        "purchase pacing survives every price change");
    assertTrue(
        variants.stream().allMatch(CampaignSearch::diverse),
        "equipment diversity survives every price change");
    var prices = CampaignRules.PRICES;
    assertTrue(prices.first() <= 2 * prices.later(), "Income cap");
    assertTrue(prices.fee() >= 1 && prices.fee() * 5 <= prices.coordination(), "Cheap spread");
  }

  private static CampaignSearch search() {
    return CampaignSearch.analyze(
        new CampaignPhysics(2026), CampaignRules.PRICES, CampaignRules.BATTERY);
  }
}
