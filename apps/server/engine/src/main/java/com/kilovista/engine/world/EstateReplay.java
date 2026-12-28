// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import java.util.Arrays;
import java.util.stream.IntStream;

/**
 * Transformer-only replay for campaign estates without home batteries. Keep the radial solve's
 * addition order and the meter's compensated solar sum.
 */
public final class EstateReplay {
  private final WorldEstate estate;

  private final WorldRun forecast;

  private final Season season;

  private final Campaign city;

  private final int[] starts;

  private final int[] order;

  private final int[] feeders;

  private final double[] ghi;

  private final double[][] base;

  public EstateReplay(WorldEstate estate, WorldRun forecast, Season season, Campaign city) {
    this.estate = estate;

    this.forecast = forecast;
    starts = WorldSchedule.starts(estate, forecast);
    this.season = season;
    ghi = IntStream.range(0, WorldTime.STEPS).mapToDouble(season::ghi).toArray();
    this.city = city;
    order =
        RadialGrid.reverseOrder(estate.houses().size()).stream()
            .mapToInt(Integer::intValue)
            .toArray();
    feeders =
        RadialGrid.reverseOrder(estate.feederCount()).stream()
            .mapToInt(Integer::intValue)
            .toArray();
    base =
        estate.houses().stream()
            .map(h -> h.baseW().stream().mapToDouble(Double::doubleValue).toArray())
            .toArray(double[][]::new);
  }

  @SuppressWarnings("ArrayRecordComponent")
  public record Meter(double[] watts, double[] solar, long ready, double bill) {}

  public Meter apply(WorldDay day) {
    var heat =
        WorldHeating.profile(season, day, city).stream().mapToDouble(Double::doubleValue).toArray();

    var schedule = new WorldSchedule(estate, forecast, day, starts);
    var flow = new double[feeders.length][WorldTime.STEPS];
    var bills = new double[order.length];
    var solar = new double[WorldTime.STEPS];
    var errors = new double[WorldTime.STEPS];
    var scales = new double[order.length];
    for (var h : estate.houses()) {
      double scale = h.pvWp() * .85 * day.sun() / 1000;
      scales[h.id()] = scale;
      for (int i = 0; i < solar.length; i++) {
        double value = scale * ghi[i] - errors[i];
        double sum = solar[i] + value;
        errors[i] = (sum - solar[i]) - value;
        solar[i] = sum;
      }
    }
    var plans = schedule.finalPlans();
    long ready = 0;
    for (int id : order) {
      var car = plans.get(id);
      var house = estate.houses().get(id);
      var charging = new double[WorldTime.STEPS];
      if (car.isPresent()) {
        var visit = car.orElseThrow();
        ready += WorldRun.carResult(id, visit).ready() ? 1 : 0;
        charge(visit, charging);
      }
      bills[id] = meter(id, heat, scales[id], charging, flow[house.feeder()]);
    }
    var watts = transformer(flow);
    for (int i = 0; i < solar.length; i++) {
      solar[i] -= errors[i];
    }
    return new Meter(watts, solar, ready, Arrays.stream(bills).sum());
  }

  private double[] transformer(double[]... flow) {
    var watts = new double[WorldTime.STEPS];
    for (int f : feeders) {
      for (int i = 0; i < watts.length; i++) {
        watts[i] += flow[f][i];
      }
    }
    return watts;
  }

  private static void charge(WorldCharging visit, double... charging) {
    for (int i = WorldTime.step(visit.start()); i < WorldTime.step(visit.car().departure()); i++) {
      charging[i] = visit.meanAcW(WorldTime.at(i), WorldTime.at(i + 1));
      if (charging[i] == 0) {
        break;
      }
    }
  }

  private double meter(int id, double[] heat, double scale, double[] charging, double... feeder) {
    boolean pump = !estate.houses().get(id).pumpW().isEmpty();
    double cost = 0;
    for (int i = 0; i < feeder.length; i++) {
      double net = base[id][i] + (pump ? heat[i] : 0) + charging[i] - scale * ghi[i];
      feeder[i] += net;
      cost += WorldRun.meterCost(net, WorldTime.ratePerKwh(i));
    }
    return cost;
  }
}
