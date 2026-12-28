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
import com.kilovista.engine.world.cases.BlockCase.Result;
import com.kilovista.engine.world.cases.BlockCase.Rule;
import java.util.List;
import java.util.Locale;
import org.junit.jupiter.api.Test;

class BlockCaseTest {
  private static final double EPS = 1e-7;

  private static final List<Result> RUNS = BlockCase.choices();

  @Test
  void deterministicNightAndTable() {
    String table = BlockTable.markdown();
    assertAll(
        () -> assertEquals(RUNS, BlockCase.choices(), "Repeatable night"),
        () -> assertEquals(table, BlockTable.markdown(), "Repeatable report"),
        () ->
            assertEquals(
                40,
                table.lines().filter(line -> line.startsWith("| ") && line.endsWith(". |")).count(),
                "One sentence per choice"));
  }

  @Test
  void energyAndMeteredBillsBalance() {
    assertAll(RUNS.stream().map(run -> () -> verifyBalance(run)));
  }

  private static void verifyBalance(Result run) {
    double baseWh = 0;
    double meterWh = 0;
    double baseBill = 0;
    assertEquals(56, run.steps().size(), "Fourteen hours");
    for (var step : run.steps()) {
      double base = step.flatsW() + step.heatingW();
      baseWh += base * 0.25;
      meterWh += step.connectionW() * 0.25;
      baseBill += base * 0.25 / 1000 * WorldTime.ratePerKwh(step.index());
      if (run.rule() != Rule.FULL) {
        assertTrue(step.connectionW() <= run.limitW() + EPS, "Shared power limit");
      }
    }
    double batteryWh = 0;
    double bills = 0;
    for (var car : run.cars()) {
      verifyCar(run, car);
      batteryWh += car.deliveredWh();
      bills += car.bill();
    }
    assertEquals(
        baseWh + batteryWh / WorldPower.CHARGER_EFFICIENCY,
        meterWh,
        EPS,
        "Building energy balance");
    assertEquals(baseBill + bills, run.bill(), EPS, "Building bill");
  }

  private static void verifyCar(Result run, BlockCase.Car car) {
    var visit = car.visit();
    double acWh = 0;
    double bill = 0;
    for (var step : run.steps()) {
      double w = step.chargersW().get(visit.id() - 1);
      assertTrue(w >= 0 && w <= WorldPower.CHARGER_W, "Charger bounds");
      if (step.index() < Math.max(visit.arrival(), run.start())
          || step.index() >= visit.departure()) {
        assertEquals(0, w, "Outside charging window");
      }
      acWh += w * 0.25;
      bill += w * 0.25 / 1000 * WorldTime.ratePerKwh(step.index());
    }
    assertEquals(acWh * WorldPower.CHARGER_EFFICIENCY, car.deliveredWh(), EPS, "Conversion losses");
    assertEquals(visit.needWh(), car.deliveredWh() + car.missingWh(), EPS, "Battery request");
    assertEquals(bill, car.bill(), EPS, "Owner bill");
    assertEquals(bill, car.pricePerKwh() * acWh / 1000, EPS, "Average AC rate");
  }

  @RandomCases(tries = 250, seed = 20261222L)
  void morePowerCannotHurt(
      Rule rule,
      @IntRange(min = 16, max = 25) int halfHour,
      @IntRange(min = 100000, max = 175000) int watts,
      @IntRange(min = 1, max = 25000) int extra) {
    var low = BlockCase.simulate(rule, halfHour * 2, watts, 1);
    var high = BlockCase.simulate(rule, halfHour * 2, watts + extra, 1);
    for (int i = 0; i < low.cars().size(); i++) {
      assertTrue(
          high.cars().get(i).deliveredWh() + EPS >= low.cars().get(i).deliveredWh(),
          "More power must preserve delivered energy");
    }
  }

  @Test
  void fullAlwaysOverloadsAndEqualNeverWins() {
    assertAll(
        () -> assertEquals(40, RUNS.size(), "Complete choice grid"),
        () ->
            assertFalse(
                RUNS.stream().anyMatch(r -> r.rule() == Rule.FULL && r.connected()),
                "Full power overloads"),
        () ->
            assertFalse(
                RUNS.stream().anyMatch(r -> r.rule() == Rule.EQUAL && r.stars() == 3),
                "Equal shares cannot win"));
  }

