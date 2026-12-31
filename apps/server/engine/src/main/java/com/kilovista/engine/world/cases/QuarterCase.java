// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.cases;

import com.kilovista.engine.tariff.DemandBillingPeriod;
import com.kilovista.engine.tariff.DemandChargeDefinition;
import com.kilovista.engine.tariff.DemandTariffEvaluator;
import com.kilovista.engine.tariff.GridEnergyInterval;
import com.kilovista.engine.tariff.TariffRounding;
import com.kilovista.engine.world.WorldPower;
import com.kilovista.engine.world.WorldTime;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/** The dearest quarter hour. Three identical routes share one meter. */
public final class QuarterCase {
  static final List<Integer> HOURS = List.of(15, 16, 17, 18, 19, 20, 21, 22, 23, 0, 1, 2);

  static final List<Integer> ORDERS = List.of(20, 30, 40, 50, 60);

  static final int DEPARTURE = 68;

  static final int BUDGET = 11000;

  static final int RESERVATION = 70;

  static final Conditions BASE = new Conditions(1, 1, 1, 1);

  private static final double HOURS_PER_STEP = WorldTime.STEP_MINUTES / 60.0;

  private static final int VANS = 3;

  private static final int MAX_TARIFF_SCALE = 18;

  private static double energyDifference(double difference, double target) {
    return Math.abs(difference) <= 2 * Math.ulp(target) ? 0 : difference;
  }

  private static final int HEAT_UP = 60;

  private QuarterCase() {}

  record Conditions(double oven, double route, double day, double night, double power) {
    Conditions(double oven, double route, double energy, double power) {
      this(oven, route, energy, energy, power);
    }

    double price(int index) {
      boolean cheap = index >= WorldTime.NIGHT_STEP && index < WorldTime.DAY_STEP;
      return WorldTime.ratePerKwh(index) * (cheap ? night : day);
    }
  }

  public record Step(int index, double bakeryKw, double availableKw, double chargingKw) {
    public double gridKw() {
      return bakeryKw + chargingKw;
    }

    double stored(double kw) {
      return kw * HOURS_PER_STEP * WorldPower.CHARGER_EFFICIENCY;
    }
  }

  public record Night(List<Step> steps, double needKwh) {
    public Night {
      steps = List.copyOf(steps);
    }

    public Step peak() {
      return steps.stream().max(Comparator.comparingDouble(Step::gridKw)).orElseThrow();
    }

    public double unmetKwh() {
      double stored = steps.stream().mapToDouble(s -> s.stored(s.chargingKw())).sum();
      return Math.max(0, energyDifference(needKwh - stored, needKwh));
    }

    public double marginKwh() {
      double capacity = steps.stream().mapToDouble(s -> s.stored(s.availableKw())).sum();
      return energyDifference(capacity - needKwh, needKwh);
    }

    double cost(Conditions c) {
      return steps.stream()
          .mapToDouble(s -> s.gridKw() * HOURS_PER_STEP * c.price(s.index()))
          .sum();
    }
  }

  public record Result(
      int hour,
      int orderKw,
      Night ordinary,
      Night busy,
      double energy,
      double demand,
      double power) {
    public double total() {
      return energy + power;
    }

    public Step peak() {
      return monthlyPeak(ordinary, busy);
    }

    public boolean bread() {
      return peak().gridKw() <= orderKw;
    }

    public boolean vans() {
      return busy.marginKwh() >= 0;
    }

    public boolean bill() {
      return total() < BUDGET;
    }

    public int stars() {
      return (bread() ? 1 : 0) + (vans() ? 1 : 0) + (bill() ? 1 : 0);
    }
  }

  public static List<Result> choices() {
    return choices(BASE);
  }

  static List<Result> choices(Conditions c) {
    return HOURS.stream().flatMap(h -> ORDERS.stream().map(p -> simulate(h, p, c))).toList();
  }

  private static Step monthlyPeak(Night ordinary, Night busy) {
    var normal = ordinary.peak();
    var large = busy.peak();
    return normal.gridKw() >= large.gridKw() ? normal : large;
  }

  private static Result simulate(int hour, int order, Conditions c) {
    var ordinary = night(hour, order, false, c);
    var busy = night(hour, order, true, c);
    double energy = 29 * ordinary.cost(c) + busy.cost(c);
    double demand = demand(ordinary, busy, c.power());
    double excess = Math.max(0, monthlyPeak(ordinary, busy).gridKw() - order);
    return new Result(
        hour,
        order,
        ordinary,
        busy,
        energy,
        demand,
        demand + c.power() * (RESERVATION * order + 20 * excess));
  }

  private static Night night(int hour, int order, boolean busy, Conditions c) {
    int start = Math.floorMod(hour - 12, 24) * 4;
    double need = VANS * (busy ? 69 : 42) * c.route();
    double remaining = need;
    var steps = new ArrayList<Step>();
    for (int i = 0; i < 96; i++) {
      double load = bakery(i, busy, c);
      double spare = Math.max(0, order - load);
      double available = i >= start && i < DEPARTURE ? Math.min(VANS * 11, .8 * spare) : 0;
      double charging =
          Math.min(available, remaining / (HOURS_PER_STEP * WorldPower.CHARGER_EFFICIENCY));
      var step = new Step(i, load, available, charging);
      steps.add(step);
      remaining = Math.max(0, energyDifference(remaining - step.stored(charging), need));
    }
    return new Night(List.copyOf(steps), need);
  }

  private static double bakery(int i, boolean busy, Conditions c) {
    double mixer = busy && i >= 36 && i < 39 ? 11 : 0;
    double shop = i < 24 || i >= 72 ? .8 : 0;
    return (busy ? 2 : 1) + shop + mixer + ovens(i, busy) * c.oven();
  }

  static double ovens(int i, boolean busy) {
    if (i < HEAT_UP || i >= 80) {
      return 0;
    }
    if (!busy) {
      return i < 64 ? 17 : 8.5;
    }
    if (i == HEAT_UP) {
      return 34;
    }
    if (i < HEAT_UP + 4) {
      return 29.75;
    }
    return i < 68 ? 25.5 : 17;
  }

  private static BigDecimal tariffValue(double input) {
    var amount = BigDecimal.valueOf(input);
    return amount.scale() <= MAX_TARIFF_SCALE
        ? amount
        : amount.setScale(MAX_TARIFF_SCALE, RoundingMode.HALF_EVEN);
  }

  private static double demand(Night ordinary, Night busy, double scale) {
    var start = LocalDate.of(2026, 11, 1).atTime(12, 0).atZone(WorldTime.ZONE).toInstant();
    var cursor = start;
    var intervals = new ArrayList<GridEnergyInterval>(2880);
    for (int d = 1; d <= 30; d++) {
      for (var step : (d == 30 ? busy : ordinary).steps()) {
        var end = cursor.plusSeconds(60L * WorldTime.STEP_MINUTES);
        var wh = tariffValue(step.gridKw() * HOURS_PER_STEP * 1000);
        intervals.add(new GridEnergyInterval(cursor, end, wh, BigDecimal.ZERO));
        cursor = end;
      }
    }
    var period = new DemandBillingPeriod(start, cursor);
    var rate = tariffValue(scale).multiply(BigDecimal.valueOf(25));
    var definition = new DemandChargeDefinition("XXX", rate, 900, start, List.of(period));
    return DemandTariffEvaluator.evaluate(
            definition,
            new TariffRounding(Math.max(2, rate.scale()), 6, RoundingMode.HALF_EVEN),
            intervals)
        .calculatedCharge()
        .doubleValue();
  }
}
