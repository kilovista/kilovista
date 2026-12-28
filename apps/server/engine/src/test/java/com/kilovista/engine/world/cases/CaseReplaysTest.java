// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.cases;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.kilovista.engine.WorldCases;
import com.kilovista.engine.WorldCases.Choice;
import com.kilovista.engine.WorldCases.Score;
import java.util.List;
import java.util.Objects;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;

class CaseReplaysTest {
  @FunctionalInterface
  private interface Verify<T> {
    void compare(WorldCases.Replay replay, int index, T result);
  }

  private static <T> Stream<Executable> plans(
      String id, int size, List<Integer> winners, List<T> results, Verify<T> verify) {
    assertEquals(size, results.size(), "Model choices");
    var replay = WorldCases.replay(id);
    var choices = replay.choices();
    assertEquals(2, replay.settings().size(), "Two controls");
    assertEquals(3, replay.goals().size(), "Three goals");
    assertEquals(15, replay.stepMinutes(), "Quarter hours");
    assertEquals(size, choices.size(), "Choice count");
    assertEquals(size, choices.stream().map(Choice::positions).distinct().count(), "Unique pairs");
    assertEquals(
        size,
        replay.settings().getFirst().values().size() * replay.settings().getLast().values().size(),
        "Full grid");
    assertEquals(
        winners,
        choices.stream()
            .filter(c -> c.scores().stream().allMatch(Score::earned))
            .map(choices::indexOf)
            .toList(),
        "Winning plans in model order");
    int length = "eight-cars".equals(id) ? 56 : 96;
    assertEquals(length, replay.endStep() - replay.startStep(), "Exclusive end");
    for (var choice : choices) {
      for (var score : choice.scores()) {
        assertEquals(score.earned(), score.cause() == null, "Only losses have causes");
      }
      assertTrue(!choice.series().isEmpty(), "Replay available");
      choice.series().forEach((key, row) -> assertEquals(length, row.size(), key));
    }
    return IntStream.range(0, size).mapToObj(i -> () -> verify.compare(replay, i, results.get(i)));
  }

  private static Choice match(
      WorldCases.Replay replay,
      int index,
      Object first,
      Object second,
      List<Double> values,
      List<Boolean> stars) {
    var choice = replay.choices().get(index);
    for (int i = 0; i < 2; i++) {
      assertEquals(
          List.of(first, second).get(i),
          replay.settings().get(i).values().get(choice.positions().get(i)),
          "Setting");
    }
    assertEquals(3, choice.scores().size(), "Scores");
    assertEquals(values, choice.scores().stream().map(Score::value).toList(), "Model values");
    assertEquals(stars, choice.scores().stream().map(Score::earned).toList(), "Model decisions");
    return choice;
  }

  @Test
  void block() {
    assertAll(
        plans(
            "eight-cars",
            40,
            List.of(33),
            BlockCase.choices(),
            (replay, index, r) -> {
              var choice =
                  match(
                      replay,
                      index,
                      r.rule().name(),
                      r.start(),
                      List.of(r.peak().connectionW(), (double) r.ready(), r.highestPrice()),
                      List.of(r.connected(), r.ready() == 8, r.fair()));
              checkBlock(choice, r);
            }));
  }

  private static void checkBlock(Choice choice, BlockCase.Result r) {
    assertEquals(
        r.steps().stream().map(s -> Math.round(s.connectionW())).toList(),
        choice.series().get("loadW"),
        "Meter");
    for (var car : r.cars()) {
      var row =
          java.util.Objects.requireNonNull(choice.series().get("car" + car.visit().id() + "Wh"));
      assertEquals(Math.round(car.deliveredWh()), row.getLast(), "Departure energy");
      assertEquals(
          car.missingWh() == 0, row.getLast() >= car.visit().needWh(), "Displayed readiness");
    }
  }

