// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine;

import com.kilovista.engine.world.cases.CaseReplays;
import java.util.List;
import java.util.Map;
import org.jspecify.annotations.Nullable;

public final class WorldCases {
  private WorldCases() {}

  public static final List<String> IDS =
      List.of(
          "eight-cars",
          "before-the-frost",
          "east-west-roof",
          "dearest-quarter-hour",
          "nurse-on-call");

  public static Replay replay(String id) {
    return CaseReplays.build(id);
  }

  public record Replay(
      String id,
      int stepMinutes,
      int startStep,
      int endStep,
      List<Setting> settings,
      List<Goal> goals,
      Map<String, List<Long>> facts,
      List<Choice> choices) {
    public Replay {
      settings = List.copyOf(settings);
      goals = List.copyOf(goals);
      facts = Snapshots.series(facts);
      choices = List.copyOf(choices);
    }
  }

  public record Setting(String key, List<?> values) {
    public Setting {
      values = List.copyOf(values);
    }
  }

  public record Goal(String key, double limit, String comparison) {}

  public record Choice(
      List<Integer> positions,
      List<Score> scores,
      Map<String, List<Long>> series,
      Map<String, Integer> details,
      String year) {
    public Choice {
      positions = List.copyOf(positions);
      scores = List.copyOf(scores);
      series = Snapshots.series(series);
      details = Snapshots.ordered(details);
    }
  }

  public record Score(double value, boolean earned, @Nullable Cause cause) {}

  public record Cause(String key, int step, double amount, int subject) {}
}
