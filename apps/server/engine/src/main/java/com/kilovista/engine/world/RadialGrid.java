// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.stream.IntStream;

/**
 * Balanced lossless grid. Check positive squared voltage with LinDistFlow. Current ratios use
 * nominal phase voltage at every service and feeder, regardless of that estimated drop.
 */
public final class RadialGrid {
  private static final double VOLTAGE = 230;

  private final List<Integer> houseFeeders;

  private final List<Integer> houseOrder;

  private final List<Integer> feederOrder;

  private final double transformerVa;

  public RadialGrid(int feederCount, List<Integer> houseFeeders, double transformerVa) {
    this.houseFeeders = List.copyOf(houseFeeders);
    houseOrder = reverseOrder(houseFeeders.size());
    feederOrder = reverseOrder(feederCount);
    this.transformerVa = positive(transformerVa);
  }

  // Sum in descending text order of IDs to keep rounding stable.
  static List<Integer> reverseOrder(int count) {
    return IntStream.range(0, count)
        .boxed()
        .sorted(Comparator.comparing((Integer id) -> id.toString()).reversed())
        .toList();
  }

  public Reading solve(List<Double> netW, List<Double> baseW) {
    var feeders = new Lines(feederOrder.size());
    var services = new Lines(houseOrder.size());
    for (int house : houseOrder) {
      services.add(house, netW.get(house), baseW.get(house) * WorldPower.BASE_VAR_PER_W);
      feeders.add(houseFeeders.get(house), services.w[house], services.reactiveVar[house]);
    }
    double watts = 0;
    double reactive = 0;
    for (int feeder : feederOrder) {
      watts = finite(watts + feeders.w[feeder]);
      reactive = finite(reactive + feeders.reactiveVar[feeder]);
      feeders.drop(feeder, VOLTAGE * VOLTAGE, 0.075, 0.025, 160);
    }
    for (int house = 0; house < houseFeeders.size(); house++) {
      services.drop(house, feeders.squared[houseFeeders.get(house)], 0.04, 0.01, 16);
    }
    return new Reading(
        watts,
        finite(StrictMath.hypot(watts, reactive) / transformerVa),
        List.copyOf(feeders.ratios),
        List.copyOf(services.ratios));
  }

  public record Reading(
      double transformerW,
      double transformerRatio,
      List<Double> feederRatios,
      List<Double> serviceRatios) {
    public Reading {
      feederRatios = List.copyOf(feederRatios);
      serviceRatios = List.copyOf(serviceRatios);
    }
  }

  private static final class Lines {
    private final double[] w;

    private final double[] reactiveVar;

    private final double[] squared;

    private final List<Double> ratios;

    Lines(int count) {
      w = new double[count];
      reactiveVar = new double[count];
      squared = new double[count];
      ratios = new ArrayList<>(Collections.nCopies(count, 0.0));
    }

    void add(int index, double power, double reactive) {
      w[index] = finite(w[index] + power);
      reactiveVar[index] = finite(reactiveVar[index] + reactive);
    }

    void drop(int index, double parentSquared, double r, double x, double ratingA) {
      squared[index] = positive(parentSquared - 2 * (r * w[index] + x * reactiveVar[index]) / 3);
      double current = StrictMath.hypot(w[index] / 3, reactiveVar[index] / 3) / VOLTAGE;
      ratios.set(index, finite(current / ratingA));
    }
  }

  private static double finite(double value) {
    if (!Double.isFinite(value)) {
      throw new IllegalArgumentException("Nonfinite network quantity");
    }
    return value;
  }

  private static double positive(double value) {
    if (finite(value) <= 0) {
      throw new IllegalArgumentException("Network rating or squared voltage must be positive");
    }
    return value;
  }
}
