// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import static com.kilovista.engine.world.district.CampaignRules.BATTERY;
import static com.kilovista.engine.world.district.CampaignRules.PRICES;
import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.kilovista.engine.WorldCampaign;
import com.kilovista.engine.WorldCampaign.Day;
import com.kilovista.engine.WorldCampaign.Plan;
import com.kilovista.engine.WorldCampaign.Reason;
import com.kilovista.engine.world.PowerSeries;
import com.kilovista.engine.world.Season;
import com.kilovista.engine.world.WorldTime;
import com.kilovista.engine.world.district.CampaignPhysics.Settings;
import com.kilovista.engine.world.district.CommunityBattery.Load;
import com.kilovista.engine.world.district.WorldDistrictRun.Site;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class GridReasonTest {
  private static final String EARLY = "coordination-early";

  private static final String INVERTERS = "inverters";

  private static final String LIMIT = "battery-limit";

  private final CampaignPlanner planner = new CampaignPlanner();

  private final CampaignPhysics physics = new CampaignPhysics(CampaignRules.SEED);

  @ParameterizedTest(name = "{0} {1} {2} at {3} from step {4}")
  @CsvSource({
    "AUTUMN, CA-CB, coordination-early, A, 30, 30, 1.001",
    "AUTUMN, CB-IA, inverters, A, 30, 30, 1.001",
    "WINTER, CA-BA-BB, battery-empty, B, 37, 40, 1.043",
    "WINTER, BA-BB-BS, battery-empty, SUBSTATION, 37, 40, 1.088",
    "WINTER, BS-TA-TB, battery-limit, SUBSTATION, 27, 27, 1.156",
    "SPRING, CA, coordination-solar, A, 7, 7, 1.021",
    "SUMMER, BA-BB, battery-full, A, 11, 11, 1.083"
  })
  void halfNightExamples(
      Season season, String items, String key, String site, int since, int peakStep, double peak) {
    var plan = planner.plan(season, List.of(items.split("-")), false, false);
    assertAll(
        () -> assertEquals(new Reason(key, site, since), plan.reason(), "Explanation"),
        () -> assertEquals(peakStep, plan.days().get(worst(plan)).worstStep(), "Peak step"),
        () -> assertEquals(peak, plan.worstDraw(), .0005, "Peak"));
  }

  private static int worst(Plan plan) {
    for (int i = 1; i < plan.days().size(); i++) {
      if (plan.days().get(i).worstRelativeLoading() == plan.worstDraw()) {
        return i;
      }
    }
    throw new AssertionError("Missing scored peak");
  }

  @Test
  void allPlansExplainOnlyGridLosses() {
    assertEquals(
        Map.of(
            "battery-full",
            284,
            LIMIT,
            237,
            "battery-empty",
            80,
            "coordination-solar",
            215,
            EARLY,
            44,
            INVERTERS,
            253,
            "none",
            909),
        affordableLosses(),
        "Affordable losses");
  }

  private Map<String, Integer> affordableLosses() {
    var counts = new HashMap<String, Integer>();
    int budget = PRICES.first();
    for (var season : Season.values()) {
      for (int mask = 0; mask <= CampaignPhysics.ALL; mask++) {
        for (int mode = 0; mode < 4; mode++) {
          var plan = planner.plan(season, mask, mode >= 2, mode % 2 == 1);
          verifyCharge(plan);
          verifyReason(plan, season, mask);
          countLoss(counts, plan, mask, budget);
        }
      }
      budget += PRICES.later();
    }
    return counts;
  }

  private static void countLoss(Map<String, Integer> counts, Plan plan, int mask, int budget) {
    // When both estates coordinate, spreading changes neither timers nor fees.
    boolean duplicate = plan.spread() && (mask & CampaignPhysics.BOTH) == CampaignPhysics.BOTH;
    if (!duplicate && !plan.gridStar() && PRICES.cost(mask) + plan.fee() <= budget) {
      var reason = plan.reason();
      counts.merge(reason == null ? "none" : reason.key(), 1, Integer::sum);
    }
  }

  private static void verifyCharge(Plan plan) {
    var expected = new HashSet<String>();
    var sites = Map.of("BA", "A", "BB", "B", "BS", "SUBSTATION");
    sites.forEach(
        (item, site) -> {
          if (plan.owned().contains(item)) {
            expected.add(site);
          }
        });
    var traces = new ArrayList<>(plan.days().stream().map(Day::charge).toList());
    traces.add(plan.hardDay().charge());
    for (var charge : traces) {
      assertEquals(expected, charge.keySet(), "Owned batteries");
      for (var trace : charge.values()) {
        assertEquals(96, trace.size(), "Quarters");
        assertTrue(trace.stream().allMatch(n -> n >= 0 && n <= 100), "Percent");
      }
    }
  }

  private void verifyReason(Plan plan, Season season, int mask) {
    var reason = plan.reason();
    if (mask == 0 || plan.gridStar()) {
      assertNull(reason, "No equipment explanation");
    }
    if (reason == null) {
      return;
    }
    int index = worst(plan);
    var day = plan.days().get(index);
    assertEquals(day.worstSite(), reason.site(), "Worst site");
    if (reason.key().startsWith("battery-")) {
      var settings = new Settings(season, mask & CampaignPhysics.BOTH, plan.full(), plan.spread());
      verifyBattery(day, reason, physics.preview(settings, mask, BATTERY).get(index), mask);
      return;
    }
    assertEquals(day.worstStep(), reason.step(), "Peak quarter");
    if (EARLY.equals(reason.key())) {
      assertTrue(reason.step() < WorldTime.NIGHT_STEP, "Before night");
    }
    if (INVERTERS.equals(reason.key())) {
      int bit = "A".equals(reason.site()) ? CampaignPhysics.INV_A : CampaignPhysics.INV_B;
      var without = planner.plan(season, mask & ~bit, plan.full(), plan.spread());
      // Removing solar control can reveal a larger export in a different quarter.
      var trace = Objects.requireNonNull(without.days().get(index).sites().get(reason.site()));
      assertEquals(plan.worstDraw(), trace.get(reason.step()), "Inverter leaves import unchanged");
    }
  }

  private static void verifyBattery(
      Day day, Reason reason, CampaignPhysics.Preview preview, int mask) {
    int t = day.worstStep();
    boolean export = "battery-full".equals(reason.key());
    double watts = BATTERY.kw() * (export ? 1000.0 : -1000.0);
    var run = preview.day();
    var flow = preview.dispatch();
    double loading =
        switch (reason.site()) {
          case "A" ->
              GridReason.atTransformer(
                  run.a().get(t),
                  run.solarA().at(t),
                  watts,
                  preview.ratingA(),
                  (mask & CampaignPhysics.INV_A) != 0);
          case "B" ->
              GridReason.atTransformer(
                  run.b().get(t),
                  run.solarB().at(t),
                  watts,
                  preview.ratingB(),
                  (mask & CampaignPhysics.INV_B) != 0);
          default ->
              run.sub()
                  .get(t)
                  .relative(
                      flow.left().delta().at(t) + flow.right().delta().at(t) + watts,
                      WorldDistrict.SUBSTATION_KVA,
                      1);
        };
    if (LIMIT.equals(reason.key())) {
      assertTrue(loading > 1, "Full power insufficient");
      assertEquals(t, reason.step(), "Limited at peak");
      return;
    }
    assertTrue(loading <= 1, "Full power sufficient");
    int bound = export ? 100 : 0;
    var charge = Objects.requireNonNull(day.charge().get(reason.site()));
    assertAll(
        () -> assertTrue(reason.step() >= 0 && reason.step() <= t, "Within the observed interval"),
        () ->
            assertTrue(
                reason.step() == 0 || charge.get(reason.step() - 1) != bound,
                "First observed quarter at the bound"));
    for (int i = reason.step(); i <= t; i++) {
      assertEquals(bound, charge.get(i), "Continuous charge bound");
    }
  }

  @Test
  void explainsAnInitialChargeBoundAndAccountsForSmartInverters() {
    var export = new Load(-440000, 0);
    assertAll(
        () ->
            assertEquals(
                new Reason("battery-empty", "A", 0),
                GridReason.since(Site.A, 1, false, List.of(0, 0)),
                "Empty from start"),
        () ->
            assertEquals(
                new Reason("battery-full", "B", 0),
                GridReason.since(Site.B, 0, true, List.of(100)),
                "Full at first reading"),
        () ->
            assertTrue(
                GridReason.atTransformer(export, 450000, 115000, 400, false) > 1, "Battery alone"),
        () ->
            assertEquals(
                1,
                GridReason.atTransformer(export, 450000, 115000, 400, true),
                1e-12,
                "The inverter can trim the remaining export"));
  }

  @Test
  void recordsStartOfQuarterAndReservesExactBounds() {
    var battery = new CommunityBattery(10, 10);
    var trace = new ArrayList<Integer>();
    var plan = new CommunityBattery.Plan(0, 0, 5000, new PowerSeries(0, 0, 0));
    var run =
        battery.follow(
            plan,
            List.of(
                new CommunityBattery.Load(8000, 0),
                new CommunityBattery.Load(-8000, 0),
                new CommunityBattery.Load(0, 0)),
            trace);
    assertAll(
        () -> assertEquals(50, trace.getFirst(), "Initial charge"),
        () -> assertTrue(run.watts().at(0) < 0 && trace.get(1) < trace.getFirst(), "Discharge"),
        () -> assertTrue(run.watts().at(1) > 0 && trace.get(2) > trace.get(1), "Charge"),
        () -> assertEquals(0, battery.percent(0), "Empty"),
        () -> assertEquals(1, battery.percent(.001), "Almost empty"),
        () -> assertEquals(99, battery.percent(9999.999), "Almost full"),
        () -> assertEquals(100, battery.percent(10000), "Full"));
  }

  @ParameterizedTest
  @CsvSource({"A, 28, 40", "B, 65, 41"})
  void insulationRulesOutInvertersOnly(String site, int number, int step) {
    String kit = "half-sync-I" + site;
    var bare = WorldCampaign.finaleDay(kit, number, 1);
    var insulated = WorldCampaign.finaleDay(kit + "-W" + site, number, 1);
    assertAll(
        () -> assertEquals(new Reason(INVERTERS, site, step), bare.reason(), "Inverters alone"),
        () -> assertEquals(site, insulated.day().worstSite(), "Same losing estate"),
        () -> assertTrue(insulated.day().worstRelativeLoading() > 1, "Still overloaded"),
        () -> assertNull(insulated.reason(), "Insulation installed"));
  }

  @ParameterizedTest
  @CsvSource({"half-sync-BS-TA-TB-TS, 17, SUBSTATION, 31", "half-sync-BA, 613, A, 41"})
  void fullPowerWouldHoldAtInstalledRating(String kit, int number, String site, int since) {
    var replay = WorldCampaign.finaleDay(kit, number, 1);
    assertEquals(new Reason("battery-empty", site, since), replay.reason(), "Installed rating");
  }

  @Test
  void coordinationIsNotEarlyAtNightStart() {
    var replay = WorldCampaign.finaleDay("full-sync-CA-CB", 22, 1);
    var day = replay.day();
    assertAll(
        () -> assertEquals("A", day.worstSite(), "Coordinated estate"),
        () -> assertEquals(WorldTime.NIGHT_STEP, day.worstStep(), "22:00"),
        () ->
            assertTrue(
                Objects.requireNonNull(day.sites().get("A")).get(day.worstStep()) > 1,
                "Import overload"),
        () -> assertNull(replay.reason(), "Night has started"));
  }

  @Test
  void finaleSkipsSafeDaysAndDepletionDuringPeak() {
    var finale = new Finale(31, false, false);
    var safe = finale.replay(1, 1);
    var loss = finale.replay(498, 1);
    int t = loss.day().worstStep();
    var charge = Objects.requireNonNull(loss.day().charge().get("SUBSTATION"));
    assertAll(
        () -> assertTrue(safe.safe(), "Safe day"),
        () -> assertNull(safe.reason(), "Safe grid"),
        () -> assertFalse(loss.safe(), "Overload"),
        () -> assertEquals("SUBSTATION", loss.day().worstSite(), "Peak site"),
        () -> assertEquals(1, charge.get(t), "Still discharging"),
        () -> assertEquals(0, charge.get(t + 1), "Empty next quarter"),
        () -> assertNull(loss.reason(), "Not empty at peak start"));
  }
}
