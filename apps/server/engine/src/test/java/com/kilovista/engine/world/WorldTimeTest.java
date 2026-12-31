// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;

class WorldTimeTest {
  @Test
  void rejectsDaysWithMissingOrRepeatedQuarters() {
    for (var date : List.of(LocalDate.of(2026, 3, 28), LocalDate.of(2026, 10, 24))) {
      assertThrows(IllegalArgumentException.class, () -> WorldTime.noon(date), date.toString());
    }
  }

  @Test
  void earlierQuartersWrapBeforeMidnight() {
    assertEquals(95, WorldTime.localQuarter(-49), "23:45 on the previous day");
  }

  @Test
  void arrivalAndDepartureAreRelativeToTheChosenDay() {
    var car = new WorldEstate.Car(22, 72, 10_000, 0);
    for (var season : Season.YEAR) {
      var times = List.of(car.arrival(season.start()), car.departure(season.start()));
      assertEquals(
          List.of("17:30", "06:00"),
          times.stream().map(t -> t.atZone(WorldTime.ZONE).toLocalTime().toString()).toList(),
          season.name());
    }
  }

  @Test
  void invalidVisitsCannotIndexOutsideTheDay() {
    assertThrows(IllegalArgumentException.class, () -> new WorldEstate.Car(20, 97, 5000, 0));
  }
}
