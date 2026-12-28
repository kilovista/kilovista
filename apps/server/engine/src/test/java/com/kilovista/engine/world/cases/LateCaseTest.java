// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.cases;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.kilovista.engine.RandomCases;
import com.kilovista.engine.world.WorldPower;
import com.kilovista.engine.world.cases.LateCase.Conditions;
import com.kilovista.engine.world.cases.LateCase.Evening;
import com.kilovista.engine.world.cases.LateCase.Night;
import com.kilovista.engine.world.cases.LateCase.Result;
import java.util.List;
import java.util.function.Predicate;
import org.junit.jupiter.api.Test;

class LateCaseTest {
  private static final List<Result> ROWS = LateCase.choices();

  private static final double EPS = 1e-8;

  @RandomCases(tries = 12, seed = 20261222L)
  void commonNightsAndMonotoneReserve(long seed) {
    var days = LateCase.evenings(seed, LateCase.BASE);
    assertEquals(365, days.size(), "Year");
    long red = 0;
    for (var r : LateCase.choices(seed, LateCase.BASE)) {
      assertEquals(days, r.nights().stream().map(Night::evening).toList(), "Common draws");
      assertTrue(r.level() == 10 || r.red() <= red, "More reserve cannot hurt readiness");
      red = r.red();
      balance(r);
    }
  }

  private static void balance(Result r) {
    double energy = LateCase.CAPACITY;
    double efficiency = WorldPower.CHARGER_EFFICIENCY;
    for (var n : r.nights()) {
      assertEquals(energy, n.initial(), EPS, "Carry");
      double need = n.evening().distance() * .2;
      double topUp = Math.max(0, 10 - energy) + Math.max(0, need - n.atCall());
      assertEquals(topUp, n.publicKwh(), EPS, "Only missing energy purchased");
      energy += topUp + n.gridKwh() * efficiency - 10 - need - n.supplied() / efficiency;
      assertEquals(energy, n.morning(), EPS, "Both conversion losses");
      assertTrue(n.morning() >= 0 && n.morning() <= 32, "Morning range");
      assertTrue(n.atCall() >= 0 && n.atCall() <= 32, "Call range");
      assertEquals(n.atCall() + EPS >= need && n.morning() + EPS >= 10, n.ready(), "Both trips");
    }
  }

  @Test
  void interruptedChargingAndMorningFailure() {
    var days = List.of(new Evening(-6, 63, 75), new Evening(-1, 96, 0));
    var nights = LateCase.run(2, 10, days, LateCase.BASE);
    var first = nights.getFirst();
    assertAll(
        () -> assertEquals(10 + 7 * 1.62, first.atCall(), EPS, "Seven quarters before call"),
        () -> assertEquals(10 + 8 * 1.62 - 15, first.morning(), EPS, "One quarter after return"),
        () -> assertFalse(first.ready(), "Morning short despite successful call"),
        () -> assertEquals(10 - first.morning(), nights.getLast().publicKwh(), EPS, "Next drive"));
  }

  @Test
  void weatherAndCallsVaryAcrossYears() {
    var first = LateCase.evenings(LateCase.SEED, LateCase.BASE);
    var second = LateCase.evenings(1, LateCase.BASE);
    assertAll(
        () -> assertEquals(99, calls(first), "Named seed"),
        () -> assertTrue(calls(first) != calls(second), "No fixed call count"),
        () -> assertEquals(3, extraHeat(), EPS, "Cold night heater"),
        () ->
            assertTrue(
                first.stream()
                    .filter(e -> e.distance() > 0)
                    .allMatch(e -> e.call() >= 20 && e.call() < 64),
                "Duty hours"));
  }

  private static long calls(List<Evening> days) {
    return days.stream().filter(e -> e.distance() > 0).count();
  }

  private static double extraHeat() {
    double heat = 0;
    for (int i = 0; i < 96; i++) {
      heat += (LateCase.BASE.load(i, true) - LateCase.BASE.load(i, false)) / 4;
    }
    return heat;
  }

  @Test
  void independentStarsAndEvenSteps() {
    assertAll(
        () -> assertEquals(List.of(22, 23, 0, 1, 2), LateCase.HOURS, "Hours"),
        () -> assertEquals(List.of(10, 13, 16, 19, 22), LateCase.LEVELS, "Levels"),
        () -> assertEquals(25, ROWS.size(), "Grid"),
        () -> isolated(Result::ready, 10),
        () -> isolated(Result::connection, 10),
        () -> isolated(Result::saves, 12));
  }

