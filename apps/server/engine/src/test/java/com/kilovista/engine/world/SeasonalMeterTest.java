// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import org.junit.jupiter.api.Test;

class SeasonalMeterTest {
  private static final WorldEstate EXTENDED =
      WorldEstate.generate(2026, 80)
          .seasonal(
              Season.SUMMER,
              Season.SUMMER.forecast(),
              Campaign.RIVERSIDE.installed(15, true, 4, false));

  @Test
  void batterySharesCountHomesOnly() {
    for (double share : List.of(.25, .50, .75, 1.0)) {
      long total =
          EXTENDED.houses().stream().filter(h -> EXTENDED.hasBattery(h.id(), share)).count();
      assertEquals(Math.round(84 * share), total, "Only 84 homes can receive a battery");
    }
  }

  @Test
  void secondCarMetersAreAlwaysExcluded() {
    for (int id = 80; id < 92; id++) {
      assertFalse(EXTENDED.hasBattery(id, 1), "The owner's meter already represents this house");
    }
  }

  @Test
  void newSolarRoofsPrecedeUnpoweredRoofs() {
    for (var house : EXTENDED.houses()) {
      if (EXTENDED.hasBattery(house.id(), .75)) {
        assertTrue(house.hasPv(), "All 63 batteries go to one of the 72 solar roofs");
      }
    }
  }
}
