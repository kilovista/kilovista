// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

/** Usable energy at interval start and mean AC power, positive when charging. */
public record WorldBattery(double startWh, double powerW) {
  private static final double CAPACITY_WH = 5000;

  private static final double LIMIT_W = 2500;

  private static final double EFFICIENCY = StrictMath.sqrt(0.9);

  static final double INITIAL_WH = CAPACITY_WH * 0.2;

  static WorldBattery dispatch(double startWh, double demandW, int step) {
    double powerW = 0;
    if (demandW < 0) {
      double roomW = (CAPACITY_WH - startWh) / (WorldTime.STEP_HOURS * EFFICIENCY);
      powerW = Math.min(Math.min(-demandW, LIMIT_W), roomW);
    } else if (step >= WorldTime.EVENING_STEP && step < WorldTime.NIGHT_STEP) {
      double availableW = startWh * EFFICIENCY / WorldTime.STEP_HOURS;
      powerW = -Math.min(Math.min(demandW, LIMIT_W), availableW);
    }
    return new WorldBattery(startWh, powerW);
  }

  public double endWh() {
    double storedW = powerW >= 0 ? powerW * EFFICIENCY : powerW / EFFICIENCY;
    return Math.clamp(startWh + storedW * WorldTime.STEP_HOURS, 0, CAPACITY_WH);
  }
}