  private static void isolated(Predicate<Result> star, int expected) {
    var failed = ROWS.stream().filter(star.negate()).toList();
    assertEquals(expected, failed.size(), "Loss count");
    assertTrue(failed.size() >= 7 && failed.size() <= 20, "Frequency");
    assertTrue(failed.stream().anyMatch(r -> r.stars() == 2), "Isolated loss");
  }

  @Test
  void twoConnectedInteriorWinners() {
    var wins = ROWS.stream().filter(r -> r.stars() == 3).toList();
    var ref = wins.getFirst();
    assertAll(
        () ->
            assertEquals(List.of(0, 1), wins.stream().map(Result::hour).toList(), "Adjacent hours"),
        () -> assertTrue(wins.stream().allMatch(r -> r.level() == 16), "Interior reserve"),
        () ->
            assertTrue(
                ref.red() <= 9 && ref.peak().peak() <= 9.6 && ref.saving() >= 624,
                "Reference margin"),
        () -> assertEquals(237, ref.worst().number(), "Worst call"),
        () ->
            assertTrue(
                ROWS.stream()
                    .filter(r -> r.level() == 22)
                    .allMatch(r -> Math.abs(r.saving()) < EPS),
                "Full retention"));
  }

  @Test
  void everyNeighbourDiffers() {
    for (var a : ROWS) {
      for (var b : ROWS) {
        int hours = Math.abs(LateCase.HOURS.indexOf(a.hour()) - LateCase.HOURS.indexOf(b.hour()));
        int levels = Math.abs(a.level() - b.level()) / 3;
        assertTrue(
            hours + levels != 1
                || a.red() != b.red()
                || Math.abs(a.saving() - b.saving()) >= 12
                || Math.abs(a.peak().peak() - b.peak().peak()) >= .01,
            "Visible step");
      }
    }
  }

  @Test
  void marginsAndReasons() {
    for (var r : ROWS) {
      assertAll(
          () -> assertTrue(Math.abs(r.saving() - 600) >= 6, "Savings margin"),
          () -> assertTrue(Math.abs(r.peak().peak() - 10) >= .1, "Power margin"),
          () -> assertTrue(r.stars() != 3 || r.red() <= 9, "Spare night"),
          () -> assertTrue(r.reason().matches("[^.!?]+[.]"), "Sentence"),
          () -> assertTrue(r.reason().split(" ").length <= 14, "Word count"));
    }
  }

  @Test
  void bestQuietNightFailsOnCalls() {
    var quiet = List.of(new Evening(-1, 96, 0));
    var all =
        LateCase.HOURS.stream()
            .flatMap(h -> LateCase.hour(h, quiet, LateCase.BASE).stream())
            .toList();
    var best = all.get(10);
    var year = ROWS.get(10);
    assertAll(
        () -> assertEquals(4.96, best.saving(), EPS, "Net after both losses"),
        () -> assertTrue(all.stream().allMatch(r -> r.saving() <= best.saving() + EPS), "Maximum"),
        () -> assertTrue(best.ready() && best.connection(), "Perfect quiet night"),
        () ->
            assertTrue(
                year.saves() && year.connection() && !year.ready(), "Only calls cost a star"),
        () -> assertEquals(46, year.red(), "Misses"),
        () ->
            assertTrue(
                year.nights().stream()
                    .filter(n -> !n.ready())
                    .allMatch(n -> n.evening().distance() > 0),
                "Calls"));
  }

  @Test
  void referenceSurvivesSeparateStresses() {
    for (double f : List.of(.95, 1.05)) {
      assertAll(
          () -> stress(new Conditions(f, 1, 1, 1, 1)),
          () -> stress(new Conditions(1, f, 1, 1, 1)),
          () -> stress(new Conditions(1, 1, f, 1, 1)),
          () -> stress(new Conditions(1, 1, 1, f, 1)),
          () -> stress(new Conditions(1, 1, f, f, 1)),
          () -> stress(new Conditions(1, 1, 1, 1, f)));
    }
  }

  private static void stress(Conditions c) {
    var ref = LateCase.hour(0, LateCase.evenings(LateCase.SEED, c), c).get(2);
    assertEquals(3, ref.stars(), "Stress " + c);
  }

  @Test
  void reproducibleReport() {
    var table = LateTable.markdown();
    assertAll(
        () -> assertEquals(ROWS, LateCase.choices(), "Replay"),
        () -> assertEquals(table, LateTable.markdown(), "Report"),
        () -> assertEquals(25, table.lines().filter(line -> line.endsWith(". |")).count(), "Rows"),
        () -> assertTrue(table.contains("Reference wins 200/200"), "Stability"),
        () -> assertTrue(table.contains("winner 0/200, no winner 0/200"), "Other winners"));
  }
}
