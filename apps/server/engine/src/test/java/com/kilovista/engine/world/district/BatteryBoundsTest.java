// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.kilovista.engine.world.WorldPower;
import com.kilovista.engine.world.WorldTime;
import com.kilovista.engine.world.district.CommunityBattery.Load;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.Test;

class BatteryBoundsTest {
  @Test
  void roundingCannotDischargeAnIdleBatteryBeforeTheFirstRequest() {
    var battery = new CommunityBattery(115, 500);
    var loads = new Load[WorldTime.STEPS];
    Arrays.fill(loads, new Load(0, 0));
    Arrays.fill(loads, 1, 36, new Load(185283, 0));
    Arrays.fill(loads, 48, 90, new Load(-185283, 0));
    var plan = battery.plan(List.of(loads));
    var trace = new ArrayList<Integer>();
    var run = battery.follow(plan, List.of(loads), trace);
    assertAll(
        () -> assertEquals(500000, plan.startWh(), "Capacity is a hard bound"),
        () -> assertEquals(0, plan.scheduled().at(0), "No first-quarter request"),
        () -> assertEquals(0, run.watts().at(0), "No phantom AC energy"),
        () -> assertEquals(100, battery.percent(Math.nextUp(500000.0)), "Full bound"),
        () -> assertEquals(0, battery.percent(-Double.MIN_VALUE), "Empty bound"),
        () ->
            assertEquals(
                100, trace.getFirst(), "The overflowing initial request must display full"));
  }

  @Test
  void trimRespectsTheApparentPowerLimitAtHighReactiveLoad() {
    double limit = 280000;
    double ratio = WorldPower.transformerVa(0, 1);
    for (double reactive : new double[] {0, limit * .999, Math.nextDown(limit)}) {
      var load = new Load(-200000, reactive / ratio);
      double cut = CampaignPhysics.trim(load, 17000, 500000, .4, limit);
      double after = WorldPower.transformerVa(load.watts() + (17000 + cut), load.base());
      assertTrue(after <= limit && cut <= 183000, "Feasible correction at " + reactive);
    }
  }
}
