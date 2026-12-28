// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.cases;

import com.kilovista.engine.WorldCases.Cause;
import com.kilovista.engine.WorldCases.Choice;
import com.kilovista.engine.WorldCases.Goal;
import com.kilovista.engine.WorldCases.Replay;
import com.kilovista.engine.WorldCases.Score;
import com.kilovista.engine.WorldCases.Setting;
import com.kilovista.engine.world.Season;
import com.kilovista.engine.world.WorldTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.function.Function;
import java.util.function.ToDoubleFunction;
import java.util.stream.Collectors;

public final class CaseReplays {
  private static final String OVERLOAD = "overload";

  private CaseReplays() {}

  public static Replay build(String id) {
    return switch (id) {
      case "eight-cars" -> block(id);
      case "before-the-frost" -> frost(id);
      case "east-west-roof" -> roof(id);
      case "dearest-quarter-hour" -> quarter(id);
      case "nurse-on-call" -> late(id);
      default -> throw new IllegalArgumentException("Unknown case");
    };
  }

  private record Reading(
      List<Score> scores,
      Map<String, List<Long>> series,
      Map<String, Integer> details,
      String year) {
    Reading(List<Score> scores, Map<String, List<Long>> series) {
      this(scores, series, Map.of(), "");
    }
  }

  private static <T> Replay grid(
      String id,
      int start,
      List<T> results,
      String first,
      Function<T, ?> x,
      String second,
      Function<T, ?> y,
      List<Goal> goals,
      Map<String, List<Long>> facts,
      Function<T, Reading> read) {
    var xs = results.stream().map(x).distinct().toList();
    var ys = results.stream().map(y).distinct().toList();
    var choices = new ArrayList<Choice>();
    for (var result : results) {
      var r = read.apply(result);
      choices.add(
          new Choice(
              List.of(xs.indexOf(x.apply(result)), ys.indexOf(y.apply(result))),
              r.scores(),
              new TreeMap<>(r.series()),
              new TreeMap<>(r.details()),
              r.year()));
    }
    int length = choices.getFirst().series().values().iterator().next().size();
    return new Replay(
        id,
        WorldTime.STEP_MINUTES,
        start,
        start + length,
        List.of(new Setting(first, xs), new Setting(second, ys)),
        goals,
        new TreeMap<>(facts),
        List.copyOf(choices));
  }

  private static <T> List<Long> row(List<T> steps, ToDoubleFunction<T> value) {
    return steps.stream().map(s -> Math.round(value.applyAsDouble(s))).toList();
  }

  private static List<Long> accumulated(List<Double> increments) {
    var result = new ArrayList<Long>();
    double total = 0;
    for (double increment : increments) {
      total += increment;
      result.add(Math.round(total));
    }
    return List.copyOf(result);
  }

  private static Score score(
      double value, boolean earned, String key, int step, double amount, int subject) {
    return new Score(value, earned, earned ? null : new Cause(key, step, amount, subject));
  }

  private static Replay block(String id) {
    var results = BlockCase.choices();
    var visits = BlockCase.visits(1);
    var steps = results.getFirst().steps();
    return grid(
        id,
        steps.getFirst().index(),
        results,
        "rule",
        r -> r.rule().name(),
        "startStep",
        BlockCase.Result::start,
        List.of(
            new Goal("peakW", BlockCase.LIMIT_W, "<="),
            new Goal("ready", visits.size(), ">="),
            new Goal("pricePerKwh", BlockCase.FAIR_PRICE, "<=")),
        Map.of(
            "baseW",
            row(steps, s -> s.flatsW() + s.heatingW()),
            "arrival",
            row(visits, BlockCase.Visit::arrival),
            "departure",
            row(visits, BlockCase.Visit::departure),
            "needWh",
            row(visits, BlockCase.Visit::needWh),
            "car",
            row(visits, BlockCase.Visit::id)),
        CaseReplays::blockNight);
  }

