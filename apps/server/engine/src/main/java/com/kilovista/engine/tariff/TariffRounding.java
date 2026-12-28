// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.tariff;

import java.math.RoundingMode;
import java.util.Objects;

public record TariffRounding(int rateScale, int calculationScale, RoundingMode calculationMode) {
  public TariffRounding {
    TariffValues.rateScale(rateScale);
    TariffValues.rateScale(calculationScale);
    requireMode(calculationMode);
  }

  private static void requireMode(RoundingMode mode) {
    Objects.requireNonNull(mode, "roundingMode");
    if (mode != RoundingMode.HALF_EVEN
        && mode != RoundingMode.HALF_UP
        && mode != RoundingMode.DOWN) {
      throw new IllegalArgumentException("Tariff rounding supports HALF_EVEN, HALF_UP and DOWN");
    }
  }
}
