// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.kilovista.engine.RandomCases;
import com.kilovista.engine.RandomCases.IntRange;
import com.kilovista.engine.world.WorldScenario.Timers;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

@SuppressWarnings("PMD.TestClassWithoutTestCases")
class WorldRunPropertyTest {
  private static final double WH_TOLERANCE = 0.01;

  private static final double HOURS = 0.25;

  private static final double EFFICIENCY = 0.9;

  @RandomCases(tries = 30, seed = 2026110703L)
  void energyPolicyAndBundleInvariants(long seed, @IntRange(min = 10, max = 120) int houseCount) {
    var estate = WorldEstate.generate(seed, houseCount);
    var runs = WorldPreviewOffline.runs(estate);
    for (var run : runs) {
      verifyRun(estate, run);
    }
    verifyShareRelationships(runs);
    var replay = WorldEstate.generate(seed, houseCount);
    assertArrayEquals(
        bundleBytes(estate, runs),
        bundleBytes(replay, WorldPreviewOffline.runs(replay)),
        "Same seed and house count must produce identical UTF-8 bundles");
  }

  @RandomCases(tries = 40, seed = 2026110704L)
  void leversPreserveEnergyAndLimitPeaks(
      long seed,
      @IntRange(min = 10, max = 120) int houseCount,
      @IntRange(min = 0, max = 20) int night,
      @IntRange(min = 0, max = 4) int batteries,
      Timers timers) {
    var estate = WorldEstate.generate(seed, houseCount);
    double share = night / 20.0;
    var baseline =
        WorldRun.simulate(
            new WorldScenario(seed, houseCount, share, Timers.SYNCHRONISED, batteries / 4.0));
    verifyRun(estate, baseline);
    var staggered = withTimers(baseline, Timers.STAGGERED);
    var coordinated = withTimers(baseline, Timers.COORDINATED);
    verifyNightCost(baseline, coordinated);
    for (var run : List.of(staggered, coordinated)) {
      verifyRun(estate, run);
      assertTrue(run.nightPeak().ratio() <= baseline.nightPeak().ratio(), "Night peak");
      assertEquals(baseline.eveningPeak(), run.eveningPeak(), "Timers only affect night cars");
      assertEquals(nightIds(baseline), nightIds(run), "Timers keep the same cars");
      assertEquals(run, WorldRun.simulate(run.scenario()), "Repeatable schedule and storage");
    }
    verifyBatteryShares(estate, share, timers);
  }

  @RandomCases(tries = 100, seed = 2026110705L)
  void allNightCarsCanFillValleys(long seed, @IntRange(min = 10, max = 120) int houseCount) {
    var baseline =
        WorldRun.simulate(new WorldScenario(seed, houseCount, 1, Timers.SYNCHRONISED, 0));
    var coordinated = withTimers(baseline, Timers.COORDINATED);
    verifyNightCost(baseline, coordinated);
    assertEquals(0, coordinated.dayRateFallbacks(), "Generated visits fit before 06:00");
    assertTrue(coordinated.nightPeak().ratio() <= baseline.nightPeak().ratio(), "Night peak");
    assertTrue(
        coordinated.cars().stream().allMatch(car -> car.ready() && !car.forced()),
        "Generated overnight windows always fit");
  }

  private static WorldRun withTimers(WorldRun baseline, Timers timers) {
    var input = baseline.scenario();
    return WorldRun.simulate(
        new WorldScenario(
            input.seed(), input.houseCount(), input.nightShare(), timers, input.batteryShare()));
  }

  private static void verifyNightCost(WorldRun baseline, WorldRun coordinated) {
    double premium = 0;
    int fallbacks = 0;
    for (int id : nightIds(coordinated)) {
      double dayKwh = dayChargeKwh(coordinated, id);
      if (dayKwh > 0) {
        fallbacks++;
        premium += (dayKwh - dayChargeKwh(baseline, id)) * (1.20 - 0.60);
      }
    }
    assertEquals(fallbacks, coordinated.dayRateFallbacks(), "Night cars using the day rate");
    assertTrue(
        coordinated.estateCost() <= baseline.estateCost() + premium + 1e-9,
        "Only extra day-rate charging can increase the estate bill");
    if (fallbacks == 0) {
      assertEquals(
          baseline.estateCost(),
          coordinated.estateCost(),
          1e-9,
          "Valley filling within the night rate preserves the bill");
    }
  }