  private static Reading blockNight(BlockCase.Result r) {
    var series = new TreeMap<String, List<Long>>();
    series.put("loadW", row(r.steps(), BlockCase.Step::connectionW));
    for (int i = 0; i < r.cars().size(); i++) {
      int index = i;
      int car = r.cars().get(i).visit().id();
      series.put("car" + car + "W", row(r.steps(), s -> s.chargersW().get(index)));
      series.put(
          "car" + car + "Wh",
          accumulated(
              r.steps().stream()
                  .map(s -> s.chargersW().get(index) * BlockCase.BATTERY_WH_PER_W)
                  .toList()));
    }
    var peak = r.peak();
    var worst = r.largestDeficit();
    var costly =
        r.cars().stream().max(Comparator.comparingDouble(BlockCase.Car::pricePerKwh)).orElseThrow();
    String why =
        switch (r.rule()) {
          case EARLIEST -> "priority";
          case EQUAL -> "shared";
          case FULL, LEAST_SLACK -> "late";
        };
    return new Reading(
        List.of(
            score(
                peak.connectionW(),
                r.connected(),
                OVERLOAD,
                peak.index(),
                peak.connectionW() - r.limitW(),
                0),
            score(
                (double) r.ready(),
                r.ready() == r.cars().size(),
                why,
                worst.visit().departure(),
                worst.missingWh(),
                worst.visit().id()),
            score(
                r.highestPrice(),
                r.fair(),
                "expensive",
                costly.visit().departure(),
                r.highestPrice() - BlockCase.FAIR_PRICE,
                costly.visit().id())),
        series);
  }

  private static Replay frost(String id) {
    var results = FrostCase.choices();
    return grid(
        id,
        0,
        results,
        "degrees",
        FrostCase.Result::degrees,
        "limit",
        r -> r.limit().name(),
        List.of(
            new Goal("lowC", FrostCase.LOWER_C, ">="),
            new Goal("peakW", FrostCase.LIMIT_W, "<"),
            new Goal("highC", FrostCase.UPPER_C, "<=")),
        Map.of("outdoorC100", row(results.getFirst().steps(), s -> 100 * s.outdoorC())),
        r -> {
          var low = r.low();
          var high = r.high();
          var peak = r.peak();
          var steps = r.steps();
          return new Reading(
              List.of(
                  score(
                      low.celsius(),
                      r.warm(),
                      "cold",
                      low.index(),
                      FrostCase.LOWER_C - low.celsius(),
                      0),
                  score(
                      peak.connectionW(),
                      r.connected(),
                      OVERLOAD,
                      peak.index(),
                      peak.connectionW() - FrostCase.LIMIT_W,
                      0),
                  score(
                      high.celsius(),
                      r.fresh(),
                      "hot",
                      high.index(),
                      high.celsius() - FrostCase.UPPER_C,
                      0)),
              Map.of(
                  "airC100",
                  row(steps, s -> 100 * s.heating().thermal().airTrajectory().terminalC()),
                  "wallC100",
                  row(steps, s -> 100 * s.heating().thermal().massTrajectory().terminalC()),
                  "pumpW",
                  row(steps, s -> s.heating().operation().electricW()),
                  "loadW",
                  row(steps, FrostCase.Step::connectionW)));
        });
  }

