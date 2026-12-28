// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.cases;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.kilovista.engine.RandomCases;
import com.kilovista.engine.RandomCases.IntRange;
import com.kilovista.engine.pv.PvAcPower;
import com.kilovista.engine.pv.PvEquipment;
import com.kilovista.engine.world.Season;
import com.kilovista.engine.world.cases.RoofCase.Conditions;
import com.kilovista.engine.world.cases.RoofCase.Direction;
import com.kilovista.engine.world.cases.RoofCase.Result;
import com.kilovista.engine.world.cases.RoofCase.Step;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.function.Predicate;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

class RoofCaseTest {
  private static final long SEED = 20261222L;

  private static final List<Result> RUNS = RoofCase.choices();

  private static final List<RoofSun> SKY = RoofSun.day(Season.SUMMER, 1);

  private static final PvEquipment FLAT = RoofSun.face(0, 180);

  private static final double EPS = 1e-8;

  private static Result choice(Direction direction, int panels) {
    return RUNS.stream()
        .filter(r -> r.direction() == direction && r.panels() == panels)
        .findFirst()
        .orElseThrow();
  }

  @Test
  void deterministicDayAndTable() {
    var table = RoofTable.markdown();
    assertAll(
        () -> assertEquals(RUNS, RoofCase.choices(), "Repeat day"),
        () -> assertEquals(table, RoofTable.markdown(), "Repeat table"),
        () ->
            assertEquals(
                20,
                table.lines().filter(line -> line.endsWith(". |")).count(),
                "One row per choice"));
  }

  @RandomCases(tries = 20, seed = SEED)
  void balancedDay(Direction d, @IntRange(min = 0, max = 4) int size) {
    var r = choice(d, 6 + size * 4);
    assertEquals(96, r.steps().size(), "Complete day");
    double exported = r.steps().stream().mapToDouble(Step::exportW).sum() / 4000;
    assertEquals(r.madeKwh(), r.usedKwh() + exported, EPS, "AC balance");
    var dinner = r.steps().subList(20, 32);
    assertEquals(
        dinner.stream().mapToDouble(Step::usedW).sum(),
        r.eveningShare() * dinner.stream().mapToDouble(Step::loadW).sum(),
        EPS,
        "Dinner coverage");
  }

  @RandomCases(tries = 16, seed = SEED)
  void largerArraysProduceMore(Direction d, @IntRange(min = 0, max = 3) int size) {
    int n = 6 + size * 4;
    assertTrue(choice(d, n + 4).madeKwh() > choice(d, n).madeKwh() + 50, "Visible size step");
  }

  @RandomCases(tries = 96, seed = SEED)
  void splitBeforeConversion(@IntRange(min = 0, max = 95) int i) {
    var sky = SKY.get(i);
    assertEquals(
        (sky.dc(Direction.EAST).powerW() + sky.dc(Direction.WEST).powerW()) / 2,
        sky.dc(Direction.SPLIT).powerW(),
        EPS,
        "DC midpoint");
  }

  @Test
  void singleRiseAndFallFromMidnight() {
    for (var direction : List.of(Direction.EAST, Direction.SOUTH, Direction.WEST)) {
      var steps = choice(direction, 14).steps();
      int peak = peakHourQuarter(direction, 14);
      boolean daytime = peak > 0 && peak < 95;
      for (int i = 1; i < 96; i++) {
        double change = steps.get((i + 48) % 96).madeW() - steps.get((i + 47) % 96).madeW();
        boolean smooth = i <= peak ? change >= -1 : change <= 1;
        assertTrue(daytime && smooth, direction + " quarter " + i + ", peak " + peak);
      }
    }
  }

  @Test
  void westSwitchesOnceFromExportToImport() {
    var steps = choice(Direction.WEST, 14).steps();
    for (int i = 20; i < 48; i++) {
      var step = steps.get(i);
      assertEquals(i < 25, step.madeW() > step.loadW(), "Export until 18:15, step " + i);
    }
  }

  private static double flatAc(RoofSun sample) {
    return PvAcPower.evaluate(FLAT, sample.dc(FLAT)).acPowerW();
  }

  @Test
  void flatTracksGameSun() {
    for (var season : List.of(Season.SPRING, Season.SUMMER)) {
      var sky = RoofSun.day(season, 1);
      double game = IntStream.range(0, 96).mapToDouble(i -> .85 * season.ghi(i)).sum();
      double flat = sky.stream().mapToDouble(RoofCaseTest::flatAc).sum();
      double error =
          IntStream.range(0, 96)
              .mapToDouble(
                  i -> Math.abs(.85 * sky.get(i).weather().ghiWPerM2() - flatAc(sky.get(i))))
              .max()
              .orElseThrow();
      assertAll(
          () -> assertTrue(error <= 35, "W per kWp " + season),
          () -> assertEquals(game, flat, .03 * game, "Within three percent daily"));
    }
  }

