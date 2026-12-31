// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.OptionalDouble;
import java.util.stream.IntStream;

/** One day of interval-mean readings in estate house and feeder order. */
public record WorldRun(
    WorldScenario scenario,
    List<Step> steps,
    List<CarResult> cars,
    int dayRateFallbacks,
    Peak eveningPeak,
    Peak nightPeak,
    List<Double> houseCost,
    double estateCost) {
  static final List<Double> NIGHT_SHARES = List.of(0.0, 0.25, 0.5, 0.75, 1.0);

  public WorldRun {
    steps = List.copyOf(steps);
    cars = List.copyOf(cars);
    houseCost = List.copyOf(houseCost);
  }

  public static WorldRun simulate(WorldEstate estate, double nightShare) {
    if (!NIGHT_SHARES.contains(nightShare)) {
      throw new IllegalArgumentException(
          "Expected a night share in quarter increments from 0 to 1");
    }
    var scenario =
        new WorldScenario(
            estate.seed(),
            estate.houses().size(),
            nightShare,
            WorldScenario.Timers.SYNCHRONISED,
            0);
    return simulate(estate, scenario);
  }

  public double nightShare() {
    return scenario.nightShare();
  }

  public static WorldRun simulate(WorldScenario scenario) {
    return simulate(WorldEstate.generate(scenario.seed(), scenario.houseCount()), scenario);
  }

  public static WorldRun simulate(WorldEstate estate, WorldScenario scenario) {
    return simulate(estate, scenario, Season.AUTUMN);
  }

  public static WorldRun simulate(WorldEstate estate, WorldScenario scenario, Season season) {
    var houses = estate.houses();
    var schedule = new WorldSchedule(houses, estate.nightCarCount(scenario.nightShare()), scenario);
    return run(estate, scenario, schedule, season.start());
  }

  public WorldRun replay(WorldEstate estate, Season season, WorldDay day) {
    return run(estate, scenario, new WorldSchedule(estate, this, day), season.start());
  }

  private static WorldRun run(
      WorldEstate estate, WorldScenario scenario, WorldSchedule schedule, Instant start) {
    var houses = estate.houses();
    var batteries =
        houses.stream()
            .map(
                house ->
                    estate.hasBattery(house.id(), scenario.batteryShare())
                        ? OptionalDouble.of(WorldBattery.INITIAL_WH)
                        : OptionalDouble.empty())
            .toList();
    var grid =
        new RadialGrid(
            estate.feederCount(),
            houses.stream().map(WorldEstate.House::feeder).toList(),
            WorldEstate.TRANSFORMER_KVA * 1000.0);
    var steps = new ArrayList<Step>(WorldTime.STEPS);
    for (int step = 0; step < WorldTime.STEPS; step++) {
      var reading = readStep(houses, schedule::chargingW, batteries, grid, step, start);
      batteries = reading.endSocWh();
      steps.add(reading);
    }
    return settle(scenario, steps, carResults(schedule.finalPlans()), schedule.dayRateFallbacks());
  }

  @FunctionalInterface
  public interface NightCharging {
    double chargingW(int house, int step);
  }

  /** Settle moved blocks against the new PV overlap. Battery state can change through noon. */
  public WorldRun rescheduleNight(WorldEstate estate, int kva, NightCharging night) {
    var houses = estate.houses();
    var grid =
        new RadialGrid(
            estate.feederCount(),
            houses.stream().map(WorldEstate.House::feeder).toList(),
            kva * 1000.0);
    var updated = new ArrayList<>(steps);
    var batteries = steps.get(WorldTime.NIGHT_STEP - 1).endSocWh();
    int end = scenario.batteryShare() == 0 ? WorldTime.DAY_STEP : WorldTime.STEPS;
    NightCharging original =
        (house, step) -> steps.get(step).houses().get(house).power().chargingW();
    for (int step = WorldTime.NIGHT_STEP; step < end; step++) {
      var plan = step < WorldTime.DAY_STEP ? night : original;
      var reading = readStep(houses, plan, batteries, grid, step, steps.getFirst().start());
      updated.set(step, reading);
      batteries = reading.endSocWh();
    }
    return settle(scenario, updated, cars, dayRateFallbacks);
  }

  private static WorldRun settle(
      WorldScenario scenario, List<Step> steps, List<CarResult> cars, int fallbacks) {
    var costs = new double[steps.getFirst().houses().size()];
    for (int step = 0; step < steps.size(); step++) {
      bill(costs, steps.get(step).houses(), WorldTime.ratePerKwh(step));
    }
    var houseCosts = IntStream.range(0, costs.length).mapToObj(index -> costs[index]).toList();
    return new WorldRun(
        scenario,
        steps,
        cars,
        fallbacks,
        peak(steps.subList(0, WorldTime.NIGHT_STEP)),
        peak(steps.subList(WorldTime.NIGHT_STEP, steps.size())),
        houseCosts,
        houseCosts.stream().mapToDouble(Double::doubleValue).sum());
  }

  private static Step readStep(
      List<WorldEstate.House> houses,
      NightCharging schedule,
      List<OptionalDouble> batteries,
      RadialGrid grid,
      int step,
      Instant start) {
    var at = start.plusSeconds((long) step * WorldTime.STEP_SECONDS);
    var powers = new ArrayList<HousePower>(houses.size());
    for (var house : houses) {
      double baseW = house.baseW().get(step);
      double pvW = house.pvW().get(step);
      double chargeW = schedule.chargingW(house.id(), step);
      var stored = batteries.get(house.id());
      var battery =
          stored.isPresent()
              ? Optional.of(
                  WorldBattery.dispatch(
                      stored.getAsDouble(), baseW + house.heatPumpW(step) + chargeW - pvW, step))
              : Optional.<WorldBattery>empty();
      powers.add(new HousePower(baseW, pvW, chargeW, battery, house.heatPumpW(step)));
    }
    var reading =
        grid.solve(
            powers.stream().map(HousePower::netW).toList(),
            powers.stream().map(HousePower::baseW).toList());
    var houseReadings =
        IntStream.range(0, houses.size())
            .mapToObj(
                index -> new HouseReading(powers.get(index), reading.serviceRatios().get(index)))
            .toList();
    return new Step(
        at,
        reading.transformerRatio(),
        reading.transformerW(),
        reading.feederRatios(),
        houseReadings);
  }

  private static void bill(double[] costs, List<HouseReading> houses, double rate) {
    for (int index = 0; index < houses.size(); index++) {
      costs[index] += meterCost(houses.get(index).power().netW(), rate);
    }
  }

  /** Household settlement for one interval. Export earns no payment. */
  public static double meterCost(double netW, double rate) {
    return Math.max(0, netW) * WorldTime.STEP_HOURS / 1000 * rate;
  }

  private static List<CarResult> carResults(List<Optional<WorldCharging>> plans) {
    var results = new ArrayList<CarResult>();
    for (int index = 0; index < plans.size(); index++) {
      var plan = plans.get(index);
      if (plan.isPresent()) {
        results.add(carResult(index, plan.orElseThrow()));
      }
    }
    return results;
  }

  static CarResult carResult(int houseId, WorldCharging plan) {
    double deliveredWh = plan.deliveredWh(plan.car().departureStep());
    return new CarResult(
        houseId,
        plan.policy() == WorldCharging.Policy.NIGHT_START,
        deliveredWh,
        (plan.car().needWh() - deliveredWh) / 1000,
        plan.forced());
  }

  private static Peak peak(List<Step> steps) {
    var step =
        steps.stream()
            .max(
                Comparator.comparingDouble(Step::transformerRatio)
                    .thenComparing(Step::start, Comparator.reverseOrder()))
            .orElseThrow();
    return new Peak(step.start(), step.transformerRatio());
  }

  public record Step(
      Instant start,
      double transformerRatio,
      double transformerW,
      List<Double> feederRatios,
      List<HouseReading> houses) {
    public Step {
      feederRatios = List.copyOf(feederRatios);
      houses = List.copyOf(houses);
    }

    public List<OptionalDouble> endSocWh() {
      return houses.stream().map(house -> house.power().endSocWh()).toList();
    }
  }

  public record HouseReading(HousePower power, double serviceRatio) {}

  public record HousePower(
      double baseW,
      double pvW,
      double chargingW,
      Optional<WorldBattery> battery,
      double heatPumpW) {
    public double netW() {
      return baseW + heatPumpW + chargingW - pvW + battery.map(WorldBattery::powerW).orElse(0.0);
    }

    OptionalDouble endSocWh() {
      return battery.isPresent()
          ? OptionalDouble.of(battery.orElseThrow().endWh())
          : OptionalDouble.empty();
    }
  }

  public record CarResult(
      int houseId, boolean nightStart, double deliveredWh, double shortKwh, boolean forced) {
    public boolean ready() {
      return shortKwh == 0;
    }
  }

  public record Peak(Instant start, double ratio) {}
}