  private static Replay roof(String id) {
    var sun = RoofSun.day(Season.SUMMER, RoofCase.BASE.light());
    var results = RoofCase.choices(RoofCase.BASE, sun);
    return grid(
        id,
        0,
        results,
        "direction",
        r -> r.direction().name(),
        "panelsPerRoof",
        RoofCase.Result::panels,
        List.of(
            new Goal("exportW", results.getFirst().limitW(), "<="),
            new Goal("madeKwh", RoofCase.ENERGY_KWH, ">="),
            new Goal("eveningShare", RoofCase.SHARE, ">=")),
        Map.of(
            "azimuth100",
            row(sun, s -> 100 * s.sun().azimuthDegrees()),
            "loadW",
            row(results.getFirst().steps(), RoofCase.Step::loadW)),
        r -> {
          var peak = r.peak();
          var steps = r.steps();
          return new Reading(
              List.of(
                  score(
                      peak.exportW(),
                      r.line(),
                      "export",
                      peak.index(),
                      peak.exportW() - r.limitW(),
                      0),
                  score(
                      r.madeKwh(),
                      r.energy(),
                      "generation",
                      steps.size(),
                      RoofCase.ENERGY_KWH - r.madeKwh(),
                      0),
                  score(
                      r.eveningShare(),
                      r.evening(),
                      "evening",
                      32,
                      RoofCase.SHARE - r.eveningShare(),
                      0)),
              Map.of(
                  "madeW",
                  row(steps, RoofCase.Step::madeW),
                  "usedW",
                  row(steps, RoofCase.Step::usedW),
                  "gridW",
                  row(steps, s -> s.loadW() - s.madeW())));
        });
  }

  private static Replay quarter(String id) {
    var results = QuarterCase.choices();
    var busy = results.getFirst().busy().steps();
    return grid(
        id,
        0,
        results,
        "hour",
        QuarterCase.Result::hour,
        "orderKw",
        QuarterCase.Result::orderKw,
        List.of(
            new Goal("excessKw", 0, "<="),
            new Goal("marginKwh", 0, ">="),
            new Goal("bill", QuarterCase.BUDGET, "<")),
        Map.of(
            "bakeryW",
            row(busy, s -> 1000 * s.bakeryKw()),
            "ovenW",
            row(busy, s -> 1000 * QuarterCase.ovens(s.index(), true))),
        r -> {
          var peak = r.busy().peak();
          double excess = peak.gridKw() - r.orderKw();
          var steps = r.busy().steps();
          return new Reading(
              List.of(
                  score(excess, r.bread(), OVERLOAD, peak.index(), excess, 0),
                  score(
                      r.busy().marginKwh(),
                      r.vans(),
                      "route",
                      QuarterCase.DEPARTURE,
                      r.busy().unmetKwh(),
                      0),
                  score(
                      r.total(),
                      r.bill(),
                      "budget",
                      steps.size(),
                      r.total() - QuarterCase.BUDGET,
                      0)),
              Map.of(
                  "vansW",
                  row(steps, s -> 1000 * s.chargingKw()),
                  "vansWh",
                  accumulated(steps.stream().map(s -> 1000 * s.stored(s.chargingKw())).toList())));
        });
  }

  private static Replay late(String id) {
    return grid(
        id,
        0,
        LateCase.choices(),
        "hour",
        LateCase.Result::hour,
        "reserveKwh",
        LateCase.Result::level,
        List.of(
            new Goal("misses", LateCase.RED, "<="),
            new Goal("peakKw", LateCase.LIMIT, "<="),
            new Goal("saving", LateCase.SAVING, ">=")),
        Map.of(),
        r -> {
          var night = r.worst();
          var peak = r.peak();
          var steps = LateCase.replay(r);
          return new Reading(
              List.of(
                  score(
                      (double) r.red(),
                      r.ready(),
                      "shortfall",
                      night.evening().call(),
                      -night.margin(),
                      night.number()),
                  score(
                      peak.peak(),
                      r.connection(),
                      OVERLOAD,
                      peak.step(),
                      peak.peak() - LateCase.LIMIT,
                      peak.number()),
                  score(
                      r.saving(),
                      r.saves(),
                      "savings",
                      steps.size(),
                      LateCase.SAVING - r.saving(),
                      0)),
              Map.of(
                  "houseW",
                  row(steps, s -> 1000 * s.houseKw()),
                  "carW",
                  row(steps, s -> 1000 * s.carKw()),
                  "batteryWh",
                  row(steps, s -> 1000 * s.batteryKwh())),
              Map.of(
                  "night",
                  night.number(),
                  "callStep",
                  night.evening().call(),
                  "distanceKm",
                  (int) night.evening().distance()),
              r.nights().stream().map(n -> n.ready() ? "R" : "M").collect(Collectors.joining()));
        });
  }
}
