// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.kilovista.engine.WorldCampaign;
import com.kilovista.engine.world.Season;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.Executors;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

class CampaignPlannerTest {
  @Test
  void halfNightExamples() {
    var planner = new CampaignPlanner();
    var summer = planner.plan(Season.SUMMER, List.of("CA", "BA", "TB", "IA"), false, false);
    assertAll(
        () ->
            checkPeak(
                planner.plan(Season.AUTUMN, 0, false, false), "sunny-long-trips", "A", 28, 1.029),
        () ->
            checkPeak(
                planner.plan(Season.AUTUMN, CampaignPhysics.BAT_A, false, false),
                "sunny-long-trips",
                "B",
                40,
                .998),
        () ->
            checkPeak(
                planner.plan(Season.WINTER, 0, false, false),
                "cold-or-cloudy",
                "SUBSTATION",
                27,
                1.356),
        () -> checkPeak(summer, "sunny-long-trips", "A", 11, -1),
        () -> assertEquals(WorldCampaign.Risk.SAFE, summer.hardDay().risk(), "Inverter holds"));
  }

  private static void checkPeak(
      WorldCampaign.Plan plan, String weather, String site, int step, double peak) {
    var hard = plan.hardDay();
    assertEquals(weather, hard.weather(), "Weather");
    assertEquals(site, hard.site(), "Site");
    assertEquals(step, hard.step(), "Quarter");
    assertEquals(peak, Objects.requireNonNull(hard.sites().get(site)).peak(), .0005, "Peak");
  }

  @Test
  void riskChecksBothDirectionsIndependently() {
    double held = -1 - 2 * Math.ulp(1.0);
    var values = new double[96];
    values[40] = 1;
    var late = HardForecast.site(Arrays.stream(values).boxed().toList());
    assertAll(
        () -> assertEquals(WorldCampaign.Risk.SAFE, risk(held, .95), "Held export"),
        () -> assertEquals(WorldCampaign.Risk.EDGE, risk(held, .96), "Hidden import"),
        () -> assertEquals(WorldCampaign.Risk.OVER, risk(-1.001, .96), "Export overload"),
        () -> assertEquals(1.05, late.readings().get(40), "Allowance in trace"),
        () -> assertEquals(WorldCampaign.Risk.OVER, late.risk(), "Inclusive import limit"));
  }

  private static WorldCampaign.Risk risk(double export, double demand) {
    var values = new double[96];
    values[0] = export;
    values[1] = demand;
    return HardForecast.site(Arrays.stream(values).boxed().toList()).risk();
  }

  // The digest uses the record representation of these fields.
  private record Day(
      Map<String, List<Double>> sites,
      long carsReady,
      int carsTotal,
      String worstSite,
      int worstStep,
      double worstRelativeLoading,
      WorldCampaign.Bill bill,
      double curtailedKwh) {
    Day(WorldCampaign.Day day) {
      this(
          day.sites(),
          day.carsReady(),
          day.carsTotal(),
          day.worstSite(),
          day.worstStep(),
          day.worstRelativeLoading(),
          day.bill(),
          day.curtailedKwh());
    }
  }

  @Test
  void plansPreserveScoredDays() throws Exception {
    var planner = new CampaignPlanner();
    // Digest of every plan, in season, mask and mode order.
    int[] total = new int[3];
    int[] held = new int[3];
    var digest = MessageDigest.getInstance("SHA-256");
    for (var season : Season.values()) {
      for (int mask = 0; mask <= CampaignPhysics.ALL; mask++) {
        for (int mode = 0; mode < 4; mode++) {
          var plan = planner.plan(season, mask, mode >= 2, mode % 2 == 1);
          countRisk(total, held, plan);
          var baseline =
              plan.days().stream().map(Day::new).toList()
                  + "|"
                  + plan.worstDraw()
                  + "|"
                  + plan.bill()
                  + "|"
                  + plan.forecast()
                  + "|"
                  + plan.gridStar()
                  + "|"
                  + plan.carsStar();
          digest.update(baseline.getBytes(StandardCharsets.UTF_8));
        }
      }
    }
    assertAll(
        () -> Assertions.assertArrayEquals(new int[] {3832, 724, 3636}, total, "Risk"),
        () -> Assertions.assertArrayEquals(new int[] {3832, 224, 0}, held, "Held"),
        () ->
            assertEquals(
                "6fe0503debe4246e9a027a7d84ad131715b4a21d7fcbe68d196503b4f2b190c9",
                HexFormat.of().formatHex(digest.digest()),
                "Before hard days"));
  }

