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

  public record Meter(PowerSeries watts, PowerSeries solar, long ready, double bill) {}

  public Meter apply(WorldDay day) {
    var heat =
        WorldHeating.profile(season, day, city).stream().mapToDouble(Double::doubleValue).toArray();

    var schedule = new WorldSchedule(estate, forecast, starts, day);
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
    var charging = new double[WorldTime.STEPS];
    for (int id : order) {
      var car = plans.get(id);
      var house = estate.houses().get(id);
      Arrays.fill(charging, 0);
      if (car.isPresent()) {
        var visit = car.orElseThrow();
        ready += WorldRun.carResult(id, visit).ready() ? 1 : 0;
        charge(charging, visit);
      }
      bills[id] = meter(heat, charging, flow[house.feeder()], id, scales[id]);
    }
    var watts = new double[WorldTime.STEPS];
    for (int feeder : feeders) {
      for (int i = 0; i < watts.length; i++) {
        watts[i] += flow[feeder][i];
      }
    }
    for (int i = 0; i < solar.length; i++) {
      solar[i] -= errors[i];
    }
    return new Meter(
        new PowerSeries(watts), new PowerSeries(solar), ready, Arrays.stream(bills).sum());
  }

  private static void charge(double[] charging, WorldCharging visit) {
    for (int i = visit.start(); i < visit.car().departureStep(); i++) {
      charging[i] = visit.meanAcW(i);
      if (charging[i] == 0) {
        break;
      }
    }
  }

  private double meter(double[] heat, double[] charging, double[] feeder, int id, double scale) {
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
