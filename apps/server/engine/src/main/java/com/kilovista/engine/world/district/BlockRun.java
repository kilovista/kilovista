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
import com.kilovista.engine.world.district.WorldDistrictRun.Floors;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.Random;
import java.util.function.Function;
import java.util.function.IntToDoubleFunction;
import java.util.stream.IntStream;

record BlockRun(List<BlockStep> steps, List<CarResult> cars, double cost) {
  private static final int SECONDS = WorldTime.STEP_MINUTES * 60;

  private static final double HOURS = SECONDS / 3600.0;

  BlockRun {
    steps = List.copyOf(steps);
    cars = List.copyOf(cars);
  }

  static BlockRun simulate(ApartmentBlock block, Instant start, WorldScenario scenario) {
    var ghi = ClearSky.clearSkyGhi(start, SECONDS, block.floorGroupsW().getFirst().size());
    var plan = plan(block, scenario, ghi::get, i -> 10, 1);
    return plan.run(new WorldDay(0, 1, 0), ghi::get, i -> 10);
  }

  static Function<WorldDay, BlockRun> seasonal(
      ApartmentBlock block, WorldScenario scenario, Season season, double limit) {
    double sun = season.forecast().sun();
    var plan = plan(block, scenario, i -> season.ghi(i) * sun, season::outdoorC, limit);
    return day -> plan.run(day, season::ghi, i -> season.outdoorC(i, day));
  }

  // Every trial reuses the same floor demand and timer choices. Actual weather and delays
  // affect delivery, never the day-ahead forecast used to place the bookings.
  private record Plan(long seed, List<Floors> floors, List<Booking> bookings) {
    BlockRun run(WorldDay day, IntToDoubleFunction ghi, IntToDoubleFunction outdoor) {
      var delays = day.delays(seed, bookings.size());
      var charging = new double[floors.size()];
      var cars = new CarResult[bookings.size()];
      for (var booking : bookings) {
        int rank = booking.car().nightRank();
        cars[rank] = booking.deliver(charging, day.visit(booking.car(), delays[rank]));
      }
      var steps = new ArrayList<BlockStep>(floors.size());
      double cost = 0;
      for (int i = 0; i < floors.size(); i++) {
        double pv = ApartmentBlock.PV_WP * 0.85 * ghi.applyAsDouble(i) * day.sun() / 1000;
        var step =
            new BlockStep(
                floors.get(i), ApartmentBlock.heatPumpW(outdoor.applyAsDouble(i)), pv, charging[i]);
        steps.add(step);
        cost += Math.max(0, step.connectionW()) * HOURS / 1000 * WorldTime.ratePerKwh(i);
      }
      return new BlockRun(steps, List.of(cars), cost);
    }
  }

  private record Booking(Car car, int planned, boolean night) {
    CarResult deliver(double[] charging, Car actual) {
      int first = Math.max(planned, actual.arrivalStep());
      var watts = profile(actual);
      int count = Math.clamp(car.departureStep() - first, 0, watts.length);
      for (int i = 0; i < count; i++) {
        charging[first + i] += watts[i];
      }
      double delivered =
          Math.min(
              actual.needWh(),
              count * HOURS * WorldPower.CHARGER_W * WorldPower.CHARGER_EFFICIENCY);
      return new CarResult(
          car.nightRank(),
          night,
          delivered,
          (actual.needWh() - delivered) / 1000,
          count < watts.length);
    }
  }

  private static Plan plan(
      ApartmentBlock block,
      WorldScenario scenario,
      IntToDoubleFunction ghi,
      IntToDoubleFunction outdoor,
      double limit) {
    var floors = new ArrayList<Floors>();
    var valley = new ValleyPlanner();
    for (int i = 0; i < block.floorGroupsW().getFirst().size(); i++) {
      int step = i;
      var groups = new Floors(block.floorGroupsW().stream().map(group -> group.get(step)).toList());
      floors.add(groups);
      if (i >= WorldTime.NIGHT_STEP) {
        double pv = ApartmentBlock.PV_WP * 0.85 * ghi.applyAsDouble(i) / 1000;
        var load = new BlockStep(groups, ApartmentBlock.heatPumpW(outdoor.applyAsDouble(i)), pv, 0);
        valley.addForecast(i, load.connectionW(), load.baseW());
      }
    }
    return new Plan(block.seed(), List.copyOf(floors), schedule(block, scenario, valley, limit));
  }

  private static List<Booking> schedule(
      ApartmentBlock block, WorldScenario scenario, ValleyPlanner valley, double limit) {
    var random = new Random(block.seed());
    int nightCount = (int) Math.round(block.cars().size() * scenario.nightShare());
    // Include arrivals spilling past 22:00 in the forecast before placing night visits.
    var offsets = random.ints(block.cars().size(), 0, 17).toArray();
    var visits =
        block.cars().stream()
            .sorted(
                Comparator.comparing((Car car) -> car.nightRank() < nightCount)
                    .thenComparingInt(Car::departureStep)
                    .thenComparingInt(Car::nightRank))
            .toList();
    var bookings = new ArrayList<Booking>();
    for (var car : visits) {
      int offset = offsets[car.nightRank()];
      boolean night = car.nightRank() < nightCount;
      int planned =
          plannedStart(
              scenario, valley, car, car.arrivalStep(), car.departureStep(), night, offset, limit);
      bookings.add(new Booking(car, planned, night));
    }
    return List.copyOf(bookings);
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
      case STAGGERED -> car.staggeredStart(offset);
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
    int nightEnd = Math.min(departure, WorldTime.DAY_STEP) - watts.length;
    int last = Math.min(latest, nightEnd < first ? departure - watts.length : nightEnd);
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
