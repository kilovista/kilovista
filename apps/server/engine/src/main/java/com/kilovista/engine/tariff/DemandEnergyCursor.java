// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.tariff;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

final class DemandEnergyCursor {
  private final List<GridEnergyInterval> intervals;

  private int index;

  DemandEnergyCursor(List<GridEnergyInterval> intervals) {
    this.intervals = intervals;
  }

  BigDecimal energy(Instant end) {
    BigDecimal total = BigDecimal.ZERO;
    while (index < intervals.size() && intervals.get(index).start().isBefore(end)) {
      GridEnergyInterval interval = intervals.get(index);
      if (interval.end().isAfter(end)) {
        throw new IllegalArgumentException("Grid energy crosses a fixed demand window boundary");
      }
      total = total.add(interval.importEnergyWh());
      index++;
    }
    return total;
  }
}
