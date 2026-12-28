// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

class ClearSkyTest {
  @Test
  void campaignHoldsTheHourlyMidpointWhileQuarterSamplesFall() {
    var start = Season.SUMMER.start().plusSeconds(6 * 3600);
    double held = ClearSky.ghiAt(start.plusSeconds(1800).toEpochMilli());
    var samples = ClearSky.clearSkyGhi(start, 900, 4);
    var quarters =
        IntStream.range(0, 4)
            .mapToObj(i -> ClearSky.ghiAt(start.plusSeconds(450 + 900L * i).toEpochMilli()))
            .toList();
    assertAll(
        () ->
            assertTrue(
                samples.stream().allMatch(value -> Math.abs(value - held) <= 1e-10),
                "Hourly samples"),
        () ->
            assertTrue(
                IntStream.range(1, 4).allMatch(i -> quarters.get(i) < quarters.get(i - 1)),
                "Evening decline"),
        () -> assertTrue(quarters.getLast() > 0, "Sun still up"),
        () ->
            assertEquals(
                0, ClearSky.ghiAt(start.plusSeconds(6 * 3600).toEpochMilli()), "Midnight"));
  }
}
