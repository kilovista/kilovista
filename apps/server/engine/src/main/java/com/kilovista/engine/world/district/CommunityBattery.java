// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import com.kilovista.engine.world.PowerSeries;
import com.kilovista.engine.world.WorldPower;
import com.kilovista.engine.world.WorldTime;
import java.util.List;
import org.jspecify.annotations.Nullable;

/** AC flows in watts. Positive charges, with losses split equally between converters. */
record CommunityBattery(int kw, int kwh) {
  static final double EFFICIENCY = StrictMath.sqrt(.90);

  static final double HOURS = 0.25;

  record Load(double watts, double base) {
    double relative(double delta, int kva, double reverse) {
      double net = watts + delta;
      return WorldPower.transformerVa(net, base) / (1000 * kva * (net < 0 ? reverse : 1));
    }

    // Invert signed apparent power. Reactive demand remains fixed.
    double target(double signedVa) {
      double reactive = WorldPower.transformerVa(0, base);
      return Math.copySign(
          StrictMath.sqrt(Math.max(0, signedVa * signedVa - reactive * reactive)), signedVa);
    }
  }

  // Raise valleys and lower peaks to two thresholds. First find where they meet
  // with zero net stored energy, then separate them if a full cycle would overflow.
  double[] schedule(Load... forecast) {
    return plan(List.of(forecast)).scheduled().toArray();
  }

  // Signed apparent power thresholds in VA. Directional limits apply when scoring.
  record Plan(double floor, double ceiling, double startWh, PowerSeries scheduled) {}

  record Run(PowerSeries watts, double changeWh) {
    double cost() {
      double adjustment = changeWh > 0 ? -changeWh * EFFICIENCY : -changeWh / EFFICIENCY;
      double value = adjustment * WorldTime.ratePerKwh(WorldTime.NIGHT_STEP);
      for (int i = 0; i < watts.size(); i++) {
        value += watts.at(i) * HOURS * WorldTime.ratePerKwh(i);
      }
      return value / 1000;
    }
  }

  Run follow(Plan plan, List<Load> actual) {
    return follow(plan, actual, null);
  }

  int percent(double charge) {
    double capacity = kwh * 1000.0;
    if (charge <= 0) {
      return 0;
    }
    if (charge >= capacity) {
      return 100;
    }
    return Math.clamp(Math.round(100 * charge / capacity), 1, 99);
  }

  Run follow(Plan plan, List<Load> actual, @Nullable List<Integer> trace) {
    double charge = plan.startWh();
    var watts = new double[actual.size()];
    for (int i = 0; i < actual.size(); i++) {
      if (trace != null) {
        trace.add(percent(charge));
      }
      double requested = request(actual.get(i), plan.floor(), plan.ceiling());
      double next = Math.clamp(charge + storedWh(requested), 0, kwh * 1000.0);
      watts[i] = (next - charge) / HOURS * (next > charge ? 1 / EFFICIENCY : EFFICIENCY);
      charge = next;
    }
    return new Run(new PowerSeries(watts), charge - plan.startWh());
  }

  private double request(Load load, double floor, double ceiling) {
    return Math.max(0, flow(load, floor)) + Math.min(0, flow(load, ceiling));
  }

  Plan plan(List<Load> forecast) {
    double bound = 0;
    for (var load : forecast) {
      bound = Math.max(bound, WorldPower.transformerVa(load.watts(), load.base()));
    }
    double middle = threshold(forecast, -bound, bound, 0);
    double capacity = kwh * 1000.0;
    double floor = threshold(forecast, -bound, middle, capacity);
    double ceiling = threshold(forecast, middle, bound, -capacity);
    var result = new double[forecast.size()];
    for (int i = 0; i < result.length; i++) {
      result[i] = request(forecast.get(i), floor, ceiling);
    }
    return new Plan(
        floor, ceiling, Math.clamp(initialWh(result), 0, capacity), new PowerSeries(result));
  }

  private double threshold(List<Load> loads, double minimum, double maximum, double targetWh) {
    double low = minimum;
    double high = maximum;
    for (int n = 0; n < 55; n++) {
      double level = (low + high) / 2;
      double energy = 0;
      for (var load : loads) {
        double watts = flow(load, level);
        if (targetWh == 0 || watts * targetWh > 0) {
          energy += storedWh(watts);
        }
      }
      if (energy < targetWh) {
        low = level;
      } else {
        high = level;
      }
    }
    // The midpoint defines the game's requested dispatch. Moving to either endpoint can
    // change the sign of a near-zero flow and the first peak. Bound stored energy instead.
    return (low + high) / 2;
  }

  private double flow(Load load, double level) {
    return Math.clamp(load.target(level) - load.watts(), -kw * 1000.0, kw * 1000.0);
  }

  static double storedWh(double watts) {
    return HOURS * (watts > 0 ? watts * EFFICIENCY : watts / EFFICIENCY);
  }

  // A cyclic day can start anywhere in the cycle. Offset its lowest SOC to zero.
  static double initialWh(double... schedule) {
    double energy = 0;
    double min = 0;
    for (double watts : schedule) {
      energy += storedWh(watts);
      min = Math.min(min, energy);
    }
    return -min;
  }
}
