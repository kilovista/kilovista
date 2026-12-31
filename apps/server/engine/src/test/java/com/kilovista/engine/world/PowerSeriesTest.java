// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;

import org.junit.jupiter.api.Test;

class PowerSeriesTest {
  @Test
  void neitherInputNorExportedBuffersCanChangeAReading() {
    var source = new double[] {8, -3};
    var flow = new PowerSeries(source);
    source[0] = 9;
    flow.toArray()[1] = 4;
    var copy = new PowerSeries(8, -3);
    assertAll(
        () -> assertEquals(2, flow.size(), "Samples"),
        () -> assertEquals(8, flow.at(0), "Source isolated"),
        () -> assertEquals(-3, flow.at(1), "Export isolated"),
        () -> assertEquals(copy, flow, "Value equality"),
        () -> assertEquals(copy.hashCode(), flow.hashCode(), "Equal hash codes"),
        () -> assertNotEquals(new PowerSeries(source), flow, "Different input"));
  }
}
