// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import com.kilovista.engine.world.ValleyPlanner;
import com.kilovista.engine.world.WorldDay;
import com.kilovista.engine.world.WorldEstate;
import com.kilovista.engine.world.WorldRun;
import com.kilovista.engine.world.WorldTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/** Revisit each locally scheduled estate car once against the other committed district loads. */
final class DistrictDispatch {
  private final WorldRun local;

  private final WorldEstate estate;

  private final double[][] charging;

  private final double tripLimit;

  DistrictDispatch(WorldEstate estate, WorldRun run) {
    this(estate, run, 1);
  }

  DistrictDispatch(WorldEstate estate, WorldRun run, double tripLimit) {
    this.tripLimit = tripLimit;
    this.estate = estate;
    local = run;
    charging = new double[WorldTime.DAY_STEP][estate.houses().size()];
    for (int step = WorldTime.NIGHT_STEP; step < WorldTime.DAY_STEP; step++) {
      var houses = local.steps().get(step).houses();
      for (int id = 0; id < houses.size(); id++) {
        charging[step][id] = houses.get(id).power().chargingW();
      }
    }
  }

  static void coordinate(DistrictDispatch a, DistrictDispatch b, BlockRun block) {
    coordinate(a, b, block, true, true);
  }

  static void coordinate(
      DistrictDispatch a, DistrictDispatch b, BlockRun block, boolean moveA, boolean moveB) {
    var valley = new ValleyPlanner();
    for (int i = WorldTime.NIGHT_STEP; i < WorldTime.DAY_STEP; i++) {
      var left = a.local.steps().get(i);
      var right = b.local.steps().get(i);
      var c = block.steps().get(i);
      valley.addForecast(
          i,
          left.transformerW() + right.transformerW() + c.connectionW(),
          DistrictGrid.baseW(left) + DistrictGrid.baseW(right) + c.baseW());
    }
    var visits = new ArrayList<Visit>();
    if (moveA) {
      a.collect(visits);
    }
    if (moveB) {
      b.collect(visits);
    }
    // Stable sort breaks ties by estate then house id, as in the local pass.
    visits.sort(Comparator.comparingInt(visit -> visit.car().departureStep()));
    for (var visit : visits) {
      visit.owner().move(visit.id(), visit.car(), valley);
    }
  }

  private record Visit(DistrictDispatch owner, int id, WorldEstate.Car car) {}

  private void collect(List<Visit> visits) {
    for (var result : local.cars()) {
      if (result.nightStart()) {
        int id = result.houseId();
        var car = estate.houses().get(id).car().orElseThrow();
        visits.add(new Visit(this, id, car));
      }
    }
  }

  private void move(int id, WorldEstate.Car car, ValleyPlanner valley) {
    // A day-rate fallback cannot move as a whole within the night tariff.
    if (local.steps().get(WorldTime.DAY_STEP).houses().get(id).power().chargingW() > 0) {
      return;
    }
    int first = Math.max(WorldTime.NIGHT_STEP, car.arrivalStep());
    int end = Math.min(WorldTime.DAY_STEP, car.departureStep());
    int old = first;
    while (old < end && charging[old][id] == 0) {
      old++;
    }
    if (old >= end) {
      return;
    }
    int stop = old;
    while (stop < end && charging[stop][id] > 0) {
      stop++;
    }
    var watts = new double[stop - old];
    for (int i = 0; i < watts.length; i++) {
      watts[i] = charging[old + i][id];
      charging[old + i][id] = 0;
    }
    valley.remove(watts, old);
    // Reserve departure slack for longer trips without adding energy to the forecast.
    int last = latest(car, end - watts.length);
    int start = valley.place(watts, first, Math.max(first, last));
    for (int i = 0; i < watts.length; i++) {
      charging[start + i][id] = watts[i];
    }
  }

  private int latest(WorldEstate.Car car, int last) {
    return tripLimit > 1 ? Math.min(last, WorldDay.latestStart(car, tripLimit)) : last;
  }

  WorldRun finish(int kva) {
    return local.rescheduleNight(estate, kva, (id, step) -> charging[step][id]);
  }
}
