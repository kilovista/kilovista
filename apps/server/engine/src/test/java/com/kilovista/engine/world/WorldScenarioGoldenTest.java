// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.kilovista.engine.world.WorldScenario.Timers;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.StringJoiner;
import org.junit.jupiter.api.Test;

class WorldScenarioGoldenTest {
  private static final DateTimeFormatter CLOCK =
      DateTimeFormatter.ofPattern("HH:mm", Locale.ROOT).withZone(WorldTime.ZONE);

  @Test
  void valleyFillingMatchesOrBeatsStaggeringAtFullNightShare() {
    for (double batteries : List.of(0.0, 0.5)) {
      var staggered =
          WorldRun.simulate(new WorldScenario(2026, 80, 1, Timers.STAGGERED, batteries));
      var coordinated =
          WorldRun.simulate(new WorldScenario(2026, 80, 1, Timers.COORDINATED, batteries));
      assertTrue(
          coordinated.nightPeak().ratio() <= staggered.nightPeak().ratio(),
          "Valley filling limits the night peak in the default estate");
    }
  }

  @Test
  void defaultEstateLevers() {
    String expected =
        """
        0.0 0.0 SYNCHRONISED 0.9677 18:30 0.2466 07:30 48 0 0 2601.13
        0.0 0.0 STAGGERED    0.9677 18:30 0.2466 07:30 48 0 0 2601.13
        0.0 0.0 COORDINATED  0.9677 18:30 0.2466 07:30 48 0 0 2601.13
        0.0 0.5 SYNCHRONISED 0.7599 19:30 0.6138 22:00 48 0 0 2391.31
        0.0 0.5 STAGGERED    0.7599 19:30 0.3647 00:45 48 0 0 2391.31
        0.0 0.5 COORDINATED  0.7599 19:30 0.2466 07:30 48 0 0 2391.31
        0.0 1.0 SYNCHRONISED 0.5268 19:00 1.0269 22:00 48 0 0 2158.53
        0.0 1.0 STAGGERED    0.5268 19:00 0.5689 02:00 48 0 0 2158.53
        0.0 1.0 COORDINATED  0.5268 19:00 0.3468 03:45 48 0 0 2158.53
        0.5 0.0 SYNCHRONISED 0.9574 18:45 0.2466 07:30 48 0 0 2527.75
        0.5 0.0 STAGGERED    0.9574 18:45 0.2466 07:30 48 0 0 2527.75
        0.5 0.0 COORDINATED  0.9574 18:45 0.2466 07:30 48 0 0 2527.75
        0.5 0.5 SYNCHRONISED 0.7599 19:30 0.6138 22:00 48 0 0 2317.93
        0.5 0.5 STAGGERED    0.7599 19:30 0.3647 00:45 48 0 0 2317.93
        0.5 0.5 COORDINATED  0.7599 19:30 0.2466 07:30 48 0 0 2317.93
        0.5 1.0 SYNCHRONISED 0.5268 19:00 1.0269 22:00 48 0 0 2085.15
        0.5 1.0 STAGGERED    0.5268 19:00 0.5689 02:00 48 0 0 2085.15
        0.5 1.0 COORDINATED  0.5268 19:00 0.3468 03:45 48 0 0 2085.15""";
    var rows = new StringJoiner("\n");
    for (double batteries : List.of(0.0, 0.5)) {
      for (double night : List.of(0.0, 0.5, 1.0)) {
        for (var timers : WorldScenario.Timers.values()) {
          var scenario = new WorldScenario(2026, 80, night, timers, batteries);
          rows.add(row(WorldRun.simulate(scenario)));
        }
      }
    }
    assertEquals(expected, rows.toString(), "Peaks, departures and estate bill in price units");
  }

  private static String row(WorldRun run) {
    return String.format(
        Locale.ROOT,
        "%.1f %.1f %-12s %.4f %s %.4f %s %d %d %d %.2f",
        run.scenario().batteryShare(),
        run.nightShare(),
        run.scenario().timers(),
        run.eveningPeak().ratio(),
        CLOCK.format(run.eveningPeak().start()),
        run.nightPeak().ratio(),
        CLOCK.format(run.nightPeak().start()),
        run.cars().stream().filter(WorldRun.CarResult::ready).count(),
        run.cars().stream().filter(WorldRun.CarResult::forced).count(),
        run.dayRateFallbacks(),
        run.estateCost());
  }
}