  private static void countRisk(int[] total, int[] held, WorldCampaign.Plan plan) {
    var hard = plan.hardDay();
    int risk =
        switch (hard.risk()) {
          case SAFE -> 0;
          case EDGE -> 1;
          case OVER -> 2;
        };
    total[risk]++;
    if (plan.gridStar()) {
      held[risk]++;
    }
    for (var trace : hard.sites().values()) {
      double reading = trace.readings().get(trace.step());
      assertEquals(trace.risk(), HardForecast.risk(reading), "Selected quarter carries site risk");
      assertEquals(trace.peak(), reading, "Signed risk peak");
    }
    var site = Objects.requireNonNull(hard.sites().get(hard.site()));
    assertEquals(site.peak(), site.readings().get(hard.step()), "Signed hard peak");
    assertEquals(hard.step() == 40 && site.peak() > 0, hard.late(), "22:00 import");
  }

  @Test
  void concurrentPlansMatchDirectPhysics() throws Exception {
    var planner = new WorldCampaign();
    var physics = new CampaignPhysics(CampaignRules.SEED);
    try (var pool = Executors.newFixedThreadPool(8)) {
      for (var season : Season.values()) {
        var requests =
            IntStream.range(0, 8)
                .mapToObj(
                    i ->
                        pool.submit(
                            () -> planner.plan(season.name(), CampaignRules.ITEMS, true, true)))
                .toList();
        var first = Objects.requireNonNull(requests.getFirst().get());
        var results = new ArrayList<WorldCampaign.Plan>();
        for (var request : requests) {
          results.add(request.get());
        }
        var result =
            physics.evaluate(season, CampaignPhysics.ALL, true, true, CampaignRules.BATTERY);
        assertAll(
            () -> assertEquals(Collections.nCopies(8, first), results, "Shared settings"),
            () -> assertEquals(result.forecast(), first.forecast(), "Forecast"),
            () -> assertEquals(result.worst(), first.worstDraw(), "Draws"),
            () -> assertEquals(result.ready(), first.carsStar(), "Cars"),
            () -> assertEquals(result.bill(), first.bill(), "Total"));
      }
    }
  }

  @Test
  void plansMatchDirectSimulation() {
    var planner = new CampaignPlanner();
    var physics = new CampaignPhysics(CampaignRules.SEED);
    int winner = CampaignPhysics.BAT_A | CampaignPhysics.LARGE_B;
    for (var season : Season.values()) {
      if (season == Season.WINTER) {
        winner |= CampaignPhysics.COORD_A;
      }
      if (season == Season.SPRING) {
        winner |= CampaignPhysics.INV_A;
      }
      for (int mask : new int[] {0, CampaignPhysics.BOTH, winner}) {
        boolean spread = season == Season.WINTER && mask == winner;
        boolean full = spread || mask != winner;
        var plan = planner.plan(season, mask, full, spread);
        var outcome = physics.evaluate(season, mask, full, spread, CampaignRules.BATTERY);
        assertAll(
            () -> verifyDays(plan),
            () -> assertEquals(outcome.forecast(), plan.forecast(), "Forecast"),
            () -> assertEquals(outcome.worst(), plan.worstDraw(), "Worst draw"),
            () -> assertEquals(outcome.worst() <= 1, plan.gridStar(), "Grid"),
            () -> assertEquals(outcome.ready(), plan.carsStar(), "Cars"),
            () -> assertEquals(outcome.bill(), plan.bill(), "Season bill"));
      }
    }
  }

  private static void verifyDays(WorldCampaign.Plan plan) {
    for (var day : plan.days()) {
      var trace = Objects.requireNonNull(day.sites().get(day.worstSite()));
      double reading = trace.get(day.worstStep());
      assertEquals(4, day.sites().size(), "All sites");
      assertEquals(day.worstRelativeLoading(), Math.abs(reading), "Signed peak");
      assertTrue(day.carsReady() <= day.carsTotal(), "Cars");
    }
    var draws = plan.days().subList(1, plan.days().size());
    double total =
        draws.stream().mapToDouble(day -> day.bill().total() - day.bill().network()).sum();
    assertEquals(plan.bill(), total + draws.getFirst().bill().network(), 1e-8, "Network once");
  }
}
