// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

public final class WorldPower {
  public static final double CHARGER_W = 7200;

  public static final double CHARGER_EFFICIENCY = .9;

  private static final double BASE_POWER_FACTOR = .95;

  static final double BASE_VAR_PER_W = StrictMath.tan(StrictMath.acos(BASE_POWER_FACTOR));

  private WorldPower() {}

  /** Lossless grid with unity power factor for all loads except the base demand. */
  public static double transformerVa(double netW, double baseW) {
    return StrictMath.hypot(netW, baseW * BASE_VAR_PER_W);
  }
}
