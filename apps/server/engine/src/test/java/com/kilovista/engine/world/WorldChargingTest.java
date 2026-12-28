// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.kilovista.engine.world.WorldScenario.Timers;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;

class WorldChargingTest {
  @Test
  void startsAtNightRateAndAveragesThePartialFinalInterval() {
    var car = new WorldEstate.Car(WorldTime.at(16), WorldTime.at(72), 6500, 0);
    var plan = WorldCharging.assign(car, 1);
    assertAll(
        () -> assertEquals(WorldTime.at(40), plan.start(), "Earliest overnight start"),
        () -> assertEquals(0, plan.meanAcW(WorldTime.at(39), WorldTime.at(40)), "Before 22:00"),
        () -> assertEquals(7200, plan.meanAcW(WorldTime.at(40), WorldTime.at(41)), "At 22:00"),
        () ->
            assertEquals(
                20 / (0.25 * 0.9),
                plan.meanAcW(WorldTime.at(44), WorldTime.at(45)),
                1e-9,
                "Only 20 Wh of battery energy remains in the final interval"));
  }

  @Test
  void lateArrivalUsesAvailableTimeAndCanMissTheDepartureNeed() {
    var car = new WorldEstate.Car(WorldTime.at(41), WorldTime.at(42), 6000, 0);
    var plan = WorldCharging.assign(car, 1);
    var result = WorldRun.carResult(0, plan);
    assertAll(
        () -> assertEquals(car.arrival(), plan.start(), "Late arrivals start on connection"),
        () ->
            assertEquals(
                1620, result.deliveredWh(), "Short visit supplies one full-power interval"),
        () -> assertEquals(4.38, result.shortKwh(), 1e-9, "Departure deficit in kWh"),
        () -> assertFalse(result.ready(), "The car leaves without the required energy"),
        () -> assertEquals(0, plan.meanAcW(WorldTime.at(42), WorldTime.at(43)), "After departure"));
  }

  @Test
  void staggerClampsToConnectionAndLastFeasibleQuarter() {
    var car = new WorldEstate.Car(WorldTime.at(41), WorldTime.at(50), 6500, 0);
    var plan = WorldCharging.assign(car, 1);
    var last = plan.stagger(16);
    assertAll(
        () -> assertEquals(car.arrival(), plan.stagger(0).start(), "No charging before arrival"),
        () -> assertEquals(WorldTime.at(43), plan.stagger(3).start(), "Keep feasible draw"),
        () -> assertEquals(WorldTime.at(45), last.start(), "Five quarters are needed for 6500 Wh"),
        () ->
            assertTrue(WorldRun.carResult(0, last).ready(), "Latest grid start still meets need"));
  }

  @Test
  void equalValleysUseEarliestStartInDepartureThenHouseOrder() {
    var houses = List.of(house(0, 18, 75, 6500), house(1, 18, 72, 6500), house(2, 18, 72, 6500));
    var schedule = new WorldSchedule(houses, 3, new WorldScenario(1, 3, 1, Timers.COORDINATED, 0));
    var starts = schedule.finalPlans().stream().map(plan -> plan.orElseThrow().start()).toList();
    assertEquals(
        List.of(WorldTime.at(50), WorldTime.at(40), WorldTime.at(45)),
        starts,
        "Each five-step block follows the previous partial final quarter");
  }

  @Test
  void avoidsArrivalChargingAndChecksTheWholeContiguousBlock() {
    var houses = List.of(house(0, 18, 45, 3240), house(1, 39, 44, 3240));
    var schedule =
        new WorldSchedule(houses, 1, new WorldScenario(1, 2, 0.5, Timers.COORDINATED, 0));
    assertAll(
        () -> assertEquals(7200, schedule.chargingW(1, 40), "Arrival car continues after 22:00"),
        () -> assertEquals(0, schedule.chargingW(0, 40), "Wait for the valley"),
        () -> assertEquals(7200, schedule.chargingW(0, 41), "First free interval"),
        () -> assertEquals(7200, schedule.chargingW(0, 42), "Continue until need is met"),
        () -> assertEquals(0, schedule.chargingW(0, 43), "No extra charging"));
  }

  @Test
  void scoresApparentPowerIncludingBaseReactiveLoadAndSolar() {
    var base = new ArrayList<>(Collections.nCopies(96, 0.0));
    var pv = new ArrayList<>(Collections.nCopies(96, 0.0));
    base.set(40, 7200.0);
    pv.set(40, 7200.0);
    base.set(41, 100.0);
    base.set(42, 1000.0);
    pv.set(42, 1000.0);
    var car = new WorldEstate.Car(WorldTime.at(18), WorldTime.at(43), 1620, 0);
    var house = new WorldEstate.House(0, 0, 0, 0, base, pv, Optional.of(car), 7200);
    var plan = coordinated(house);
    assertEquals(WorldTime.at(42), plan.start(), "PV offsets watts but leaves reactive demand");
  }

  @Test
  void prefersAnExactNightFitAndOnlyExtendsTheLateCarsWindow() {
    var base = new ArrayList<>(Collections.nCopies(96, 0.0));
    base.set(70, 3000.0);
    var exact = new WorldEstate.Car(WorldTime.at(70), WorldTime.at(76), 3240, 0);
    var first =
        new WorldEstate.House(
            0, 0, 0, 0, base, Collections.nCopies(96, 0.0), Optional.of(exact), 0);
    var late = house(1, 71, 76, 3240);
    var scenario = new WorldScenario(1, 2, 1, Timers.COORDINATED, 0);
    var schedule = new WorldSchedule(List.of(first, late), 2, scenario);
    var plans = schedule.finalPlans();
    var fallback = plans.get(1).orElseThrow();
    assertAll(
        () ->
            assertEquals(
                WorldTime.at(70),
                plans.getFirst().orElseThrow().start(),
                "Finish at 06:00 even when a lower valley follows"),
        () -> assertEquals(1, schedule.dayRateFallbacks(), "Count cars, not day intervals"),
        () ->
            assertEquals(
                WorldTime.at(72), fallback.start(), "Avoid the first car in the full window"),
        () -> assertFalse(fallback.forced(), "A day-rate fallback can still meet departure"),
        () -> assertTrue(WorldRun.carResult(1, fallback).ready(), "Both quarters fit"));
  }

  @Test
  void onlyAnInfeasibleWindowForcesAStart() {
    var exact = coordinated(house(0, 41, 46, 6500));
    var shortVisit = coordinated(house(0, 41, 45, 6500));
    var result = WorldRun.carResult(0, shortVisit);
    assertAll(
        () -> assertFalse(exact.forced(), "A single feasible start still fits"),
        () -> assertEquals(WorldTime.at(41), shortVisit.start(), "Start at late arrival"),
        () -> assertTrue(result.forced(), "Four quarters cannot deliver the required charge"),
        () -> assertFalse(result.ready(), "Deadline missed"),
        () -> assertEquals(0.02, result.shortKwh(), 1e-9, "Remaining kWh at departure"));
  }

  private static WorldCharging coordinated(WorldEstate.House house) {
    var scenario = new WorldScenario(1, 1, 1, Timers.COORDINATED, 0);
    return new WorldSchedule(List.of(house), 1, scenario).finalPlans().getFirst().orElseThrow();
  }

  private static WorldEstate.House house(int id, int arrival, int departure, double needWh) {
    var car = new WorldEstate.Car(WorldTime.at(arrival), WorldTime.at(departure), needWh, id);
    var zero = Collections.nCopies(WorldTime.STEPS, 0.0);
    return new WorldEstate.House(id, 0, 0, 0, zero, zero, Optional.of(car), 0);
  }
}
