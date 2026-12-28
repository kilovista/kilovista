// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.cases;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.kilovista.engine.RandomCases;
import com.kilovista.engine.RandomCases.IntRange;
import com.kilovista.engine.world.WorldPower;
import com.kilovista.engine.world.WorldTime;
import com.kilovista.engine.world.cases.QuarterCase.Conditions;
import com.kilovista.engine.world.cases.QuarterCase.Night;
import com.kilovista.engine.world.cases.QuarterCase.Result;
import com.kilovista.engine.world.cases.QuarterCase.Step;
import java.util.List;
import java.util.Locale;
import java.util.function.Predicate;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

class QuarterCaseTest {
  private static final long SEED = 20261222L;

  private static final List<Result> RUNS = QuarterCase.choices();

  private static final double EPS = 1e-8;

  private static Result choice(int h, int kw) {
    return RUNS.stream().filter(r -> r.hour() == h && r.orderKw() == kw).findFirst().orElseThrow();
  }

  @RandomCases(tries = 60, seed = SEED)
  void energyAndPriority(@IntRange(min = 0, max = 59) int index) {
    var r = RUNS.get(index);
    double cost = 0;
    for (var night : List.of(r.ordinary(), r.busy())) {
      assertEquals(96, night.steps().size(), "Noon to noon");
      double grid = 0;
      int repeats = night.equals(r.busy()) ? 1 : 29;
      double bakery = 0;
      for (var s : night.steps()) {
        grid += s.gridKw() / 4;
        bakery += s.bakeryKw() / 4;
        cost += s.gridKw() / 4 * WorldTime.ratePerKwh(s.index()) * repeats;
        assertTrue(
            s.gridKw() <= Math.max(r.orderKw(), s.bakeryKw()), "Only bakery may exceed order");
        assertTrue(s.chargingKw() >= 0 && s.chargingKw() <= 33, "Chargers");
        if (s.index() < Math.floorMod(r.hour() - 12, 24) * 4 || s.index() >= 68) {
          assertEquals(0, s.chargingKw(), EPS, "Outside charging window");
        }
      }
      assertEquals(
          night.needKwh(),
          (grid - bakery) * WorldPower.CHARGER_EFFICIENCY + night.unmetKwh(),
          EPS,
          "Battery balance");
      assertEquals(
          Math.max(0, -night.marginKwh()),
          night.unmetKwh(),
          EPS,
          "All available time used if short");
    }
    assertEquals(cost, r.energy(), EPS, "Month energy");
    assertEquals(
        r.vans(), r.busy().unmetKwh() < EPS && r.ordinary().unmetKwh() < EPS, "Every departure");
  }

  @RandomCases(tries = 60, seed = SEED)
  void monthlyPeakAndEvaluator(@IntRange(min = 0, max = 59) int index) {
    var r = RUNS.get(index);
    double peak =
        IntStream.range(0, 30)
            .mapToObj(d -> d == 29 ? r.busy() : r.ordinary())
            .flatMap(n -> n.steps().stream())
            .mapToDouble(Step::gridKw)
            .max()
            .orElseThrow();
    assertEquals(peak, r.busy().peak().gridKw(), EPS, "Month peak");
    assertTrue(peak > r.ordinary().peak().gridKw(), "The big order sets the bill");
    assertEquals(25 * peak, r.demand(), EPS, "Evaluator charges peak once");
    assertEquals(
        r.demand() + 70 * r.orderKw() + 20 * Math.max(0, peak - r.orderKw()),
        r.power(),
        EPS,
        "Reservation and excess");
  }

  @RandomCases(tries = 48, seed = SEED)
  void largerOrders(@IntRange(min = 0, max = 11) int h, @IntRange(min = 0, max = 3) int p) {
    int hour = QuarterCase.HOURS.get(h);
    var a = choice(hour, QuarterCase.ORDERS.get(p));
    var b = choice(hour, QuarterCase.ORDERS.get(p + 1));
    assertTrue(a.busy().unmetKwh() + EPS >= b.busy().unmetKwh(), "Equal thirds on busy night");
    assertTrue(
        a.ordinary().unmetKwh() + EPS >= b.ordinary().unmetKwh(), "Equal thirds on normal nights");
    visible(a.busy(), b.busy());
  }

  @RandomCases(tries = 55, seed = SEED)
  void adjacentHours(@IntRange(min = 0, max = 10) int h, @IntRange(min = 0, max = 4) int p) {
    int kw = QuarterCase.ORDERS.get(p);
    visible(
        choice(QuarterCase.HOURS.get(h), kw).busy(),
        choice(QuarterCase.HOURS.get(h + 1), kw).busy());
  }

  private static void visible(Night a, Night b) {
    assertTrue(
        IntStream.range(0, 96)
            .anyMatch(
                i -> Math.abs(a.steps().get(i).chargingKw() - b.steps().get(i).chargingKw()) > 2),
        "Visible charging change");
  }

  @Test
  void independentLosses() {
    List<Predicate<Result>> stars = List.of(Result::bread, Result::vans, Result::bill);
    for (var star : stars) {
      var lost = RUNS.stream().filter(star.negate()).toList();
      assertAll(
          () -> assertTrue(lost.size() >= 15 && lost.size() <= 48, "25–80 percent"),
          () ->
              assertTrue(
                  lost.stream().anyMatch(r -> r.stars() == 2), "Sole loss rules out implication"));
    }
  }

