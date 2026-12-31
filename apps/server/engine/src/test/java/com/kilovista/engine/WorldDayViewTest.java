// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;

import com.kilovista.engine.WorldDayView.Estate;
import com.kilovista.engine.world.WorldBattery;
import com.kilovista.engine.world.WorldEstate;
import com.kilovista.engine.world.WorldPower;
import com.kilovista.engine.world.WorldRun;
import com.kilovista.engine.world.WorldScenario;
import com.kilovista.engine.world.district.WorldDistrict;
import com.kilovista.engine.world.district.WorldDistrictRun;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

final class WorldDayViewTest {
  @ParameterizedTest
  @ValueSource(strings = {"SYNCHRONISED", "STAGGERED", "COORDINATED"})
  void matchesDistrictDispatch(String timers) {
    var day = WorldDayView.simulate(55, timers, 25);
    var scenario =
        new WorldScenario(
            WorldEstate.DEFAULT_SEED,
            WorldDistrict.HOUSES,
            .55,
            WorldScenario.Timers.valueOf(timers),
            .25);
    var district = WorldDistrict.generate(scenario.seed());
    var run = WorldDistrictRun.simulate(district, scenario);
    assertAll(
        "day",
        () -> assertEquals(run.cost(), day.districtCost(), "bill"),
        () -> assertEquals(run.carsReady(), day.carsReady(), "ready"),
        () ->
            assertEquals(
                run.estateA().cars().size() + run.estateB().cars().size() + run.blockCars().size(),
                day.carsTotal(),
                "cars"),
        () -> assertEquals(run.blockCost(), day.blockCost(), "block bill"),
        () ->
            assertEquals(
                run.blockCars().stream().allMatch(WorldRun.CarResult::ready),
                day.blockReady(),
                "parking"),
        () -> districtSteps(day, run),
        () -> estate(day.estateA(), district.estateA(), run.estateA()),
        () -> estate(day.estateB(), district.estateB(), run.estateB()));
  }

  private static void districtSteps(WorldDayView day, WorldDistrictRun run) {
    for (int i = 0; i < 96; i++) {
      var step = run.steps().get(i);
      var block = day.block().get(i);
      assertEquals(step.substationRatio(), day.substationRatio().get(i), .00005, "bus");
      assertEquals(step.block().connectionRatio(), block.connectionRatio(), .00005, "block");
      assertEquals(
          step.block().floorGroupsW().stream().mapToInt(w -> (int) Math.round(w)).boxed().toList(),
          block.floorGroupsW(),
          "floor groups");
      assertEquals(Math.round(step.block().pvW()), block.pvW(), "PV");
      assertEquals(Math.round(step.block().chargingW()), block.chargingW(), "EV");
      assertEquals(Math.round(step.block().heatPumpW()), block.heatPumpW(), "heat");
    }
  }

  private static void estate(Estate site, WorldEstate model, WorldRun run) {
    assertEquals(run.estateCost(), site.estateCost(), "estate bill");
    assertEquals(model.houses().size(), site.houses().size(), "houses");
    assertEquals(run.cars().size(), site.cars().size(), "cars");
    assertEquals(
        run.steps().getFirst().feederRatios().size(), site.feederRatios().size(), "feeders");
    for (int i = 0; i < run.steps().size(); i++) {
      var step = run.steps().get(i);
      assertEquals(step.transformerRatio(), site.transformerRatio().get(i), .00005, "transformer");
      for (int j = 0; j < site.feederRatios().size(); j++) {
        assertEquals(
            step.feederRatios().get(j), site.feederRatios().get(j).get(i), .00005, "feeder");
      }
    }
    for (int i = 0; i < run.cars().size(); i++) {
      var result = run.cars().get(i);
      var car = model.houses().get(result.houseId()).car().orElseThrow();
      var view = site.cars().get(i);
      assertEquals(result.houseId(), view.houseId(), "house");
      assertEquals(
          car.arrival(run.steps().getFirst().start()).toString(), view.arrival(), "arrival");
      assertEquals(
          car.departure(run.steps().getFirst().start()).toString(), view.departure(), "departure");
      assertEquals(Math.round(car.needWh()), view.needWh(), "need");
      assertEquals(Math.round(result.shortKwh() * 1000), view.shortWh(), "shortfall");
      assertEquals(result.ready(), view.ready(), "ready");
      for (int j = 0; j < run.steps().size(); j++) {
        var power = run.steps().get(j).houses().get(result.houseId()).power();
        assertEquals(Math.round(power.chargingW()), view.chargingW().get(j).longValue(), "charge");
      }
    }
    balance(site, run);
  }

  private static void balance(Estate site, WorldRun run) {
    for (var visit : site.cars()) {
      double inputWh = visit.chargingW().stream().mapToInt(Integer::intValue).sum() * 0.25;
      // Only the last charging interval is partial. Need and shortfall are rounded separately.
      assertEquals(
          (double) (visit.needWh() - visit.shortWh()),
          inputWh * WorldPower.CHARGER_EFFICIENCY,
          1.12,
          "delivered Wh");
    }
    for (int id = 0; id < site.houses().size(); id++) {
      var house = site.houses().get(id);
      assertEquals(id, house.id(), "house");
      assertEquals(run.houseCost().get(id), house.cost(), "house bill");
      var car = site.cars().stream().filter(c -> c.houseId() == house.id()).findFirst();
      for (int i = 0; i < 96; i++) {
        var power = run.steps().get(i).houses().get(id).power();
        assertEquals(Math.round(power.netW()), house.netW().get(i).longValue(), "net");
        assertEquals(Math.round(power.baseW()), house.baseW().get(i).longValue(), "base");
        assertEquals(Math.round(power.pvW()), house.pvW().get(i).longValue(), "PV");
        assertEquals(
            Math.round(power.battery().map(WorldBattery::powerW).orElse(0.0)),
            house.batteryW().get(i).longValue(),
            "battery");
        int charging = car.isPresent() ? car.orElseThrow().chargingW().get(i) : 0;
        int net = house.baseW().get(i) + charging + house.batteryW().get(i) - house.pvW().get(i);
        assertEquals(net, house.netW().get(i).doubleValue(), 2.5, "five rounded watts");
      }
    }
  }
}
