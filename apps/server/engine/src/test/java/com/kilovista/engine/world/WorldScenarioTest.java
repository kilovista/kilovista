// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.kilovista.engine.world.WorldScenario.Timers;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;

class WorldScenarioTest {
  @Test
  void rejectsEmptyEstate() {
    assertThrows(
        IllegalArgumentException.class,
        () -> new WorldScenario(0, 0, 0, Timers.STAGGERED, 0),
        "No houses");
  }

  @Test
  void rejectsInvalidShares() {
    for (double share :
        List.of(-0.25, 1.25, 0.01, Double.MIN_VALUE, Double.NaN, Double.POSITIVE_INFINITY)) {
      assertAll(
          () ->
              assertThrows(
                  IllegalArgumentException.class,
                  () -> new WorldScenario(0, 1, share, Timers.STAGGERED, 0),
                  "Invalid night share"),
          () ->
              assertThrows(
                  IllegalArgumentException.class,
                  () -> new WorldScenario(0, 1, 0, Timers.STAGGERED, share),
                  "Invalid battery share"));
    }
  }

  @Test
  void rejectsNightIncrementForBatteryShare() {
    assertThrows(
        IllegalArgumentException.class,
        () -> new WorldScenario(0, 1, 0, Timers.STAGGERED, 0.05),
        "Batteries in quarters");
  }

  @Test
  @SuppressWarnings("NullAway")
  void rejectsMissingTimerPolicy() {
    assertThrows(
        NullPointerException.class, () -> new WorldScenario(0, 1, 0, null, 0), "Missing timers");
  }

  @Test
  void allNightSharesKeepPriorSelectionsAndTheirTimers() {
    Set<Integer> previous = Set.of();
    var all = WorldRun.simulate(new WorldScenario(2026, 50, 1, Timers.STAGGERED, 0));
    for (int tick = 0; tick <= 20; tick++) {
      var run = WorldRun.simulate(new WorldScenario(2026, 50, tick * 0.05, Timers.STAGGERED, 0));
      var night = WorldRunPropertyTest.nightIds(run);
      assertTimerSelection(run, all, previous, night, tick);
      previous = night;
    }
  }

  private static void assertTimerSelection(
      WorldRun run, WorldRun all, Set<Integer> previous, Set<Integer> night, int tick) {
    assertTrue(night.containsAll(previous), "Nested car order");
    assertEquals(Math.round(30 * tick / 20.0), night.size(), "Half cars round up");
    for (int id : night) {
      for (int step = 0; step < 96; step++) {
        assertEquals(
            all.steps().get(step).houses().get(id),
            run.steps().get(step).houses().get(id),
            "Staggered starts stay fixed for existing night cars");
      }
    }
  }

  @Test
  void seedChangesBatteryLocations() {
    var first = WorldRun.simulate(new WorldScenario(2026, 80, 0, Timers.SYNCHRONISED, 0.25));
    var second = WorldRun.simulate(new WorldScenario(2027, 80, 0, Timers.SYNCHRONISED, 0.25));
    assertNotEquals(
        first.steps().getLast().endSocWh().stream().map(value -> value.isPresent()).toList(),
        second.steps().getLast().endSocWh().stream().map(value -> value.isPresent()).toList(),
        "The seed changes which homes have storage");
  }

  @Test
  void storageRespectsPowerCapacityAndWindowBoundaries() {
    assertAll(
        () -> assertEquals(2500, WorldBattery.dispatch(1000, -3000, 0).powerW(), "Charge limit"),
        () ->
            assertEquals(5000, WorldBattery.dispatch(4990, -3000, 0).endWh(), 1e-9, "Full battery"),
        () -> assertEquals(0, WorldBattery.dispatch(1000, 3000, 15).powerW(), "Before 16:00"),
        () ->
            assertEquals(-2500, WorldBattery.dispatch(1000, 3000, 16).powerW(), "Discharge limit"),
        () ->
            assertEquals(-100, WorldBattery.dispatch(1000, 100, 39).powerW(), "Local demand only"),
        () -> assertEquals(0, WorldBattery.dispatch(100, 3000, 39).endWh(), 1e-9, "Empty battery"),
        () -> assertEquals(0, WorldBattery.dispatch(1000, 3000, 40).powerW(), "Stop at 22:00"));
  }
}
