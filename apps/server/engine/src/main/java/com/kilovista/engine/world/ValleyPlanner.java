// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

/** Mutable transformer forecast for one day-ahead scheduling pass. */
public final class ValleyPlanner {
  private final double[] netW = new double[WorldTime.STEPS];

  private final double[] baseW = new double[WorldTime.STEPS];

  public void addForecast(int step, double net, double base) {
    netW[step] += net;
    baseW[step] += base;
  }

  public void remove(double[] block, int start) {
    for (int i = 0; i < block.length; i++) {
      netW[start + i] -= block[i];
    }
  }

  /** Commit the earliest minimum-peak block and return its start, inclusive of both bounds. */
  public int place(double[] block, int first, int last) {
    if (first > last) {
      throw new IllegalArgumentException("Expected a non-empty start window");
    }
    int best = first;
    double bestVa = Double.POSITIVE_INFINITY;
    for (int start = first; start <= last; start++) {
      double peakVa = blockPeakVa(block, start);
      if (peakVa < bestVa) {
        bestVa = peakVa;
        best = start;
      }
    }
    for (int i = 0; i < block.length; i++) {
      netW[best + i] += block[i];
    }
    return best;
  }

  private double blockPeakVa(double[] block, int start) {
    double peakVa = 0;
    for (int i = 0; i < block.length; i++) {
      int step = start + i;
      double va = WorldPower.transformerVa(netW[step] + block[i], baseW[step]);
      peakVa = Math.max(peakVa, va);
    }
    return peakVa;
  }
}