  @Test
  void connectedWinnersAndReferenceMargins() {
    var winner = choice(19, 40);
    assertAll(
        () -> assertEquals(60, RUNS.size(), "Grid"),
        () ->
            assertEquals(
                List.of(choice(18, 40), winner, choice(20, 50)),
                RUNS.stream().filter(r -> r.stars() == 3).toList(),
                "Connected diagonal"),
        () ->
            assertEquals(
                3,
                RUNS.stream()
                    .filter(r -> r.stars() == 3)
                    .map(QuarterTable::reason)
                    .distinct()
                    .count(),
                "Distinct wins"),
        () -> assertTrue(winner.busy().peak().gridKw() <= .96 * winner.orderKw(), "Power margin"),
        () ->
            assertTrue(winner.busy().marginKwh() >= .04 * winner.busy().needKwh(), "Route margin"),
        () -> assertTrue(winner.total() <= .96 * 11000, "Money margin"));
  }

  @Test
  void fullSliders() {
    assertAll(
        () ->
            assertEquals(
                IntStream.rangeClosed(15, 26).map(h -> h % 24).boxed().toList(),
                QuarterCase.HOURS,
                "Hourly starts"),
        () -> assertEquals(List.of(20, 30, 40, 50, 60), QuarterCase.ORDERS, "Even orders"),
        () -> assertFalse(choice(19, 50).bill(), "Wrong power"),
        () -> assertFalse(choice(20, 40).vans(), "Wrong hour"));
  }

  @RandomCases(tries = 60, seed = SEED)
  void everyMargin(@IntRange(min = 0, max = 59) int index) {
    var r = RUNS.get(index);
    double power = 1 - r.busy().peak().gridKw() / r.orderKw();
    double route = r.busy().marginKwh() / r.busy().needKwh();
    double money = 1 - r.total() / 11000;
    for (double margin : List.of(power, route, money)) {
      if (r.bread() && r.vans() && r.bill()) {
        assertTrue(margin >= .01, "Win margin at " + index);
      } else {
        assertTrue(margin > 0 || margin <= -.01, "Failed limit at " + index);
      }
    }
  }

  @RandomCases(tries = 5, seed = SEED)
  void waitingForCheapHours(@IntRange(min = 0, max = 4) int p) {
    var r = choice(22, QuarterCase.ORDERS.get(p));
    assertFalse(r.vans(), "No order saves the late start");
    assertEquals(60, r.busy().peak().index(), "Ovens meet vans at three");
    assertTrue(QuarterTable.reason(r).contains("same quarter hour"), "Explain the collision");
  }

  @Test
  void obviousStrategiesLose() {
    var late = choice(22, 60);
    assertAll(
        () ->
            assertTrue(
                RUNS.stream()
                    .filter(
                        r ->
                            List.of(15, 2).contains(r.hour())
                                || List.of(20, 60).contains(r.orderKw()))
                    .noneMatch(r -> r.stars() == 3),
                "All extremes"),
        () -> assertFalse(late.vans(), "Even the largest order loses vans"),
        () -> assertEquals(2, late.stars(), "Only vans lost"),
        () -> assertEquals(60, late.busy().peak().index(), "Ovens set the peak at three"),
        () -> assertTrue(7 * 33 * .9 > late.busy().needKwh(), "Enough time without heat-up"));
  }

  @Test
  void conciseReasons() {
    for (var r : RUNS) {
      String why = QuarterTable.reason(r).toLowerCase(Locale.ROOT);
      assertAll(
          () ->
              assertTrue(
                  why.matches("[^.!?]+[.]") && why.split(" ").length <= 14, "One short sentence"),
          () -> assertEquals(!r.bread(), why.contains("ovens exceed"), "Bread"),
          () -> assertEquals(!r.vans(), why.contains("short") || why.contains("runs out"), "Vans"),
          () ->
              assertEquals(!r.bill(), why.contains("budget") || why.contains("too much"), "Bill"));
    }
  }

  @Test
  void deterministicBakeryTable() {
    var table = QuarterTable.markdown();
    assertAll(
        () -> assertEquals(RUNS, QuarterCase.choices(), "Repeat month"),
        () -> assertEquals(table, QuarterTable.markdown(), "Repeat table"),
        () ->
            assertEquals(
                60,
                table.lines().filter(line -> line.endsWith(". |")).count(),
                "One row per choice"),
        () ->
            assertTrue(
                List.of("10882.01", "10320.89", "10692.96").stream()
                    .allMatch(bill -> table.contains("| " + bill + " |")),
                "Winning bakery bills"));
  }

  @Test
  void referenceSurvivesSeparateChanges() {
    assertAll(
        () -> checkStresses(.95, List.of(3, 9, 8, 6, 7, 4, 9)),
        () -> checkStresses(1.05, List.of(3, 2, 2, 2, 2, 3, 1)));
  }

  private static void checkStresses(double f, List<Integer> counts) {
    var changes =
        List.of(
            new Conditions(f, 1, 1, 1),
            new Conditions(1, f, 1, 1),
            new Conditions(1, 1, f, 1),
            new Conditions(1, 1, 1, f),
            new Conditions(1, 1, f, 1, 1),
            new Conditions(1, 1, 1, f, 1),
            new Conditions(1, 1, f, f));
    for (int i = 0; i < changes.size(); i++) {
      stress(changes.get(i), counts.get(i));
    }
  }

  private static void stress(Conditions c, int expected) {
    var wins = QuarterCase.choices(c).stream().filter(r -> r.stars() == 3).toList();
    assertAll(
        () -> assertEquals(expected, wins.size(), "Winner count " + c),
        () ->
            assertTrue(
                wins.stream().anyMatch(r -> r.hour() == 19 && r.orderKw() == 40),
                "Reference " + c));
  }
}
