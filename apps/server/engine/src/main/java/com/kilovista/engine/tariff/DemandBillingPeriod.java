// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.tariff;

import java.time.Instant;

public record DemandBillingPeriod(Instant start, Instant end) {
  public DemandBillingPeriod {
    TariffValues.interval(start, end);
  }
}
