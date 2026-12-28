// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import com.kilovista.engine.world.Campaign;
import com.kilovista.engine.world.Season;
import com.kilovista.engine.world.WorldScenario;
import com.kilovista.engine.world.WorldScenario.Timers;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.IntStream;
import java.util.stream.Stream;

/** Evaluate all 48 runs without rounding the loading ratios. */
final class WorldSeasonSweep {
  private WorldSeasonSweep() {}

  static Result evaluate(Campaign candidate, long seed) {
    var days = new ArrayList<Reading>();
    for (var season : Season.values()) {
      for (int i = 0; i <= 3; i++) {
        var day = i == 0 ? season.forecast() : season.draw(seed, i, candidate);
        for (var timer : Timers.values()) {
          var scenario = new WorldScenario(seed, WorldDistrict.HOUSES, 1, timer, 0);
          var run = WorldDistrictRun.simulate(scenario, season, day, candidate);
          days.add(read(season, i, timer, run));
        }
      }
    }
    return new Result(days, candidate.reverseLimit());
  }

  private static Reading read(Season season, int index, Timers timer, WorldDistrictRun run) {
    var steps = run.steps();
    double evening =
        steps.subList(16, 40).stream().mapToDouble(WorldSeasonSweep::imports).max().orElseThrow();
    double night =
        steps.subList(40, 72).stream().mapToDouble(WorldSeasonSweep::imports).max().orElseThrow();
    double reverse =
        IntStream.range(0, 96)
            .filter(i -> i < 16 || i >= 88)
            .mapToObj(steps::get)
            .flatMap(s -> Stream.of(s.estateA(), s.estateB()))
            .filter(s -> s.transformerW() < 0)
            .mapToDouble(s -> s.transformerRatio())
            .max()
            .orElse(0);
    double peak = run.worstRelativeLoading();
    int cars = run.estateA().cars().size() + run.estateB().cars().size() + run.blockCars().size();
    return new Reading(
        season, index, timer, peak, evening, night, reverse, cars == run.carsReady());
  }

  private static double imports(WorldDistrictRun.Step step) {
    return Math.max(
        step.substationW() > 0 ? step.substationRatio() : 0,
        Math.max(
            step.estateA().transformerW() > 0 ? step.estateA().transformerRatio() : 0,
            step.estateB().transformerW() > 0 ? step.estateB().transformerRatio() : 0));
  }

  record Reading(
      Season season,
      int index,
      Timers timer,
      double peak,
      double evening,
      double night,
      double reverse,
      boolean ready) {}

  record Result(List<Reading> days, double reverseLimit) {
    Result {
      days = List.copyOf(days);
    }

    Reading get(Season season, int index, Timers timer) {
      return days.stream()
          .filter(r -> r.season() == season && r.index() == index && r.timer() == timer)
          .findFirst()
          .orElseThrow();
    }

    double coordinated(Season season) {
      return days.stream()
          .filter(r -> r.timer() == Timers.COORDINATED && r.season() == season)
          .mapToDouble(Reading::peak)
          .max()
          .orElseThrow();
    }

    boolean autumn() {
      return days.stream()
              .filter(r -> r.season() == Season.AUTUMN && r.timer() == Timers.SYNCHRONISED)
              .allMatch(r -> r.peak() > 1)
          && get(Season.AUTUMN, 0, Timers.STAGGERED).peak() <= 1
          && days.stream()
              .filter(
                  r ->
                      r.season() == Season.AUTUMN && r.timer() == Timers.STAGGERED && r.index() > 0)
              .anyMatch(r -> r.night() > 1 || r.evening() > 1)
          && coordinated(Season.AUTUMN) <= 1;
    }

    boolean winter() {
      return get(Season.WINTER, 0, Timers.COORDINATED).peak() <= 1
          && days.stream()
              .filter(r -> r.season() == Season.WINTER && r.index() == 2)
              .allMatch(r -> r.evening() > 1);
    }

    boolean spring() {
      return get(Season.SPRING, 0, Timers.COORDINATED).peak() <= 1
          && days.stream()
              .anyMatch(
                  r -> r.season() == Season.SPRING && r.index() > 0 && r.reverse() > reverseLimit);
    }

    boolean summer() {
      return days.stream()
          .filter(
              r -> r.season() == Season.SUMMER && r.timer() == Timers.STAGGERED && r.index() > 0)
          .anyMatch(r -> r.reverse() > reverseLimit && Math.max(r.evening(), r.night()) > 1);
    }

    double maximum() {
      return days.stream()
          .filter(r -> r.timer() == Timers.COORDINATED)
          .mapToDouble(Reading::peak)
          .max()
          .orElseThrow();
    }

    boolean ready() {
      return days.stream().filter(r -> r.timer() == Timers.COORDINATED).allMatch(Reading::ready);
    }
  }
}
