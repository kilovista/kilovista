// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.tariff;

import java.math.BigDecimal;
import java.time.Instant;

public record DemandWindow(Instant start, Instant end, BigDecimal importEnergyWh) {
  public DemandWindow {
    TariffValues.interval(start, end);
    GridEnergyInterval.requireEnergy(importEnergyWh);
  }
}