  @Test
  void frost() {
    assertAll(
        plans(
            "before-the-frost",
            20,
            List.of(13),
            FrostCase.choices(),
            (replay, index, r) -> {
              var choice =
                  match(
                      replay,
                      index,
                      r.degrees(),
                      r.limit().name(),
                      List.of(r.low().celsius(), r.peak().connectionW(), r.high().celsius()),
                      List.of(r.warm(), r.connected(), r.fresh()));
              assertEquals(
                  r.steps().stream()
                      .map(s -> Math.round(s.heating().operation().electricW()))
                      .toList(),
                  choice.series().get("pumpW"),
                  "Pump");
            }));
  }

  @Test
  void roofExamples() {
    var choices = WorldCases.replay("east-west-roof").choices();
    var south = choices.get(7).scores().get(2);
    var cable = choices.get(9).scores().getFirst();
    var west = java.util.Objects.requireNonNull(choices.get(12).series().get("madeW"));
    assertAll(
        () -> assertEquals(.4088, south.value(), .00005, "Dinner share"),
        () -> assertEquals(46177, Math.round(cable.value()), "Export W"),
        () -> assertEquals(4, Objects.requireNonNull(cable.cause()).step(), "13:00"),
        () ->
            assertEquals(
                List.of(18797L, 14804L, 10393L, 5980L, 2338L),
                IntStream.of(24, 26, 28, 30, 32).mapToObj(west::get).toList(),
                "Half hours from 18:00"));
  }

  @Test
  void roof() {
    assertAll(
        plans(
            "east-west-roof",
            20,
            List.of(12, 17, 18),
            RoofCase.choices(),
            (replay, index, r) -> {
              var choice =
                  match(
                      replay,
                      index,
                      r.direction().name(),
                      r.panels(),
                      List.of(r.peak().exportW(), r.madeKwh(), r.eveningShare()),
                      List.of(r.line(), r.energy(), r.evening()));
              assertEquals(
                  r.steps().stream().map(s -> Math.round(s.loadW() - s.madeW())).toList(),
                  choice.series().get("gridW"),
                  "Signed grid power");
            }));
  }

  @Test
  void quarter() {
    assertAll(
        plans(
            "dearest-quarter-hour",
            60,
            List.of(17, 22, 28),
            QuarterCase.choices(),
            (replay, index, r) -> {
              var choice =
                  match(
                      replay,
                      index,
                      r.hour(),
                      r.orderKw(),
                      List.of(
                          r.busy().peak().gridKw() - r.orderKw(), r.busy().marginKwh(), r.total()),
                      List.of(r.bread(), r.vans(), r.bill()));
              assertEquals(
                  Math.round(1000 * (r.busy().needKwh() - r.busy().unmetKwh())),
                  java.util.Objects.requireNonNull(choice.series().get("vansWh")).getLast(),
                  "Vans");
            }));
  }

  @Test
  void late() {
    assertAll(
        plans(
            "nurse-on-call",
            25,
            List.of(12, 17),
            LateCase.choices(),
            (replay, index, r) -> {
              var choice =
                  match(
                      replay,
                      index,
                      r.hour(),
                      r.level(),
                      List.of((double) r.red(), r.peak().peak(), r.saving()),
                      List.of(r.ready(), r.connection(), r.saves()));
              checkLate(choice, r);
            }));
  }

  private static void checkLate(Choice choice, LateCase.Result r) {
    assertEquals(
        r.nights().stream().map(n -> n.ready() ? "R" : "M").collect(Collectors.joining()),
        choice.year(),
        "All nights");
    var night = r.worst();
    assertEquals(night.number(), choice.details().get("night"), "Minimum margin");
    assertEquals(night.evening().call(), choice.details().get("callStep"), "Call");
    assertEquals(
        Math.round(1000 * night.morning()),
        java.util.Objects.requireNonNull(choice.series().get("batteryWh")).getLast(),
        "Morning");
  }
}