  private static double dayChargeKwh(WorldRun run, int id) {
    return run.steps().stream()
            .skip(72)
            .mapToDouble(step -> step.houses().get(id).power().chargingW())
            .sum()
        * HOURS
        / 1000;
  }

  private static void verifyBatteryShares(WorldEstate estate, double night, Timers timers) {
    int count = estate.houses().size();
    long pvCount = estate.houses().stream().filter(WorldEstate.House::hasPv).count();
    Set<Integer> previous = Set.of();
    double previousPeak = Double.POSITIVE_INFINITY;
    for (int quarter = 0; quarter <= 4; quarter++) {
      var scenario = new WorldScenario(estate.seed(), count, night, timers, quarter / 4.0);
      var run = WorldRun.simulate(scenario);
      var terminal = run.steps().getLast().endSocWh();
      var installed =
          estate.houses().stream()
              .map(WorldEstate.House::id)
              .filter(id -> terminal.get(id).isPresent())
              .collect(Collectors.toUnmodifiableSet());
      long withPv =
          installed.stream().map(estate.houses()::get).filter(WorldEstate.House::hasPv).count();
      assertTrue(installed.containsAll(previous), "Battery selections are nested");
      previous = installed;
      assertEquals(Math.round(count * scenario.batteryShare()), installed.size(), "Batteries");
      assertEquals(Math.min(pvCount, installed.size()), withPv, "PV houses take priority");
      assertTrue(run.eveningPeak().ratio() <= previousPeak, "Storage cannot raise evening peak");
      previousPeak = run.eveningPeak().ratio();
    }
  }

  private static byte[] bundleBytes(WorldEstate estate, List<WorldRun> runs) {
    return WorldPreviewOffline.bundle(estate, runs).getBytes(StandardCharsets.UTF_8);
  }

  private static void verifyRun(WorldEstate estate, WorldRun run) {
    assertEquals(96, run.steps().size(), "One reading for each quarter-hour");
    assertEquals(
        estate.houses().stream().filter(house -> house.car().isPresent()).count(),
        run.cars().size(),
        "Each car has a departure record");
    var terminal = run.steps().getLast().endSocWh();
    for (var house : estate.houses()) {
      verifyHouse(run, house, terminal.get(house.id()).isPresent());
      assertEquals(
          run.steps().getLast().houses().get(house.id()).power().endSocWh(),
          terminal.get(house.id()),
          "Terminal state in house order");
    }
    for (var car : run.cars()) {
      verifyCar(estate.houses().get(car.houseId()), run, car);
    }
    double summedCosts = run.houseCost().stream().mapToDouble(Double::doubleValue).sum();
    assertEquals(summedCosts, run.estateCost(), 1e-9, "Estate cost is the sum of house bills");
  }

  private static void verifyHouse(WorldRun run, WorldEstate.House house, boolean installed) {
    double storedWh = 1000;
    double cost = 0;
    for (int index = 0; index < run.steps().size(); index++) {
      var step = run.steps().get(index);
      var reading = step.houses().get(house.id());
      var power = reading.power();
      double baseW = house.baseW().get(index);
      double pvW = house.pvW().get(index);
      assertEquals(installed, power.battery().isPresent(), "Same battery throughout the day");
      double demandW = baseW + power.chargingW() - pvW;
      double batteryW = power.battery().map(WorldBattery::powerW).orElse(0.0);
      assertEquals((demandW + batteryW) * HOURS, power.netW() * HOURS, WH_TOLERANCE, "AC Wh");
      if (power.battery().isPresent()) {
        storedWh = verifyStorage(power.battery().orElseThrow(), storedWh, demandW, index);
      }
      double baseVar = baseW * Math.tan(Math.acos(0.95));
      double serviceRatio = Math.hypot(power.netW(), baseVar) / (3 * 230 * 16);
      assertEquals(serviceRatio, reading.serviceRatio(), 1e-12, "Service loading by house ID");
      int hour = step.start().atZone(WorldTime.ZONE).getHour();
      double rate = hour >= 22 || hour < 6 ? 0.60 : 1.20;
      cost += Math.max(power.netW(), 0) * HOURS * rate / 1000;
    }
    assertEquals(cost, run.houseCost().get(house.id()), 1e-9, "Bill local-time imports only");
  }

