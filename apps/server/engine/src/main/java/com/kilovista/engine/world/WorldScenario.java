// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import java.util.Objects;

/** Inputs for one synthetic noon-to-noon estate run. */
public record WorldScenario(
    long seed, int houseCount, double nightShare, Timers timers, double batteryShare) {
  public enum Timers {
    SYNCHRONISED,
    STAGGERED,
    COORDINATED
  }

  public WorldScenario {
    if (houseCount <= 0) {
      throw new IllegalArgumentException("Expected a positive house count");
    }
    nightShare = checkedShare(nightShare, 20);
    Objects.requireNonNull(timers);
    batteryShare = checkedShare(batteryShare, 4);
  }

  private static double checkedShare(double share, int divisions) {
    long ticks = Math.round(share * divisions);
    double rounded = ticks / (double) divisions;
    // Accept both 3 / 20.0 and 3 * 0.05, which differ by one floating-point step.
    boolean onGrid = share == rounded || share == ticks * (1.0 / divisions);
    if (ticks < 0 || ticks > divisions || !onGrid) {
      throw new IllegalArgumentException("Expected a share in steps of 1/" + divisions);
    }
    return rounded;
  }
}
