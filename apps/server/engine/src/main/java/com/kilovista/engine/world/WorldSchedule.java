// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import com.kilovista.engine.world.WorldScenario.Timers;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.Random;

/** Day-ahead charging plans in house order. */
final class WorldSchedule {
  private static final int STAGGER_SLOTS = 4 * 60 / WorldTime.STEP_MINUTES + 1;

  private final List<Optional<WorldCharging>> plans = new ArrayList<>();

  private int fallbackCount;

  WorldSchedule(List<WorldEstate.House> houses, int nightCars, WorldScenario scenario) {
    var random = new Random(scenario.seed());
    for (var house : houses) {
      // Draw in fixed house order so a change of share cannot move another car's timer.
      int offset = random.nextInt(STAGGER_SLOTS);
      var plan = house.car().map(car -> WorldCharging.assign(car, nightCars));
      if (scenario.timers() == Timers.STAGGERED
          && plan.filter(WorldSchedule::nightStart).isPresent()) {
        plan = plan.map(car -> car.stagger(offset));
      }
      plans.add(plan);
    }
    if (scenario.timers() == Timers.COORDINATED && nightCars > 0) {
      coordinate(houses);
    }
  }

  WorldSchedule(WorldEstate estate, WorldRun forecast, WorldDay day) {
    this(estate, forecast, day, starts(estate, forecast));
  }

  static int[] starts(WorldEstate estate, WorldRun forecast) {
    int[] steps = new int[estate.houses().size()];
    for (var house : estate.houses()) {
      if (house.car().isPresent()) {
        int first = 0;
        while (first < WorldTime.STEPS
            && forecast.steps().get(first).houses().get(house.id()).power().chargingW() == 0) {
          first++;
        }
        steps[house.id()] = first;
      }
    }
    return steps;
  }

  WorldSchedule(WorldEstate estate, WorldRun forecast, WorldDay day, int... starts) {
    fallbackCount = forecast.dayRateFallbacks();
    int[] delays = day.delays(estate.seed(), forecast.cars().size());
    for (var house : estate.houses()) {
      plans.add(
          house
              .car()
              .map(
                  car -> {
                    var actual = day.visit(car, delays[car.nightRank()]);
                    var arrival = actual.arrival();
                    var assigned =
                        WorldCharging.assign(actual, estate.nightCarCount(forecast.nightShare()));
                    var start = WorldTime.at(starts[house.id()]);
                    return new WorldCharging(
                        actual,
                        assigned.policy(),
                        arrival.isAfter(start) ? arrival : start,
                        assigned.forced());
                  }));
    }
  }

  private static boolean nightStart(WorldCharging plan) {
    return plan.policy() == WorldCharging.Policy.NIGHT_START;
  }

  List<Optional<WorldCharging>> finalPlans() {
    return List.copyOf(plans);
  }

  int dayRateFallbacks() {
    return fallbackCount;
  }

  double chargingW(int id, int step) {
    return plans
        .get(id)
        .map(plan -> plan.meanAcW(WorldTime.at(step), WorldTime.at(step + 1)))
        .orElse(0.0);
  }

  private void coordinate(List<WorldEstate.House> houses) {
    var planner = new ValleyPlanner();
    var waiting = new ArrayList<Integer>();
    for (var house : houses) {
      int id = house.id();
      boolean night = plans.get(id).filter(WorldSchedule::nightStart).isPresent();
      if (night) {
        waiting.add(id);
      }
      for (int step = WorldTime.NIGHT_STEP; step < WorldTime.STEPS; step++) {
        double base = house.baseW().get(step);
        double net =
            base
                + house.heatPumpW(step)
                - house.pvW().get(step)
                + (night ? 0 : chargingW(id, step));
        planner.addForecast(step, net, base);
      }
    }
    waiting.sort(
        Comparator.comparing((Integer id) -> plans.get(id).orElseThrow().car().departure())
            .thenComparingInt(Integer::intValue));
    for (int id : waiting) {
      var plan = place(planner, plans.get(id).orElseThrow());
      plans.set(id, Optional.of(plan));
    }
  }

  private WorldCharging place(ValleyPlanner planner, WorldCharging plan) {
    int first = WorldTime.step(plan.start());
    int departure = WorldTime.step(plan.car().departure());
    int required = plan.requiredSteps();
    int last = Math.min(departure, WorldTime.DAY_STEP) - required;
    if (first > last && departure > WorldTime.DAY_STEP) {
      last = departure - required;
      fallbackCount++;
    }
    // Translate the same full-power block across the window, including its partial final step.
    var block = new double[Math.min(required, Math.max(0, departure - first))];
    for (int i = 0; i < block.length; i++) {
      block[i] = plan.meanAcW(WorldTime.at(first + i), WorldTime.at(first + i + 1));
    }
    int best = planner.place(block, first, Math.max(first, last));
    return new WorldCharging(plan.car(), plan.policy(), WorldTime.at(best), first > last);
  }
}
