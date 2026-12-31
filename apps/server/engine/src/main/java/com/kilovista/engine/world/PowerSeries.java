// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import java.util.Arrays;
import org.jspecify.annotations.Nullable;

/** Immutable AC power readings in watts. Indexing the hot replay path requires no boxing. */
public final class PowerSeries {
  private final double[] watts;

  public PowerSeries(double... values) {
    watts = values.clone();
  }

  public int size() {
    return watts.length;
  }

  public double at(int step) {
    return watts[step];
  }

  public double[] toArray() {
    return watts.clone();
  }

  @Override
  public boolean equals(@Nullable Object other) {
    return this == other
        || (other instanceof PowerSeries series && Arrays.equals(watts, series.watts));
  }

  @Override
  public int hashCode() {
    return Arrays.hashCode(watts);
  }
}
