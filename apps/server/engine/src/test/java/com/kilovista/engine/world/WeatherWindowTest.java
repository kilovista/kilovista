// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.List;
import org.junit.jupiter.api.Test;

class WeatherWindowTest {
  @Test
  void aMildEveningFrontStillEndsAtTen() {
    var day = WorldDay.eveningFront(-1.5, .3, 0);
    for (int step : List.of(19, 20, 39, 40)) {
      double offset = step == 20 || step == 39 ? -1.5 : 0;
      assertEquals(
          Season.WINTER.outdoorC(step) + offset,
          Season.WINTER.outdoorC(step, day),
          "Front timing is independent of intensity");
    }
  }

  @Test
  void aColdDailyOffsetAppliesBeforeAndAfterTheEveningPeak() {
    var winter = Season.WINTER;
    for (double offset : List.of(-2.01, -2.0, -1.99, -12.0)) {
      var day = new WorldDay(offset, .3, 0);
      for (int step : List.of(19, 20, 39, 40)) {
        assertEquals(
            winter.outdoorC(step) + offset,
            winter.outdoorC(step, day),
            "An ordinary daily offset must not select the cold front");
      }
    }
  }
}
