// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.cases;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.kilovista.engine.world.WorldTime;
import java.util.List;
import org.junit.jupiter.api.Test;

class CaseBoundaryTest {
  @Test
  void monthlyPowerLimitIncludesOrdinaryNights() {
    var ordinary = new QuarterCase.Night(List.of(new QuarterCase.Step(40, 31, 0, 0)), 0);
    var busy = new QuarterCase.Night(List.of(new QuarterCase.Step(60, 29, 0, 0)), 0);
    var result = new QuarterCase.Result(22, 30, ordinary, busy, 0, 0, 0);
    assertFalse(result.bread(), "One ordinary interval exceeds the order");
  }

  @Test
  void oneUlpOfAvailableEnergyIsNotAMissedRoute() {
    var step = new QuarterCase.Step(40, 0, 10, 10);
    var night = new QuarterCase.Night(List.of(step), Math.nextUp(step.stored(10)));
    var result = new QuarterCase.Result(22, 30, night, night, 0, 0, 0);
    assertTrue(result.vans(), "A full van can leave");
  }

  @Test
  void fractionalTariffStressRetainsItsDecimalRate() {
    var scaled = QuarterCase.choices(new QuarterCase.Conditions(1, 1, 1, 1.0125)).getFirst();
    assertEquals(
        25 * 1.0125 * scaled.busy().peak().gridKw(),
        scaled.demand(),
        1e-6,
        "An authored stress rate can have more than two decimal places");
  }

  @Test
  void replayUsesTheSelectedHouseAndTrip() {
    var conditions = new LateCase.Conditions(1.05, 1.1, 1, 1, 1);
    var result = LateCase.hour(2, List.of(new LateCase.Evening(-6, 55, 75)), conditions).getFirst();
    var trace = LateCase.replay(result);
    assertEquals(
        result.worst().initial() - 10 * conditions.trip(),
        trace.getFirst().batteryKwh(),
        1e-12,
        "The trace includes the same trip and home consumption");
  }

  @Test
  void aSuccessfulCallCanStillLeaveTooLittleEnergyForTheMorning() {
    var conditions = new LateCase.Conditions(1.35, 1, 1, 1, 1);
    var evening = new LateCase.Evening(-6, 63, 75);
    var night = LateCase.hour(2, List.of(evening), conditions).getLast().worst();
    assertTrue(
        night.atCall() >= 15 * conditions.trip()
            && night.margin() < 0
            && night.marginStep() == WorldTime.DAY_STEP,
        "The morning trip binds at 06:00");
  }

  @Test
  void smallSuccessiveIncreasesStillSelectTheTruePeak() {
    var steps =
        List.of(
            new BlockCase.Step(40, 100, 0, List.of()),
            new BlockCase.Step(41, 100 + 8e-9, 0, List.of()),
            new BlockCase.Step(42, 100 + 9e-9, 0, List.of()));
    var result = new BlockCase.Result(BlockCase.Rule.FULL, 40, 100, steps, List.of(), 0);
    assertEquals(42, result.peak().index(), "Keep tolerance at the limit comparison only");
  }
}
