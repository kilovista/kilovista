// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.kilovista.engine.RandomCases;
import com.kilovista.engine.RandomCases.IntRange;
import com.kilovista.engine.world.WorldPower;
import com.kilovista.engine.world.WorldRun;
import com.kilovista.engine.world.WorldScenario;
import com.kilovista.engine.world.WorldScenario.Timers;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

class WorldDistrictTest {
  private static final double TOLERANCE_W = 0.01;

  @Test
  void deterministicReplay() {
    var run = simulate(WorldDistrict.generate(2026), 0.5, Timers.COORDINATED, 0.5);
    assertEquals(run, WorldDistrictRun.simulate(run.scenario()), "Deterministic replay");
  }

  @Test
  void nestedSelections() {
    var district = WorldDistrict.generate(2026);
    var half = simulate(district, 0.5, Timers.COORDINATED, 0.5);
    var full = simulate(district, 1, Timers.COORDINATED, 1);
    assertSelection(half, full);
  }

  @Test
  void referenceGeometry() {
    var district = WorldDistrict.generate(2026);
    assertAll(
        () -> assertEquals(80, district.estateA().houses().size(), "A houses"),
        () -> assertEquals(60, district.estateB().houses().size(), "B houses"),
        () -> assertEquals(8, district.block().cars().size(), "Parking bays"));
  }

  private static void assertSelection(WorldDistrictRun half, WorldDistrictRun full) {
    nested(half.estateA().cars(), full.estateA().cars());
    nested(half.estateB().cars(), full.estateB().cars());
    nested(half.blockCars(), full.blockCars());
    assertTrue(
        batteries(full.estateA()).containsAll(batteries(half.estateA())), "Nested batteries A");
    assertTrue(
        batteries(full.estateB()).containsAll(batteries(half.estateB())), "Nested batteries B");
    var local = WorldRun.simulate(full.estateA().scenario());
    assertNotEquals(local.steps(), full.estateA().steps(), "Substation moves local visits");
    assertEquals(local.cars(), full.estateA().cars(), "Departure energy unchanged");
    assertEquals(4, full.steps().getFirst().estateA().feederRatios().size(), "A feeders");
    assertEquals(3, full.steps().getFirst().estateB().feederRatios().size(), "B feeders");
  }

  private static Set<Integer> batteries(WorldRun run) {
    var soc = run.steps().getLast().endSocWh();
    return IntStream.range(0, soc.size())
        .filter(i -> soc.get(i).isPresent())
        .boxed()
        .collect(Collectors.toSet());
  }

  private static void nested(List<WorldRun.CarResult> half, List<WorldRun.CarResult> full) {
    var selected = half.stream().filter(WorldRun.CarResult::nightStart).toList();
    assertEquals(full.size() / 2, selected.size(), "Night cohort size");
    assertTrue(full.containsAll(selected), "Nested cars");
  }

  @RandomCases(tries = 30, seed = 2026110714L)
  void coordinatedPeakAndBalance(
      long seed,
      @IntRange(min = 0, max = 20) int ticks,
      @IntRange(min = 0, max = 4) int batteries) {
    var district = WorldDistrict.generate(seed);
    var sync = simulate(district, ticks / 20.0, Timers.SYNCHRONISED, batteries / 4.0);
    var run = simulate(district, ticks / 20.0, Timers.COORDINATED, batteries / 4.0);
    assertTrue(peak(run) <= peak(sync), "Coordination cannot raise the district peak");
    verifyDeliveredEnergy(run.estateA());
    verifyDeliveredEnergy(run.estateB());
    assertEquals(92, run.carsReady(), "All cars ready");
    assertEquals(sync.cost(), run.cost(), 1e-8, "Same night tariff");
    assertEquals(96, run.steps().size(), "Quarter hours");
    for (var step : run.steps()) {
      balance(step);
    }
    double charged = run.steps().stream().mapToDouble(s -> s.block().chargingW()).sum();
    double needs = district.block().cars().stream().mapToDouble(car -> car.needWh()).sum();
    assertEquals(needs, charged * 0.25 * 0.9, 0.01, "Parking energy Wh");
  }

  private static void verifyDeliveredEnergy(WorldRun estate) {
    for (var car : estate.cars()) {
      double watts =
          estate.steps().stream()
              .mapToDouble(step -> step.houses().get(car.houseId()).power().chargingW())
              .sum();
      assertEquals(car.deliveredWh(), watts * 0.25 * 0.9, 0.01, "Metered energy after dispatch");
    }
  }

  private static WorldDistrictRun simulate(
      WorldDistrict district, double night, Timers timers, double batteries) {
    return WorldDistrictRun.simulate(
        district,
        new WorldScenario(district.seed(), WorldDistrict.HOUSES, night, timers, batteries));
  }

  private static double peak(WorldDistrictRun run) {
    return run.steps().stream()
        .mapToDouble(WorldDistrictRun.Step::substationRatio)
        .max()
        .orElseThrow();
  }

  private static void balance(WorldDistrictRun.Step step) {
    assertEquals(step.start(), step.estateA().start(), "A clock");
    assertEquals(step.start(), step.estateB().start(), "B clock");
    var c = step.block();
    assertEquals(3, c.floorGroupsW().size(), "Floor groups");
    assertEquals(120_000 * 8.0 / 28, c.heatPumpW(), TOLERANCE_W, "Held 10 C ambient");
    assertTrue(c.chargingW() <= 8 * 7200 + TOLERANCE_W, "Parking capacity");
    double flats = c.floorGroupsW().stream().mapToDouble(Double::doubleValue).sum();
    assertEquals(
        flats + c.heatPumpW() - c.pvW() + c.chargingW(), c.connectionW(), TOLERANCE_W, "Block W");
    double base =
        flats + verifyEstate(step.estateA(), 400_000) + verifyEstate(step.estateB(), 300_000);
    double net = step.estateA().transformerW() + step.estateB().transformerW() + c.connectionW();
    assertEquals(net, step.substationW(), TOLERANCE_W, "Substation W");
    assertEquals(
        WorldPower.transformerVa(net, base),
        step.substationRatio() * 772_000,
        TOLERANCE_W,
        "Substation VA");
  }

  private static double verifyEstate(WorldRun.Step step, double va) {
    double net = step.houses().stream().mapToDouble(h -> h.power().netW()).sum();
    double base = step.houses().stream().mapToDouble(h -> h.power().baseW()).sum();
    assertEquals(net, step.transformerW(), TOLERANCE_W, "Transformer W");
    assertEquals(
        WorldPower.transformerVa(net, base),
        step.transformerRatio() * va,
        TOLERANCE_W,
        "Transformer VA");
    return base;
  }
}
