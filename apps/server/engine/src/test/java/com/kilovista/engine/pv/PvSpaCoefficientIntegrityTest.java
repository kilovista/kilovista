// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;

import java.lang.invoke.MethodHandles;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

class PvSpaCoefficientIntegrityTest {
  @Test
  void matchesEveryPrivatelyStoredNumericTableEntryInPublishedRowOrder()
      throws ReflectiveOperationException {
    assertAll(
        () ->
            assertEquals(
                PvSpaReferenceCases.heliocentricCoefficients("L", 6),
                heliocentric("LONGITUDE"),
                "Table A4.2 longitude groups"),
        () ->
            assertEquals(
                PvSpaReferenceCases.heliocentricCoefficients("B", 2),
                heliocentric("LATITUDE"),
                "Table A4.2 latitude groups"),
        () ->
            assertEquals(
                PvSpaReferenceCases.heliocentricCoefficients("R", 5),
                heliocentric("RADIUS"),
                "Table A4.2 radius groups"),
        () ->
            assertEquals(
                PvSpaReferenceCases.nutationCoefficients(),
                nutation(),
                "All 63 Table A4.3 nutation rows"));
  }

  private static List<Double> heliocentric(String name) throws ReflectiveOperationException {
    var lookup = MethodHandles.privateLookupIn(PvSpaHeliocentric.class, MethodHandles.lookup());
    double[][][] groups =
        (double[][][])
            lookup.findStaticVarHandle(PvSpaHeliocentric.class, name, double[][][].class).get();
    List<Double> values = new ArrayList<>();
    for (double[][] rows : groups) {
      append(rows, values);
    }
    return values;
  }

  private static List<Double> nutation() throws ReflectiveOperationException {
    var lookup = MethodHandles.privateLookupIn(PvSpaNutation.class, MethodHandles.lookup());
    double[][] rows =
        (double[][])
            lookup.findStaticVarHandle(PvSpaNutation.class, "TERMS", double[][].class).get();
    List<Double> values = new ArrayList<>();
    append(rows, values);
    return values;
  }

  private static void append(double[][] rows, List<Double> values) {
    for (double[] row : rows) {
      for (double value : row) {
        values.add(value);
      }
    }
  }
}
