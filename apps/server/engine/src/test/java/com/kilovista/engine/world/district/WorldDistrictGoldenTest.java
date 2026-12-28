// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import static org.junit.jupiter.api.Assertions.assertEquals;

import com.kilovista.engine.world.WorldScenario;
import com.kilovista.engine.world.WorldScenario.Timers;
import com.kilovista.engine.world.district.WorldDistrictRun.Step;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.StringJoiner;
import java.util.function.ToDoubleFunction;
import org.junit.jupiter.api.Test;

class WorldDistrictGoldenTest {
  private static final DateTimeFormatter CLOCK =
      DateTimeFormatter.ofPattern("HH:mm", Locale.ROOT).withZone(ZoneId.of("Europe/Warsaw"));

  @Test
  void defaultDistrict() {
    String expected =
        """
        0.0 SYNCHRONISED 0.9483 18:30 0.9677 18:30 0.8889 18:45 0.3631 17:45 92 5559.18
        0.0 STAGGERED    0.9483 18:30 0.9677 18:30 0.8889 18:45 0.3631 17:45 92 5559.18
        0.0 COORDINATED  0.9483 18:30 0.9677 18:30 0.8889 18:45 0.3631 17:45 92 5559.18
        0.5 SYNCHRONISED 0.7280 19:00 0.7599 19:30 0.6741 18:30 0.3055 17:45 92 5177.82
        0.5 STAGGERED    0.7280 19:00 0.7599 19:30 0.6741 18:30 0.3055 17:45 92 5177.82
        0.5 COORDINATED  0.7280 19:00 0.7599 19:30 0.6741 18:30 0.3055 17:45 92 5177.82
        1.0 SYNCHRONISED 1.0527 22:00 1.0269 22:00 1.0064 22:00 0.4000 22:00 92 4762.24
        1.0 STAGGERED    0.5724 00:30 0.5689 02:00 0.5929 00:30 0.2969 00:15 92 4762.24
        1.0 COORDINATED  0.5493 19:00 0.5268 19:00 0.5142 19:00 0.2393 23:30 92 4762.24""";
    var rows = new StringJoiner("\n");
    for (double share : List.of(0.0, 0.5, 1.0)) {
      for (var timers : Timers.values()) {
        var scenario = new WorldScenario(2026, WorldDistrict.HOUSES, share, timers, 0);
        var run = WorldDistrictRun.simulate(scenario);
        rows.add(
            String.format(
                Locale.ROOT,
                "%.1f %-12s %s %s %s %s %d %.2f",
                share,
                timers,
                peak(run, Step::substationRatio),
                peak(run, s -> s.estateA().transformerRatio()),
                peak(run, s -> s.estateB().transformerRatio()),
                peak(run, s -> s.block().connectionRatio()),
                run.carsReady(),
                run.cost()));
      }
    }
    assertEquals(expected, rows.toString(), "Substation, A, B, C, ready cars and bill");
  }

  private static String peak(WorldDistrictRun run, ToDoubleFunction<Step> ratio) {
    var peak = run.steps().stream().max(Comparator.comparingDouble(ratio)).orElseThrow();
    return String.format(
        Locale.ROOT, "%.4f %s", ratio.applyAsDouble(peak), CLOCK.format(peak.start()));
  }
}
