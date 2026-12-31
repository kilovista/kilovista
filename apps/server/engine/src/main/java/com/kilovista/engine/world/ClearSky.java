// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.TreeSet;
import java.util.stream.IntStream;

/** Clear-sky global horizontal irradiance held between samples. */
public final class ClearSky {
  private static final long MINUTE_MS = 60_000;

  private static final long HOUR_MS = 3_600_000;

  private ClearSky() {}

  /** Returns means of the held clear-sky GHI samples on the requested time grid. */
  public static List<Double> clearSkyGhi(Instant start, int stepSeconds, int steps) {
    var end = start.plusSeconds((long) stepSeconds * steps);
    long endMillis = end.toEpochMilli();
    var times = knots(start.toEpochMilli(), endMillis);
    var totals = new double[steps];
    for (int index = 0; index < times.size(); index++) {
      long current = times.get(index);
      long next = index + 1 < times.size() ? times.get(index + 1) : endMillis;
      long from = Math.floorDiv(current, 1000) - start.getEpochSecond();
      long to = Math.floorDiv(next, 1000) - start.getEpochSecond();
      accumulateGhi(totals, from, to, stepSeconds, sample(current, next));
    }
    return IntStream.range(0, steps).mapToObj(index -> totals[index] / stepSeconds).toList();
  }

  private static void accumulateGhi(
      double[] totals, long from, long to, int stepSeconds, double ghi) {
    int first = (int) (from / stepSeconds);
    int last = (int) ((to - 1) / stepSeconds);
    for (int step = first; step <= last; step++) {
      long overlapStart = Math.max(from, (long) step * stepSeconds);
      long overlapEnd = Math.min(to, (step + 1L) * stepSeconds);
      totals[step] += ghi * (overlapEnd - overlapStart);
    }
  }

  private static List<Long> knots(long start, long end) {
    var times = new TreeSet<Long>();
    times.add(start);
    for (long millis = (Math.floorDiv(start, HOUR_MS) + 1) * HOUR_MS;
        millis < end;
        millis += HOUR_MS) {
      times.add(millis);
    }
    long first = (Math.floorDiv(start, MINUTE_MS) + 1) * MINUTE_MS;
    boolean before = SolarPosition.cosineZenith(first - MINUTE_MS) > 0;
    for (long millis = first; millis < end; millis += MINUTE_MS) {
      boolean up = SolarPosition.cosineZenith(millis) > 0;
      if (up && !before) {
        times.add(millis);
      } else if (!up && before && millis - MINUTE_MS >= start) {
        times.add(millis - MINUTE_MS);
      }
      before = up;
    }
    return new ArrayList<>(times);
  }

  private static boolean sunlit(long start, long end) {
    if (SolarPosition.cosineZenith(start) <= 0) {
      return false;
    }
    for (long millis = (Math.floorDiv(start, MINUTE_MS) + 1) * MINUTE_MS;
        millis < end;
        millis += MINUTE_MS) {
      if (SolarPosition.cosineZenith(millis) <= 0) {
        return false;
      }
    }
    return true;
  }

  private static double sample(long start, long end) {
    long middle = (start + end) / 2;
    return sunlit(start, end) ? ghiAt(middle) : 0;
  }

  /** Instantaneous clear-sky horizontal irradiance in W/m² at a Unix millisecond. */
  public static double ghiAt(long middle) {
    double cosine = SolarPosition.cosineZenith(middle);
    if (cosine <= 0) {
      return 0;
    }
    int day = SolarPosition.dayOfYear(middle);
    double zenith = (StrictMath.acos(cosine) * 180) / Math.PI;
    double airMass =
        StrictMath.exp(-100.0 / 8434.5)
            / (cosine + 0.50572 * StrictMath.pow(96.07995 - zenith, -1.6364));
    double beam = StrictMath.pow(0.7, StrictMath.pow(airMass, 0.678));
    double extraterrestrial = 1353 * (1 + 0.033 * StrictMath.cos((2 * Math.PI * day) / 365));
    double diffuse = Math.max(0, 0.271 - 0.294 * beam);
    double dni = rounded(extraterrestrial * beam);
    double dhi = rounded(extraterrestrial * cosine * diffuse);
    return rounded(dni * cosine + dhi);
  }

  private static double rounded(double value) {
    return Math.floor(value * 100 + 0.5) / 100;
  }
}
