// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.kilovista.engine.world.Campaign;
import com.kilovista.engine.world.Season;
import com.kilovista.engine.world.WorldRun;
import com.kilovista.engine.world.WorldScenario;
import com.kilovista.engine.world.WorldScenario.Timers;
import com.kilovista.engine.world.WorldTime;
import java.util.List;
import org.junit.jupiter.api.Test;

class DistrictSettlementTest {
  private static final WorldScenario SCENARIO =
      new WorldScenario(2026, 80, 1, Timers.COORDINATED, 0);

  @Test
  void bothForecastAndReplayStartAtTheSeasonalNoon() {
    for (var season : Season.YEAR) {
      var predicted = forecast(season, SCENARIO);
      var actual = WorldDistrictRun.simulate(SCENARIO, season, season.forecast());
      for (var district : List.of(predicted, actual)) {
        for (var run : List.of(district.estateA(), district.estateB())) {
          for (int step = 0; step < WorldTime.STEPS; step++) {
            var expected = season.start().plusSeconds((long) step * 60 * WorldTime.STEP_MINUTES);
            assertEquals(expected, run.steps().get(step).start(), "Seasonal timestamp");
          }
        }
      }
    }
  }

  @Test
  void coordinatedBillsReflectSolarGenerationBeforeTheEndOfTheNightRate() {
    for (var season : List.of(Season.SPRING, Season.SUMMER)) {
      var run = forecast(season, SCENARIO);
      assertAll(() -> checkBills(run.estateA()), () -> checkBills(run.estateB()));
    }
  }

  @Test
  void morningBatteriesFollowTheUpdatedNetLoad() {
    var scenario = new WorldScenario(2026, 80, 1, Timers.COORDINATED, 1);
    var run = forecast(Season.SUMMER, scenario);
    assertAll(() -> checkBills(run.estateB()), () -> checkSurplus(run.estateB()));
  }

  private static void checkSurplus(WorldRun run) {
    for (int step = WorldTime.NIGHT_STEP; step < WorldTime.STEPS; step++) {
      for (var house : run.steps().get(step).houses()) {
        var meter = house.power();
        double surplus =
            Math.max(0, meter.pvW() - meter.baseW() - meter.heatPumpW() - meter.chargingW());
        var battery = meter.battery().orElseThrow();
        assertTrue(
            battery.powerW() <= surplus + 1e-9, "A battery charges only from actual surplus");
      }
    }
  }

  private static WorldDistrictRun forecast(Season season, WorldScenario scenario) {
    var campaign = Campaign.RIVERSIDE;
    return WorldDistrictRun.regional(
            scenario, season, campaign, campaign, scenario.timers(), scenario.timers())
        .forecast();
  }

  private static void checkBills(WorldRun run) {
    double total = 0;
    for (int id = 0; id < run.houseCost().size(); id++) {
      double expected = 0;
      for (int step = 0; step < WorldTime.STEPS; step++) {
        var meter = run.steps().get(step).houses().get(id).power();
        expected += WorldRun.meterCost(meter.netW(), WorldTime.ratePerKwh(step));
      }
      assertEquals(expected, run.houseCost().get(id), 1e-10, "Settled meter " + id);
      total += expected;
    }
    assertEquals(total, run.estateCost(), 1e-9, "Sum of the settled meters");
  }
}
