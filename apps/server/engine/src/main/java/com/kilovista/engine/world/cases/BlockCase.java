// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.cases;

import com.kilovista.engine.world.WorldEstate;
import com.kilovista.engine.world.WorldPower;
import com.kilovista.engine.world.WorldTime;
import com.kilovista.engine.world.district.ApartmentBlock;
import com.kilovista.engine.world.district.WorldDistrict;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.stream.IntStream;

/** Eight cars, power for four. Steps count quarters from local noon, as in WorldTime. */
public final class BlockCase {
  private static final ApartmentBlock BLOCK =
      WorldDistrict.generate(WorldEstate.DEFAULT_SEED).block();

  private static final double HOURS = WorldTime.STEP_MINUTES / 60.0;

  static final double BATTERY_WH_PER_W = HOURS * WorldPower.CHARGER_EFFICIENCY;

  private static final double EPSILON = 1e-8;

  // Synthetic cold night. Mirror package-private ApartmentBlock.heatPumpW at -4 C.
  private static final double OUTDOOR_C = -4;

  static final double HEAT_W = ApartmentBlock.PLANT_W * (18 - OUTDOOR_C) / 28;

  static final double LIMIT_W = 124_000;

  static final double FAIR_PRICE = WorldTime.ratePerKwh(WorldTime.NIGHT_STEP) * 1.25;

  private BlockCase() {}

  public enum Rule {
    FULL,
    EQUAL,
    EARLIEST,
    LEAST_SLACK
  }

  public record Visit(int id, int arrival, int departure, double needWh) {}

  // Synthetic departure quarters and battery requests in seeded night-rank order.
  static List<Visit> visits(double scale) {
    int[] departures = {68, 68, 68, 69, 69, 70, 72, 72};
    // Car 6 returned from a long trip with a depleted large battery.
    double[] kwh = {14, 14, 14, 20, 14, 49.5, 8, 16};
    return BLOCK.cars().stream()
        .map(
            car -> {
              int id = car.nightRank();
              // Three neighbours return from the same evening shift at 21:30.
              int arrival = id < 3 ? 38 : car.arrivalStep();
              return new Visit(id + 1, arrival, departures[id], kwh[id] * 1000 * scale);
            })
        .toList();
  }

  public record Step(int index, double flatsW, double heatingW, List<Double> chargersW) {
    public Step {
      chargersW = List.copyOf(chargersW);
    }

    public double connectionW() {
      return flatsW + heatingW + chargersW.stream().mapToDouble(Double::doubleValue).sum();
    }
  }

  public record Car(Visit visit, double deliveredWh, double bill) {
    public double missingWh() {
      double gap = visit.needWh() - deliveredWh;
      return gap > EPSILON ? gap : 0;
    }

    public double pricePerKwh() {
      return deliveredWh == 0 ? 0 : bill * 1000 * WorldPower.CHARGER_EFFICIENCY / deliveredWh;
    }
  }

  public record Result(
      Rule rule, int start, double limitW, List<Step> steps, List<Car> cars, double bill) {
    public Result {
      steps = List.copyOf(steps);
      cars = List.copyOf(cars);
    }

    public Step peak() {
      var peak = steps.getFirst();
      for (var step : steps) {
        if (step.connectionW() > peak.connectionW()) {
          peak = step;
        }
      }
      return peak;
    }

    public Car largestDeficit() {
      return cars.stream().max(Comparator.comparingDouble(Car::missingWh)).orElseThrow();
    }

    public long ready() {
      return cars.stream().filter(car -> car.missingWh() == 0).count();
    }

    public double highestPrice() {
      return cars.stream().mapToDouble(Car::pricePerKwh).max().orElseThrow();
    }

    public boolean connected() {
      return peak().connectionW() <= limitW + EPSILON;
    }

    public boolean fair() {
      return highestPrice() <= FAIR_PRICE + EPSILON;
    }

    public int stars() {
      return (connected() ? 1 : 0) + (ready() == cars.size() ? 1 : 0) + (fair() ? 1 : 0);
    }
  }

  public static List<Result> choices() {
    return Arrays.stream(Rule.values())
        .flatMap(
            rule ->
                IntStream.iterate(32, start -> start <= 50, start -> start + 2)
                    .mapToObj(start -> simulate(rule, start, LIMIT_W, 1)))
        .toList();
  }

