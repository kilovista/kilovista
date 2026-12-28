// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import com.kilovista.engine.WorldCampaign.Choice;
import com.kilovista.engine.WorldCampaign.Tutorial;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.IntStream;

/** The tutorial uses a synthetic visit and water heater at an unmodified non-PV house. */
public final class CampaignTutorial {
  private static final int ARRIVAL = 28;

  private static final int DEPARTURE = 76;

  private static final int HEATER_START = 40;

  private static final int HEATER_END = 48;

  private static final double HEATER_W = 3000;

  private static final double LIMIT_W = 10000;

  private static final double INITIAL_WH = 10000;

  private static final double BILL_TOLERANCE = 0.005;

  private CampaignTutorial() {}

  public static Tutorial simulate() {
    var estate = WorldEstate.generate(WorldEstate.DEFAULT_SEED, WorldEstate.DEFAULT_HOUSE_COUNT);
    var house = estate.houses().get(22);
    var car =
        new WorldEstate.Car(
            WorldTime.at(ARRIVAL),
            WorldTime.at(DEPARTURE),
            20000,
            house.car().orElseThrow().nightRank());
    var trials =
        IntStream.iterate(ARRIVAL, step -> step <= 68, step -> step + 4)
            .mapToObj(step -> charge(house, car, step))
            .toList();
    double best =
        trials.stream().filter(Trial::eligible).mapToDouble(Trial::bill).min().orElseThrow();
    return new Tutorial(
        house.id(),
        WorldTime.START.atZone(WorldTime.ZONE).toOffsetDateTime().toString(),
        WorldTime.ZONE.getId(),
        WorldTime.STEP_MINUTES,
        ARRIVAL,
        DEPARTURE,
        INITIAL_WH,
        car.needWh(),
        LIMIT_W,
        WorldTime.NIGHT_STEP,
        WorldTime.DAY_STEP,
        WorldTime.ratePerKwh(WorldTime.NIGHT_STEP),
        WorldTime.ratePerKwh(WorldTime.DAY_STEP),
        HEATER_START,
        HEATER_END,
        HEATER_W,
        trials.stream().map(trial -> trial.score(best)).toList());
  }

  static boolean withinLimit(double peakW) {
    return peakW <= LIMIT_W;
  }

  private static Trial charge(WorldEstate.House house, WorldEstate.Car car, int start) {
    var charging =
        new WorldCharging(car, WorldCharging.Policy.NIGHT_START, WorldTime.at(start), false);
    var houseW = new ArrayList<Double>();
    var carW = new ArrayList<Double>();
    var energyWh = new ArrayList<Double>();
    double bill = 0;
    int peak = 0;
    for (int step = 0; step < WorldTime.STEPS; step++) {
      var end = WorldTime.at(step + 1);
      double ac = charging.meanAcW(WorldTime.at(step), end);
      double heater = step >= HEATER_START && step < HEATER_END ? HEATER_W : 0;
      double net = house.baseW().get(step) - house.pvW().get(step) + heater + ac;
      houseW.add(net);
      carW.add(ac);
      energyWh.add(INITIAL_WH + charging.deliveredWh(end));
      bill += Math.max(0, net) * WorldTime.STEP_HOURS / 1000 * WorldTime.ratePerKwh(step);
      if (net > houseW.get(peak)) {
        peak = step;
      }
    }
    double delivered = charging.deliveredWh(car.departure());
    return new Trial(
        start,
        List.copyOf(houseW),
        List.copyOf(carW),
        List.copyOf(energyWh),
        bill,
        INITIAL_WH + delivered,
        delivered >= car.needWh(),
        peak);
  }

  private record Trial(
      int start,
      List<Double> houseW,
      List<Double> carW,
      List<Double> energyWh,
      double bill,
      double departureWh,
      boolean ready,
      int peak) {
    boolean eligible() {
      return ready && withinLimit(houseW.get(peak));
    }

    Choice score(double best) {
      double peakW = houseW.get(peak);
      return new Choice(
          start,
          houseW,
          carW,
          energyWh,
          bill,
          departureWh,
          peakW,
          peak,
          withinLimit(peakW),
          ready,
          ready && Math.abs(bill - best) <= BILL_TOLERANCE);
    }
  }
}
