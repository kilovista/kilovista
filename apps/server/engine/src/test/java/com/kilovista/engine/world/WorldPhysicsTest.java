// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;

class WorldPhysicsTest {
  @Test
  void novemberDaylight() {
    var sky = ClearSky.clearSkyGhi(Instant.parse("2026-11-07T00:00:00Z"), 60, 1440);
    assertAll(
        "November daylight",
        () -> assertTrue(sky.subList(0, 348).stream().allMatch(v -> v == 0), "Before sunrise"),
        () -> assertEquals(6.36, sky.get(348), "First sunlit minute"),
        () -> assertEquals(317.15, sky.get(600), "Morning peak"),
        () -> assertEquals(29.49, sky.get(890), "Last sunlit minute"),
        () -> assertTrue(sky.subList(891, 1440).stream().allMatch(v -> v == 0), "After sunset"));
  }

  @Test
  void transformerConservesSignedEnergy() {
    var grid = new RadialGrid(2, List.of(1, 0, 1), 400000);
    var base = List.of(400., 800., 1200.);
    double transformerWh = 0;
    double houseWh = 0;
    for (var net : List.of(base, List.of(-4500., 800., -300.))) {
      transformerWh += grid.solve(net, base).transformerW() * WorldTime.STEP_HOURS;
      houseWh += net.stream().mapToDouble(Double::doubleValue).sum() * WorldTime.STEP_HOURS;
    }
    assertEquals(houseWh, transformerWh, "Quarter-hour import and export");
  }

  @Test
  void tenAmpsPerPhase() {
    var reading = new RadialGrid(1, List.of(0), 400000).solve(List.of(6900.), List.of(0.));
    var expected = new RadialGrid.Reading(6900, 0.01725, List.of(0.0625), List.of(0.625));
    assertEquals(expected, reading, "Loading at unity power factor");
  }
}
