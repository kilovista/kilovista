// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.tariff;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Currency;
import java.util.Objects;
import java.util.regex.Pattern;

final class TariffValues {
  static final int MAX_VALUES = 200_000;

  private static final Instant FIRST = Instant.parse("0000-01-01T00:00:00Z");

  private static final Instant LIMIT = Instant.parse("+10000-01-01T00:00:00Z");

  private static final Pattern CURRENCY_PATTERN = Pattern.compile("^[A-Z]{3}$");

  private TariffValues() {}

  static void instant(Instant value) {
    Objects.requireNonNull(value, "instant");
    if (!value.equals(value.truncatedTo(ChronoUnit.SECONDS))
        || value.isBefore(FIRST)
        || !value.isBefore(LIMIT)) {
      throw new IllegalArgumentException(
          "Tariff instants require whole UTC seconds in four-digit years");
    }
  }

  static void interval(Instant start, Instant end) {
    instant(start);
    instant(end);
    if (!start.isBefore(end)) {
      throw new IllegalArgumentException("Tariff interval must have positive duration");
    }
  }

  static String currency(String value) {
    Objects.requireNonNull(value, "currency");
    if (!CURRENCY_PATTERN.matcher(value).matches()) {
      throw new IllegalArgumentException("Tariff currency requires an uppercase ISO 4217 code");
    }
    Currency.getInstance(value);
    return value;
  }

  static void rateScale(int scale) {
    if (scale < 0 || scale > 18) {
      throw new IllegalArgumentException("Tariff rate scale must be between zero and eighteen");
    }
  }

  static void amount(BigDecimal value) {
    Objects.requireNonNull(value, "amount");
    if (value.scale() > 18 || (long) value.precision() - value.scale() > 64 || value.signum() < 0) {
      throw new IllegalArgumentException("Tariff amount exceeds decimal precision bounds");
    }
  }
}
