// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.cases;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.kilovista.engine.RandomCases;
import com.kilovista.engine.RandomCases.IntRange;
import com.kilovista.engine.world.WorldTime;
import com.kilovista.engine.world.cases.FrostCase.Conditions;
import com.kilovista.engine.world.cases.FrostCase.Limit;
import com.kilovista.engine.world.cases.FrostCase.Result;
import java.util.List;
import java.util.Locale;
import java.util.function.Predicate;
import org.junit.jupiter.api.Test;

class FrostCaseTest {
  private static final List<Result> RUNS = FrostCase.choices();

  private static final double EPS = 1e-8;

  @Test
  void deterministicDayAndTable() {
    String table = FrostTable.markdown();
    assertAll(
        () -> assertEquals(RUNS, FrostCase.choices(), "Repeatable day"),
        () -> assertEquals(table, FrostTable.markdown(), "Repeatable report"),
        () ->
            assertEquals(
                20,
                table
                    .lines()
                    .filter(line -> line.startsWith("| +") && line.endsWith(". |"))
                    .count(),
                "One row per choice"));
  }

  @Test
  void completeGrid() {
    for (int degrees = 0; degrees <= 3; degrees++) {
      for (var limit : Limit.values()) {
        assertEquals(96, choice(degrees, limit).steps().size(), "Complete day");
      }
    }
  }

  private static Result choice(int degrees, Limit limit) {
    return RUNS.stream()
        .filter(r -> r.degrees() == degrees && r.limit() == limit)
        .findFirst()
        .orElseThrow();
  }

  @RandomCases(tries = 20, seed = 20261222L)
  void heatAndElectricityBalanceWithWallsRestored(
      @IntRange(min = 0, max = 3) int degrees, Limit limit) {
    var run = choice(degrees, limit);
    double wall = 20;
    double bill = 0;
    double kwh = 0;
    double peak = 0;
    for (var step : run.steps()) {
      var segment = step.heating().thermal();
      var pump = step.heating().operation();
      var mass = segment.massTrajectory();
      assertEquals(wall, mass.initialC(), EPS, "Continuous wall");
      wall = mass.terminalC();
      double stored = 12_000_000 * (wall - mass.initialC());
      assertEquals(
          pump.deliveredW() * 900,
          segment.energy().envelopeLossJ() + stored,
          1e-6,
          "Heat in joules");
      assertEquals(pump.deliveredW(), pump.electricW() + pump.ambientW(), EPS, "Pump balance");
      double energy = (step.householdW() + pump.electricW()) / 4000;
      kwh += energy;
      bill += energy * WorldTime.ratePerKwh(step.index());
      if (step.index() >= 20 && step.index() < 32) {
        assertTrue(pump.electricW() <= limit.capW() + EPS, "Street throttle");
        peak = Math.max(peak, step.householdW() + pump.electricW());
      }
    }
    assertEquals(20, wall, EPS, "No heat debt");
    assertEquals(kwh, run.kwh(), EPS, "Meter");
    assertEquals(bill, run.bill(), EPS, "All quarters priced");
    assertEquals(peak, run.peak().connectionW(), EPS, "Evening load");
    assertEquals(peak < 2025, run.connected(), "Street star");
  }

  @RandomCases(tries = 200, seed = 20261222L)
  void insulationCannotLowerMinimum(
      @IntRange(min = 0, max = 3) int degrees,
      Limit limit,
      @IntRange(min = 95, max = 104) int percent) {
    var before = FrostCase.simulate(degrees, limit, new Conditions(percent / 100.0, 1, 1));
    var after = FrostCase.simulate(degrees, limit, new Conditions((percent + 1) / 100.0, 1, 1));
    assertTrue(
        after.low().celsius() + EPS >= before.low().celsius(), "Insulation preserves warmth");
  }

  @RandomCases(tries = 15, seed = 20261222L)
  void strongerBoostCannotLowerEveningMinimum(
      @IntRange(min = 0, max = 2) int degrees, Limit limit) {
    assertTrue(
        eveningLow(choice(degrees + 1, limit)) + EPS >= eveningLow(choice(degrees, limit)),
        "Stored heat");
  }

