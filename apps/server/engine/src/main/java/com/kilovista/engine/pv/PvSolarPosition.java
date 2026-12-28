// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

public record PvSolarPosition(double zenithDegrees, double azimuthDegrees) {
  public PvSolarPosition {
    PvChecks.range(zenithDegrees, 0, 180, "zenithDegrees");
    PvChecks.range(azimuthDegrees, 0, 360, "azimuthDegrees");
    PvChecks.below(azimuthDegrees, 360, "azimuthDegrees");
  }
}
