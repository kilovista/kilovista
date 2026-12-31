// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine;

import com.kilovista.engine.world.WorldBattery;
import com.kilovista.engine.world.WorldEstate;
import com.kilovista.engine.world.WorldRun;
import com.kilovista.engine.world.WorldScenario;
import com.kilovista.engine.world.WorldTime;
import com.kilovista.engine.world.district.WorldDistrict;
import com.kilovista.engine.world.district.WorldDistrictRun;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.function.Supplier;
import java.util.function.ToDoubleFunction;
import java.util.stream.IntStream;

/** Free play uses district dispatch at every zoom level. */
public record WorldDayView(
    String start,
    String timeZone,
    int stepMinutes,
    List<Double> substationRatio,
    Estate estateA,
    Estate estateB,
    List<Block> block,
    int carsTotal,
    long carsReady,
    boolean blockReady,
    double blockCost,
    double districtCost) {
  public WorldDayView {
    substationRatio = List.copyOf(substationRatio);
    block = List.copyOf(block);
  }

  public record Estate(
      List<Double> transformerRatio,
      List<List<Double>> feederRatios,
      List<House> houses,
      List<Car> cars,
      double estateCost) {
    public Estate {
      transformerRatio = List.copyOf(transformerRatio);
      feederRatios = feederRatios.stream().map(List::copyOf).toList();
      houses = List.copyOf(houses);
      cars = List.copyOf(cars);
    }
  }

  public record House(
      int id,
      int feeder,
      int x,
      int y,
      boolean hasPv,
      List<Integer> baseW,
      List<Integer> pvW,
      List<Integer> batteryW,
      List<Integer> netW,
      double cost) {
    public House {
      baseW = List.copyOf(baseW);
      pvW = List.copyOf(pvW);
      batteryW = List.copyOf(batteryW);
      netW = List.copyOf(netW);
    }
  }

  public record Car(
      int houseId,
      String arrival,
      String departure,
      long needWh,
      long shortWh,
      boolean ready,
      List<Integer> chargingW) {
    public Car {
      chargingW = List.copyOf(chargingW);
    }
  }

  public record Block(
      List<Integer> floorGroupsW, int heatPumpW, int pvW, int chargingW, double connectionRatio) {
    public Block {
      floorGroupsW = List.copyOf(floorGroupsW);
    }
  }

  public static WorldDayView simulate(int night, String timers, int battery) {
    return prepare(night, timers, battery).get();
  }

  public static Supplier<WorldDayView> prepare(int night, String timers, int battery) {
    var scenario =
        new WorldScenario(
            WorldEstate.DEFAULT_SEED,
            WorldDistrict.HOUSES,
            night / 100.0,
            WorldScenario.Timers.valueOf(timers.toUpperCase(Locale.ROOT)),
            battery / 100.0);
    return () -> simulate(scenario);
  }

  private static WorldDayView simulate(WorldScenario scenario) {
    var district = WorldDistrict.generate(scenario.seed());
    var run = WorldDistrictRun.simulate(district, scenario);
    return new WorldDayView(
        run.steps().getFirst().start().toString(),
        WorldTime.ZONE.getId(),
        WorldTime.STEP_MINUTES,
        ratios(run.steps(), WorldDistrictRun.Step::substationRatio),
        estate(district.estateA(), run.estateA()),
        estate(district.estateB(), run.estateB()),
        run.steps().stream().map(step -> block(step.block())).toList(),
        run.estateA().cars().size() + run.estateB().cars().size() + run.blockCars().size(),
        run.carsReady(),
        run.blockCars().stream().allMatch(WorldRun.CarResult::ready),
        run.blockCost(),
        run.cost());
  }

  private static Block block(WorldDistrictRun.BlockStep step) {
    return new Block(
        step.floorGroupsW().stream().map(WorldDayView::watts).toList(),
        watts(step.heatPumpW()),
        watts(step.pvW()),
        watts(step.chargingW()),
        ratio(step.connectionRatio()));
  }

  private static Estate estate(WorldEstate site, WorldRun run) {
    var feeders =
        IntStream.range(0, run.steps().getFirst().feederRatios().size())
            .mapToObj(i -> ratios(run.steps(), step -> step.feederRatios().get(i)))
            .toList();
    var houses = new ArrayList<House>();
    for (var house : site.houses()) {
      int id = house.id();
      houses.add(
          new House(
              id,
              house.feeder(),
              house.x(),
              house.y(),
              house.hasPv(),
              series(run, id, WorldRun.HousePower::baseW),
              series(run, id, WorldRun.HousePower::pvW),
              series(run, id, p -> p.battery().map(WorldBattery::powerW).orElse(0.0)),
              series(run, id, WorldRun.HousePower::netW),
              run.houseCost().get(id)));
    }
    var cars = new ArrayList<Car>();
    for (var result : run.cars()) {
      int id = result.houseId();
      var car = site.houses().get(id).car().orElseThrow();
      cars.add(
          new Car(
              id,
              car.arrival(run.steps().getFirst().start()).toString(),
              car.departure(run.steps().getFirst().start()).toString(),
              Math.round(car.needWh()),
              Math.round(car.needWh() - result.deliveredWh()),
              result.ready(),
              series(run, id, WorldRun.HousePower::chargingW)));
    }
    return new Estate(
        ratios(run.steps(), WorldRun.Step::transformerRatio),
        feeders,
        List.copyOf(houses),
        List.copyOf(cars),
        run.estateCost());
  }

  private static List<Integer> series(
      WorldRun run, int id, ToDoubleFunction<WorldRun.HousePower> read) {
    return run.steps().stream()
        .map(step -> watts(read.applyAsDouble(step.houses().get(id).power())))
        .toList();
  }

  private static int watts(double value) {
    return Math.toIntExact(Math.round(value));
  }

  private static <T> List<Double> ratios(List<T> steps, ToDoubleFunction<T> read) {
    return steps.stream().map(step -> ratio(read.applyAsDouble(step))).toList();
  }

  private static double ratio(double value) {
    return Math.round(value * 10_000) / 10_000.0;
  }
}
