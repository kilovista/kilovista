// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Objects;

final class PvChecks {

  private static final Instant FIRST = Instant.parse("2000-01-01T00:00:00Z");

  private static final Instant LIMIT = Instant.parse("2101-01-01T00:00:00Z");

  private PvChecks() {}

  static void range(double value, double minimum, double maximum, String name) {
    if (!Double.isFinite(value) || value < minimum || value > maximum) {
      throw new IllegalArgumentException(name + " is outside the admitted range");
    }
  }

  static void below(double value, double maximum, String name) {
    if (value >= maximum) {
      throw new IllegalArgumentException(name + " must be below " + maximum);
    }
  }

  static void instant(Instant value, String name) {
    Objects.requireNonNull(value, name);
    if (!value.equals(value.truncatedTo(ChronoUnit.SECONDS))
        || value.isBefore(FIRST)
        || !value.isBefore(LIMIT)) {
      throw new IllegalArgumentException(
          name + " needs whole seconds in UTC years 2000 through 2100");
    }
  }

  static void midpoint(Instant value) {
    Objects.requireNonNull(value, "midpoint");
    if (value.isBefore(FIRST) || !value.isBefore(LIMIT)) {
      throw new IllegalArgumentException("midpoint needs UTC years 2000 through 2100");
    }
  }
}