  private static double verifyStorage(
      WorldBattery battery, double storedWh, double demandW, int step) {
    double power = battery.powerW();
    assertEquals(storedWh, battery.startWh(), WH_TOLERANCE, "Continuous state of charge");
    assertTrue(Math.abs(power) <= 2500, "Inverter rating");
    assertTrue(battery.endWh() >= 0 && battery.endWh() <= 5000, "Usable capacity");
    if (power > 0) {
      assertTrue(power <= -demandW, "Charge only from PV surplus");
    } else if (power < 0) {
      assertTrue(step >= 16 && step < 40, "Discharge only from 16:00 to 22:00");
      assertTrue(-power <= demandW, "Discharge only to local demand");
    }
    double factor = power > 0 ? Math.sqrt(0.9) : 1 / Math.sqrt(0.9);
    double expected = storedWh + HOURS * power * factor;
    assertEquals(expected, battery.endWh(), WH_TOLERANCE, "Stored Wh after conversion losses");
    return expected;
  }

  private static void verifyCar(WorldEstate.House house, WorldRun run, WorldRun.CarResult result) {
    var car = house.car().orElseThrow();
    double deliveredWh =
        run.steps().stream()
                .mapToDouble(step -> step.houses().get(house.id()).power().chargingW())
                .sum()
            * HOURS
            * EFFICIENCY;
    assertEquals(result.deliveredWh(), deliveredWh, WH_TOLERANCE, "AC energy after charge losses");
    assertEquals(car.needWh(), deliveredWh + result.shortKwh() * 1000, WH_TOLERANCE, "Shortfall");
    assertTrue(result.ready() || result.shortKwh() > 0, "Unready cars report a deficit");
    assertTrue(deliveredWh <= car.needWh() + WH_TOLERANCE, "Charging stops at battery need");
    assertEquals(
        Math.abs(deliveredWh - car.needWh()) < WH_TOLERANCE,
        result.ready(),
        "Departure readiness agrees with delivered battery energy");
  }

  private static void verifyShareRelationships(List<WorldRun> runs) {
    var baseline = totals(runs.getFirst());
    Set<Integer> previousNight = Set.of();
    double previousDeliveredWh = 0;
    for (var run : runs) {
      var night = nightIds(run);
      assertTrue(night.containsAll(previousNight), "Night-start selections must be nested");
      assertEquals(
          Math.round(run.nightShare() * run.cars().size()),
          night.size(),
          "The requested share is rounded to the nearest car");
      var totals = totals(run);
      assertEquals(baseline, totals, "Base and PV energy are independent of charging share");
      double deliveredWh = run.cars().stream().mapToDouble(WorldRun.CarResult::deliveredWh).sum();
      assertTrue(
          deliveredWh + WH_TOLERANCE >= previousDeliveredWh,
          "Increasing the share never reduces delivered battery energy");
      previousNight = night;
      previousDeliveredWh = deliveredWh;
    }
  }

  private static Totals totals(WorldRun run) {
    var powers = new ArrayList<WorldRun.HousePower>();
    for (var step : run.steps()) {
      step.houses().stream().map(WorldRun.HouseReading::power).forEach(powers::add);
    }
    return new Totals(
        powers.stream().mapToDouble(WorldRun.HousePower::baseW).sum() * HOURS,
        powers.stream().mapToDouble(WorldRun.HousePower::pvW).sum() * HOURS);
  }

  static Set<Integer> nightIds(WorldRun run) {
    return run.cars().stream()
        .filter(WorldRun.CarResult::nightStart)
        .map(WorldRun.CarResult::houseId)
        .collect(Collectors.toUnmodifiableSet());
  }

  private record Totals(double baseWh, double pvWh) {}
}