  @Test
  void scarceWinRequiresBothControls() {
    var wins = RUNS.stream().filter(r -> r.stars() == 3).toList();
    assertAll(
        () -> assertFalse(wins.isEmpty(), "Solvable"),
        () -> assertTrue(wins.size() * 5 <= RUNS.size(), "At most one fifth win"),
        () -> assertEquals(1, wins.size(), "Unique winner"),
        () -> assertEquals(Rule.LEAST_SLACK, wins.getFirst().rule(), "Winning rule"),
        () -> assertEquals(38, wins.getFirst().start(), "Winning start"),
        () ->
            assertEquals(
                9,
                RUNS.stream()
                    .filter(r -> r.rule() == wins.getFirst().rule() && r.stars() < 3)
                    .count(),
                "Other hours fail"),
        () ->
            assertEquals(
                3,
                RUNS.stream()
                    .filter(r -> r.start() == wins.getFirst().start() && r.stars() < 3)
                    .count(),
                "Other rules fail"));
  }

  @Test
  void oneSentenceAccountsForEveryLostStar() {
    for (var r : RUNS) {
      String reason = BlockTable.reason(r);
      String lower = reason.toLowerCase(Locale.ROOT);
      assertAll(
          () ->
              assertTrue(
                  reason.replaceAll("[0-9]+[.][0-9]+", "number").matches("[^.!?]+[.]"),
                  "Single sentence"),
          () -> assertEquals(!r.connected(), lower.contains("exceeded"), "Overload explained"),
          () -> assertEquals(r.ready() < 8, lower.contains("short"), "Departure explained"),
          () -> assertEquals(!r.fair(), lower.contains("price units/kwh"), "Price explained"));
    }
  }

  private static Result choice(Rule rule, int start) {
    return RUNS.stream()
        .filter(r -> r.rule() == rule && r.start() == start)
        .findFirst()
        .orElseThrow();
  }

  @Test
  void cheapStartCannotRefillTheLongTripCar() {
    assertAll(
        RUNS.stream()
            .filter(r -> r.start() == WorldTime.NIGHT_STEP)
            .map(
                r ->
                    () ->
                        assertTrue(
                            r.cars().get(5).missingWh() >= 900 - EPS,
                            "Charger speed limits " + r.rule())));
  }

  @Test
  void eachConstrainedRuleHasAStrictAdvantage() {
    assertAll(
        () ->
            assertEquals(
                List.of(Rule.EARLIEST),
                RUNS.stream().filter(r -> r.start() == 36 && r.fair()).map(Result::rule).toList(),
                "Only departure order protects the price at 21:00"),
        () ->
            assertTrue(
                RUNS.stream()
                    .filter(r -> r.start() == 38 && r.rule() != Rule.EQUAL)
                    .allMatch(r -> r.highestPrice() > choice(Rule.EQUAL, 38).highestPrice()),
                "Equal has lowest maximum price at 21:30"),
        () ->
            assertEquals(8, choice(Rule.LEAST_SLACK, 38).ready(), "Slack protects all departures"),
        () ->
            assertEquals(
                12240,
                choice(Rule.EARLIEST, 38).cars().get(5).missingWh(),
                EPS,
                "Five cars due sooner delay car 6"),
        () ->
            assertTrue(
                BlockTable.reason(choice(Rule.EARLIEST, 38)).contains("5 departures due sooner"),
                "Explain the queue"));
  }

  @Test
  void equalSlackSharesWithoutAlternatingPriority() {
    var run = choice(Rule.LEAST_SLACK, 38);
    assertAll(
        () ->
            assertEquals(
                WorldPower.CHARGER_W,
                run.steps().get(22).chargersW().get(5),
                EPS,
                "Car 6 has least slack"),
        () ->
            assertTrue(
                run.steps().stream()
                    .anyMatch(
                        s ->
                            s.chargersW().getFirst() > 0
                                && s.chargersW().getFirst() < WorldPower.CHARGER_W),
                "Partial allocation occurs"),
        () ->
            assertTrue(
                run.steps().stream()
                    .allMatch(s -> s.chargersW().subList(0, 3).stream().distinct().count() == 1),
                "Shift workers always share equally"));
  }

  @Test
  void winnerSurvivesSeparateAndCombinedChanges() {
    for (double limit : List.of(0.98, 1.0, 1.02)) {
      for (double needs : List.of(0.98, 1.0, 1.02)) {
        var r = BlockCase.simulate(Rule.LEAST_SLACK, 38, BlockCase.LIMIT_W * limit, needs);
        assertEquals(3, r.stars(), "limit " + limit + " needs " + needs);
      }
    }
  }

  @Test
  void tenPercentStressBreaksWinner() {
    assertAll(
        () ->
            assertTrue(
                BlockCase.simulate(Rule.LEAST_SLACK, 38, BlockCase.LIMIT_W * 0.9, 1).ready() < 8,
                "Reduced headroom"),
        () ->
            assertTrue(
                BlockCase.simulate(Rule.LEAST_SLACK, 38, BlockCase.LIMIT_W, 1.1).ready() < 8,
                "Longer refill"));
  }
}
