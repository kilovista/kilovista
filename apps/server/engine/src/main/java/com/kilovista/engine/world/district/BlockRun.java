// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import com.kilovista.engine.world.ClearSky;
import com.kilovista.engine.world.Season;
import com.kilovista.engine.world.ValleyPlanner;
import com.kilovista.engine.world.WorldDay;
import com.kilovista.engine.world.WorldEstate.Car;
import com.kilovista.engine.world.WorldPower;
import com.kilovista.engine.world.WorldRun.CarResult;
import com.kilovista.engine.world.WorldScenario;
import com.kilovista.engine.world.WorldTime;
import com.kilovista.engine.world.district.WorldDistrictRun.BlockStep;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.Random;
import java.util.function.IntToDoubleFunction;
import java.util.stream.IntStream;

record BlockRun(List<BlockStep> steps, List<CarResult> cars, double cost) {
  private static final int SECONDS = 900;

  private static final double HOURS = SECONDS / 3600.0;

  static BlockRun simulate(ApartmentBlock block, Instant start, WorldScenario scenario) {
    var ghi = ClearSky.clearSkyGhi(start, SECONDS, block.floorGroupsW().getFirst().size());
    return run(block, start, scenario, i -> ghi.get(i), i -> 10, new WorldDay(0, 1, 0), 1);
  }

  static BlockRun seasonal(
      ApartmentBlock block,
      Instant start,
      WorldScenario scenario,
      Season season,
      WorldDay day,
      double limit) {
    var forecast =
        run(
            block,
            start,
            scenario,
            i -> season.ghi(i) * season.forecast().sun(),
            season::outdoorC,
            day,
            limit);
    var actual = new ArrayList<BlockStep>();
    for (int i = 0; i < forecast.steps().size(); i++) {
      var planned = forecast.steps().get(i);
      actual.add(
          new BlockStep(
              planned.floorGroupsW(),
              ApartmentBlock.heatPumpW(season.outdoorC(i, day)),
              ApartmentBlock.PV_WP * 0.85 * season.ghi(i) * day.sun() / 1000,
              planned.chargingW()));
    }
    return bill(actual, forecast.cars());
  }

  private static BlockRun run(
      ApartmentBlock block,
      Instant start,
      WorldScenario scenario,
      IntToDoubleFunction ghi,
      IntToDoubleFunction outdoor,
      WorldDay day,
      double limit) {
    var steps = new ArrayList<BlockStep>();
    var valley = new ValleyPlanner();
    for (int i = 0; i < block.floorGroupsW().getFirst().size(); i++) {
      int step = i;
      var groups = block.floorGroupsW().stream().map(group -> group.get(step)).toList();
      double pv = ApartmentBlock.PV_WP * 0.85 * ghi.applyAsDouble(i) / 1000;
      var load = new BlockStep(groups, ApartmentBlock.heatPumpW(outdoor.applyAsDouble(i)), pv, 0);
      steps.add(load);
      if (i >= WorldTime.NIGHT_STEP && i < WorldTime.DAY_STEP) {
        valley.addForecast(i, load.connectionW(), load.baseW());
      }
    }
    var cars = schedule(block, start, scenario, steps, valley, day, limit);
    return bill(steps, cars);
  }

  private static BlockRun bill(List<BlockStep> steps, List<CarResult> cars) {
    double cost = 0;
    for (int i = 0; i < steps.size(); i++) {
      double rate = WorldTime.ratePerKwh(i);
      cost += Math.max(0, steps.get(i).connectionW()) * HOURS / 1000 * rate;
    }
    return new BlockRun(List.copyOf(steps), cars, cost);
  }

  private static List<CarResult> schedule(
      ApartmentBlock block,
      Instant start,
      WorldScenario scenario,
      List<BlockStep> steps,
      ValleyPlanner valley,
      WorldDay day,
      double limit) {
    var delays = day.delays(block.seed(), block.cars().size());
    var random = new Random(block.seed());
    int nightCount = (int) Math.round(block.cars().size() * scenario.nightShare());
    // Include arrivals spilling past 22:00 in the forecast before placing night visits.
    var offsets = random.ints(block.cars().size(), 0, 17).toArray();
    var visits =
        block.cars().stream()
            .sorted(
                Comparator.comparing((Car car) -> car.nightRank() < nightCount)
                    .thenComparing(Car::departure)
                    .thenComparingInt(Car::nightRank))
            .toList();
    var results = new ArrayList<CarResult>();
    for (var car : visits) {
      int offset = offsets[car.nightRank()];
      boolean night = car.nightRank() < nightCount;
      var actual = day.visit(car, delays[car.nightRank()]);
      int departure = quarter(start, car.departure());
      int planned =
          plannedStart(
              scenario,
              valley,
              car,
              quarter(start, car.arrival()),
              departure,
              night,
              offset,
              limit);
      int first = Math.max(planned, quarter(start, actual.arrival()));
      var watts = profile(actual);
      int count = Math.clamp(departure - first, 0, watts.length);
      for (int i = 0; i < count; i++) {
        var old = steps.get(first + i);
        steps.set(
            first + i,
            new BlockStep(
                old.floorGroupsW(), old.heatPumpW(), old.pvW(), old.chargingW() + watts[i]));
      }
      double delivered =
          Math.min(
              actual.needWh(),
              count * HOURS * WorldPower.CHARGER_W * WorldPower.CHARGER_EFFICIENCY);
      results.add(
          new CarResult(
              car.nightRank(),
              night,
              delivered,
              (actual.needWh() - delivered) / 1000,
              count < watts.length));
    }
    return results.stream().sorted(Comparator.comparingInt(CarResult::houseId)).toList();
  }

  private static int quarter(Instant start, Instant time) {
    return Math.toIntExact(Duration.between(start, time).toSeconds() / SECONDS);
  }

  private static int plannedStart(
      WorldScenario scenario,
      ValleyPlanner valley,
      Car car,
      int first,
      int departure,
      boolean night,
      int offset,
      double limit) {
    if (!night) {
      var watts = profile(car);
      for (int i = 0; i < watts.length && first + i < departure; i++) {
        if (first + i >= WorldTime.NIGHT_STEP) {
          valley.addForecast(first + i, watts[i], 0);
        }
      }
      return first;
    }
    int earliest = Math.max(first, WorldTime.NIGHT_STEP);
    return switch (scenario.timers()) {
      case SYNCHRONISED -> earliest;
      case STAGGERED -> Math.max(earliest, WorldTime.NIGHT_STEP + offset);
      case COORDINATED ->
          place(
              valley,
              profile(car),
              earliest,
              departure,
              limit > 1 ? WorldDay.latestStart(car, limit) : departure);
    };
  }

  private static int place(
      ValleyPlanner valley, double[] watts, int first, int departure, int latest) {
    int last = Math.min(latest, Math.min(departure, WorldTime.DAY_STEP) - watts.length);
    int count = Math.clamp(departure - first, 0, watts.length);
    var block = count == watts.length ? watts : Arrays.copyOf(watts, count);
    return valley.place(block, first, Math.max(first, last));
  }

  private static double[] profile(Car car) {
    double wh = WorldPower.CHARGER_W * HOURS * WorldPower.CHARGER_EFFICIENCY;
    return IntStream.range(0, (int) Math.ceil(car.needWh() / wh))
        .mapToDouble(
            i -> Math.min(wh, car.needWh() - i * wh) / (HOURS * WorldPower.CHARGER_EFFICIENCY))
        .toArray();
  }
}
