// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import static org.junit.jupiter.api.Assertions.assertEquals;

import com.kilovista.engine.world.EstateFixture;
import com.kilovista.engine.world.WorldEstate;
import com.kilovista.engine.world.WorldEstate.Car;
import com.kilovista.engine.world.WorldEstate.House;
import com.kilovista.engine.world.WorldRun;
import com.kilovista.engine.world.WorldScenario;
import com.kilovista.engine.world.WorldTime;
import com.kilovista.engine.world.district.WorldDistrictRun.BlockStep;
import java.util.Collections;
import java.util.List;
import java.util.Optional;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

class DistrictDispatchTest {
  @Test
  void parkingForecastStopsAtDepartureAndRespectsLateArrival() {
    var scenario = new WorldScenario(2026, 1, 1, WorldScenario.Timers.COORDINATED, 0);
    var steps = WorldRun.simulate(scenario).steps();
    var arrival = steps.get(50).start();
    var shortVisit = new Car(arrival, steps.get(51).start(), 3240, 0);
    var nextVisit = new Car(arrival, steps.get(54).start(), 1620, 1);
    var base = Collections.nCopies(steps.size(), 500.0);
    var block = new ApartmentBlock(2026, List.of(base), List.of(shortVisit, nextVisit));
    var run = BlockRun.simulate(block, steps.getFirst().start(), scenario);
    for (int i = 0; i < steps.size(); i++) {
      double expected = i == 50 || i == 51 ? 7200 : 0;
      assertEquals(expected, run.steps().get(i).chargingW(), 0.001, "Parking at step " + i);
    }
  }

  @Test
  void keepsTheWholeVisitBeforeEarlyDeparture() {
    var baseline = WorldEstate.generate(2026, 1);
    var local = WorldRun.simulate(baseline, 1);
    var house = baseline.houses().getFirst();
    var car = house.car().orElseThrow();
    int end = 56;
    var early = new Car(car.arrival(), local.steps().get(end).start(), car.needWh(), 0);
    var estate =
        EstateFixture.singleHouse(
            new House(0, house.feeder(), 0, 0, house.baseW(), house.pvW(), Optional.of(early), 0));
    var left = new DistrictDispatch(estate, local);
    var right = new DistrictDispatch(baseline, WorldRun.simulate(baseline, 0));
    // The quietest stretch begins at departure. The last legal start is next best.
    var loads =
        IntStream.range(0, local.steps().size())
            .mapToObj(i -> new BlockStep(List.of(Math.max(0, end - i) * 10000.0), 0, 0, 0))
            .toList();
    DistrictDispatch.coordinate(left, right, new BlockRun(loads, List.of(), 0));
    var moved = left.finish(WorldEstate.TRANSFORMER_KVA);
    var watts =
        local.steps().stream()
            .map(step -> step.houses().getFirst().power().chargingW())
            .filter(w -> w > 0)
            .toList();
    for (int i = WorldTime.NIGHT_STEP; i < WorldTime.DAY_STEP; i++) {
      int index = i - (end - watts.size());
      double expected = index >= 0 && i < end ? watts.get(index) : 0;
      assertEquals(
          expected,
          moved.steps().get(i).houses().getFirst().power().chargingW(),
          "Intact visit at step " + i);
    }
  }
}
