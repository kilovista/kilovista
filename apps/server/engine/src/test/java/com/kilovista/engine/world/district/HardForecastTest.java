// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.kilovista.engine.WorldCampaign.Risk;
import com.kilovista.engine.world.Season;
import com.kilovista.engine.world.WorldTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Objects;
import org.junit.jupiter.api.Test;

class HardForecastTest {
  @Test
  void repeatedForecastAppliesTheAllowanceExactlyOnceWithoutChangingInput() {
    var readings = new ArrayList<>(Collections.nCopies(WorldTime.STEPS, 0.0));
    readings.set(WorldTime.NIGHT_STEP, .96);
    var first = HardForecast.site(readings);
    var second = HardForecast.site(readings);
    assertAll(
        () ->
            assertEquals(.96, readings.get(WorldTime.NIGHT_STEP), "Caller still owns the readings"),
        () -> assertEquals(1.01, first.peak(), "The displayed forecast includes the allowance"),
        () -> assertEquals(Risk.EDGE, second.risk(), "One late allowance"),
        () -> assertEquals(first, second, "Repeatable forecast"));
  }

  @Test
  void summerInverterDoesNotHideLateImport() {
    var hard =
        new CampaignPlanner().plan(Season.SUMMER, List.of("TB", "IA"), false, false).hardDay();
    var a = Objects.requireNonNull(hard.sites().get("A"));
    assertAll(
        () -> assertEquals("A", hard.site(), "Main site"),
        () -> assertEquals(Risk.EDGE, a.risk(), "Import risk"),
        () -> assertEquals(-1, a.readings().getFirst(), .0005, "Held export at noon"),
        () -> assertEquals(.989, a.peak(), .0005, "Late import"),
        () -> assertEquals(WorldTime.NIGHT_STEP, hard.step(), "22:00"),
        () -> assertTrue(hard.late(), "Allowance controls"));
  }

  @Test
  void tiesKeepFirstQuarterSiteAndDay() {
    var hard = HardForecast.select(traces(-1, -1), traces(-1, -1));
    assertAll(
        () -> assertEquals("cold-or-cloudy", hard.weather(), "First day"),
        () -> assertEquals("A", hard.site(), "First site"),
        () -> assertEquals(0, hard.step(), "First equal export"),
        () -> assertEquals(-1, night(-1), "No allowance on export"),
        () -> assertEquals(0, night(0), "No allowance at zero"));
  }

  private static double night(double value) {
    var trace = new double[96];
    trace[WorldTime.NIGHT_STEP] = value;
    return HardForecast.site(Arrays.stream(trace).boxed().toList())
        .readings()
        .get(WorldTime.NIGHT_STEP);
  }

  @Test
  void riskOutranksMagnitudeAcrossDaysAndSites() {
    var hard = HardForecast.select(traces(-1, -1), traces(-1, .97));
    assertAll(
        () -> assertEquals("sunny-long-trips", hard.weather(), "Riskier day"),
        () -> assertEquals("B", hard.site(), "Riskier site"),
        () -> assertEquals(Risk.EDGE, hard.risk(), "Smaller import beats safe export"));
  }

  private static List<double[]> traces(double a, double b) {
    var left = new double[96];
    left[0] = a;
    left[1] = a;
    var right = new double[96];
    right[0] = b;
    return List.of(left, right, new double[96], new double[96]);
  }
}