  static Result simulate(Rule rule, int start, double limitW, double scale) {
    var visits = visits(scale);
    var steps = new ArrayList<Step>();
    double[] delivered = new double[visits.size()];
    double[] bills = new double[visits.size()];
    double total = 0;
    for (int i = 16; i < WorldTime.DAY_STEP; i++) {
      int index = i;
      double flats = BLOCK.floorGroupsW().stream().mapToDouble(group -> group.get(index)).sum();
      double[] watts = allocate(rule, visits, delivered, i, start, limitW - (flats + HEAT_W));
      double costPerW = HOURS * WorldTime.ratePerKwh(i) / 1000;
      for (int j = 0; j < watts.length; j++) {
        delivered[j] += watts[j] * BATTERY_WH_PER_W;
        bills[j] += watts[j] * costPerW;
      }
      var step = new Step(i, flats, HEAT_W, Arrays.stream(watts).boxed().toList());
      steps.add(step);
      total += step.connectionW() * costPerW;
    }
    var cars =
        IntStream.range(0, visits.size())
            .mapToObj(j -> new Car(visits.get(j), delivered[j], bills[j]))
            .toList();
    return new Result(rule, start, limitW, List.copyOf(steps), cars, total);
  }

  private static double[] allocate(
      Rule rule, List<Visit> visits, double[] delivered, int step, int start, double available) {
    double[] watts = new double[visits.size()];
    var active = new ArrayList<Integer>();
    for (int j = 0; j < watts.length; j++) {
      var car = visits.get(j);
      double need = car.needWh() - delivered[j];
      if (step >= Math.max(start, car.arrival()) && step < car.departure() && need > EPSILON) {
        watts[j] = Math.min(WorldPower.CHARGER_W, need / BATTERY_WH_PER_W);
        active.add(j);
      }
    }
    if (rule == Rule.LEAST_SLACK) {
      leastSlack(visits, delivered, step, active, watts, Math.max(0, available));
    } else if (rule != Rule.FULL) {
      share(rule, visits, active, watts, Math.max(0, available));
    }
    return watts;
  }

  private record Boundary(double hours, int change) {}

  // Give the least slack group power until it catches the next group or hits a cap.
  // A single common level keeps ties together even when slack converges mid-quarter.
  private static void leastSlack(
      List<Visit> visits,
      double[] delivered,
      int step,
      List<Integer> active,
      double[] watts,
      double available) {
    double[] slack = new double[watts.length];
    var events = new ArrayList<Boundary>();
    double fullWh = WorldPower.CHARGER_W * BATTERY_WH_PER_W;
    for (int j : active) {
      var car = visits.get(j);
      slack[j] = HOURS * (car.departure() - step - (car.needWh() - delivered[j]) / fullWh);
      events.add(new Boundary(slack[j], 1));
      events.add(new Boundary(slack[j] + HOURS * watts[j] / WorldPower.CHARGER_W, -1));
    }
    events.sort(Comparator.comparingDouble(Boundary::hours));
    double budget = available * HOURS / WorldPower.CHARGER_W;
    int sharing = 0;
    double level = 0;
    for (var event : events) {
      double cost = (event.hours() - level) * sharing;
      if (cost > budget) {
        level += budget / sharing;
        break;
      }
      budget -= cost;
      level = event.hours();
      sharing += event.change();
    }
    for (int j : active) {
      double fraction = Math.max(0, level - slack[j]) / HOURS;
      watts[j] = Math.min(watts[j], fraction * WorldPower.CHARGER_W);
    }
  }

  private static void share(
      Rule rule, List<Visit> visits, List<Integer> active, double[] watts, double available) {
    // Stable sort preserves car ID ties. Small requests release their unused share immediately.
    if (rule == Rule.EQUAL) {
      active.sort(Comparator.comparingDouble(j -> watts[j]));
    } else {
      active.sort(Comparator.comparingInt(j -> visits.get(j).departure()));
    }
    int left = active.size();
    double remaining = available;
    for (int j : active) {
      watts[j] = Math.min(watts[j], rule == Rule.EQUAL ? remaining / left : remaining);
      remaining -= watts[j];
      left--;
    }
  }
}
