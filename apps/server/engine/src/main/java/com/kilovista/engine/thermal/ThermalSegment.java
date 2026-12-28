// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.thermal;

import java.util.Objects;

public record ThermalSegment(
    ThermalTrajectory massTrajectory, ThermalTrajectory airTrajectory, ThermalEnergy energy) {
  public ThermalSegment {
    Objects.requireNonNull(massTrajectory);
    Objects.requireNonNull(airTrajectory);
    Objects.requireNonNull(energy);
    if (massTrajectory.durationSeconds() != airTrajectory.durationSeconds()) {
      throw new IllegalArgumentException("Thermal trajectory durations must agree");
    }
  }
}