  private static double eveningLow(Result run) {
    return run.steps().subList(20, 32).stream()
        .mapToDouble(s -> s.extreme(true).celsius())
        .min()
        .orElseThrow();
  }

  @Test
  void threeExtremesEachLoseADifferentStar() {
    var normal = choice(0, Limit.FULL);
    var cold = choice(0, Limit.OFF);
    var hot = choice(3, Limit.OFF);
    assertAll(
        () -> assertEquals(2, normal.stars(), "Street alone"),
        () -> assertFalse(normal.connected(), "Overload"),
        () -> assertEquals(2, cold.stars(), "Warmth alone"),
        () -> assertFalse(cold.warm(), "Too cold"),
        () -> assertEquals(2, hot.stars(), "Upper limit alone"),
        () -> assertFalse(hot.fresh(), "Too hot"));
  }

  @Test
  void everyStarCanFailIndependentlyAndOften() {
    List<Predicate<Result>> stars = List.of(Result::warm, Result::fresh, Result::connected);
    for (var star : stars) {
      long failures = RUNS.stream().filter(star.negate()).count();
      assertAll(
          () -> assertTrue(failures * 4 >= RUNS.size(), "At least a quarter"),
          () -> assertTrue(failures * 5 <= RUNS.size() * 4, "At most four fifths"),
          () ->
              assertTrue(
                  RUNS.stream().filter(star.negate()).anyMatch(r -> r.stars() == 2),
                  "Each star fails with both others earned"));
    }
  }

  @Test
  void singleWinnerRequiresBothControlsAndCostsMoreThanCheapest() {
    var wins = RUNS.stream().filter(r -> r.stars() == 3).toList();
    double cheapest = RUNS.stream().mapToDouble(Result::bill).min().orElseThrow();
    assertAll(
        () -> assertEquals(20, RUNS.size(), "Complete grid"),
        () -> assertEquals(List.of(choice(2, Limit.DEEP)), wins, "Unique winner"),
        () -> assertTrue(wins.size() * 5 <= RUNS.size(), "Scarce"),
        () -> assertTrue(choice(2, Limit.HALF).stars() < 3, "Too much power"),
        () -> assertTrue(choice(2, Limit.OFF).stars() < 3, "Too little power"),
        () -> assertTrue(choice(1, Limit.DEEP).stars() < 3, "Too little stored heat"),
        () -> assertTrue(choice(3, Limit.DEEP).stars() < 3, "Too hot"),
        () ->
            assertTrue(
                RUNS.stream().filter(r -> r.bill() <= cheapest + EPS).allMatch(r -> r.stars() < 3),
                "All cheapest ties lose"));
  }

  @Test
  void oneShortSentenceExplainsEveryOutcome() {
    for (var r : RUNS) {
      String reason = FrostTable.reason(r).toLowerCase(Locale.ROOT);
      assertAll(
          () -> assertTrue(reason.split(" ").length <= 14, "Word budget"),
          () ->
              assertTrue(
                  reason.replaceAll("[0-9]+[.][0-9]+", "number").matches("[^.!?]+[.]"),
                  "Single sentence"),
          () -> assertEquals(r.low().celsius() < 19, reason.contains("fell"), "Cold"),
          () -> assertEquals(r.high().celsius() > 22.5, reason.contains("air reached"), "Hot"),
          () -> assertEquals(!r.connected(), reason.contains("demand reached"), "Street"),
          () -> assertEquals(r.low().celsius() >= 19, r.warm(), "Warm star"),
          () -> assertEquals(r.high().celsius() <= 22.5, r.fresh(), "Not stuffy star"),
          () -> assertEquals(r.stars() == 3, reason.contains("stored heat"), "Winner"));
    }
  }

  @Test
  void noonWinnerSurvivesSeparateFivePercentChanges() {
    for (double f : new double[] {0.95, 1.05}) {
      for (var c :
          List.of(new Conditions(f, 1, 1), new Conditions(1, f, 1), new Conditions(1, 1, f))) {
        assertEquals(3, FrostCase.simulate(2, Limit.DEEP, c).stars(), c.toString());
      }
    }
  }
}