  @Test
  void solarNoonIsAfterCivilNoon() {

    int noon =
        IntStream.range(0, 96)
            .boxed()
            .min(Comparator.comparingDouble(i -> SKY.get(i).sun().zenithDegrees()))
            .orElseThrow();
    assertAll(
        () ->
            assertEquals(
                Instant.parse("2027-07-17T10:07:30Z"), SKY.getFirst().weather().instant(), "CEST"),
        () -> assertEquals(2, noon, "Solar transit in 12:30–12:45 CEST"));
  }

  private static int peakHourQuarter(Direction d, int n) {
    int index =
        choice(d, n).steps().stream()
            .max(Comparator.comparingDouble(Step::madeW))
            .orElseThrow()
            .index();
    return (index + 48) % 96;
  }

  @RandomCases(tries = 5, seed = SEED)
  void differentDirectionsMovePower(@IntRange(min = 0, max = 4) int size) {
    int n = 6 + size * 4;
    int south = peakHourQuarter(Direction.SOUTH, n);
    assertTrue(peakHourQuarter(Direction.EAST, n) < south, "East first");
    assertTrue(peakHourQuarter(Direction.WEST, n) > south, "West last");
    var directions = List.of(Direction.values());
    for (int j = 1; j < directions.size(); j++) {
      var d = directions.get(j - 1);
      var next = directions.get(j);
      double change =
          IntStream.range(0, 96)
              .mapToDouble(
                  i ->
                      Math.abs(
                          choice(d, n).steps().get(i).madeW()
                              - choice(next, n).steps().get(i).madeW()))
              .max()
              .orElseThrow();
      assertTrue(change > 1000, "Adjacent directions differ by over one kW");
    }
  }

  @Test
  void eachStarFailsOftenAndAlone() {
    List<Predicate<Result>> stars = List.of(Result::line, Result::energy, Result::evening);
    for (var star : stars) {
      var lost = RUNS.stream().filter(star.negate()).toList();
      assertAll(
          () -> assertTrue(lost.size() >= 5 && lost.size() <= 16, "25–80 percent"),
          () ->
              assertTrue(
                  lost.stream().anyMatch(r -> r.stars() == 2),
                  "Other two together cannot imply this star"));
    }
  }

  @Test
  void onlyThreeConnectedWinners() {
    var wins = RUNS.stream().filter(r -> r.stars() == 3).toList();
    assertAll(
        () -> assertEquals(20, RUNS.size(), "Grid"),
        () ->
            assertEquals(
                List.of(
                    choice(Direction.WEST, 14),
                    choice(Direction.SPLIT, 14),
                    choice(Direction.SPLIT, 18)),
                wins,
                "Adjacent directions and sizes"),
        () ->
            assertTrue(
                RUNS.stream().filter(r -> r.panels() == 6).allMatch(r -> r.stars() < 3),
                "All cheapest lose"),
        () -> assertFalse(choice(Direction.SOUTH, 6).energy(), "Small south"),
        () -> assertFalse(choice(Direction.EAST, 14).evening(), "Wrong direction"),
        () -> assertFalse(choice(Direction.SPLIT, 10).energy(), "Wrong size"),
        () ->
            assertTrue(
                RUNS.stream().filter(r -> r.panels() == 22).noneMatch(Result::line),
                "All full roofs overload"));
  }

  @Test
  void oneShortSentenceAndUnroundedScores() {
    for (var r : RUNS) {
      String reason = RoofTable.reason(r);
      assertAll(
          () -> assertTrue(reason.split(" ").length <= 14, "Word budget"),
          () -> assertTrue(reason.matches("[^.!?]+[.]"), "One sentence"),
          () -> assertEquals(r.peak().exportW() > 30000, reason.contains("export exceeds"), "Line"),
          () -> assertEquals(r.madeKwh() < 240, reason.contains("generation falls"), "Generation"),
          () -> assertEquals(r.eveningShare() < .5, reason.contains("needs more"), "Dinner"));
    }
  }

  @Test
  void referenceSurvivesSeparateChanges() {
    for (double f : List.of(.95, 1.05)) {
      for (var c :
          List.of(new Conditions(f, 1, 1), new Conditions(1, f, 1), new Conditions(1, 1, f))) {
        var wins = RoofCase.choices(c).stream().filter(r -> r.stars() == 3).toList();
        assertAll(
            () -> assertEquals(3, wins.size(), "Winner count " + c),
            () ->
                assertTrue(
                    wins.stream()
                        .anyMatch(r -> r.direction() == Direction.SPLIT && r.panels() == 14),
                    "Reference " + c));
      }
    }
  }
}
