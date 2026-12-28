// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.tariff;

import java.math.BigDecimal;
import java.util.List;

public record DemandBill(
    String currency,
    List<DemandWindow> windows,
    List<DemandPeriodCharge> periods,
    BigDecimal calculatedCharge) {
  public DemandBill {
    currency = TariffValues.currency(currency);
    windows = List.copyOf(windows);
    periods = List.copyOf(periods);
    GridEnergyInterval.requireEnergy(calculatedCharge);
  }
}
