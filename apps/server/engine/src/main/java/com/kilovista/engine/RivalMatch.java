// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine;

import com.kilovista.engine.world.Season;
import com.kilovista.engine.world.district.Finale;
import com.kilovista.engine.world.district.Rival;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ForkJoinPool;
import java.util.stream.IntStream;

/** Public campaign boundary. Only independent numeric work leaves the coordinator. */
public final class RivalMatch {
  public static final String VERSION = "1";

  private final Rival rival = new Rival();

  public record Plan(List<String> items, String night, String timers) {
    private Finale parse(String season) {
      try {
        if (!List.of("half", "full").contains(night)
            || !List.of("sync", "spread").contains(timers)) {
          throw new IllegalArgumentException(season);
        }
        return Finale.from(
            new WorldCampaign.Settings(
                season, items, "full".equals(night), "spread".equals(timers)));
      } catch (IllegalArgumentException invalid) {
        throw new IllegalArgumentException(season, invalid);
      }
    }
  }

  public record Game(List<Plan> seasons, Plan finale, int seed) {
    private Rival.Game parse() {
      if (seed <= 0) {
        throw new IllegalArgumentException("SEED");
      }
      if (seasons.size() != Season.values().length) {
        throw new IllegalArgumentException("GAME");
      }
      return new Rival.Game(
          IntStream.range(0, 4)
              .mapToObj(i -> seasons.get(i).parse(List.of(Season.values()).get(i).name()))
              .toList(),
          finale.parse("FINALE"));
    }
  }

  public record Work(String version, UUID id, int round, int portion, Finale.Portion task) {
    public boolean accepts(Result result) {
      return id.equals(result.id())
          && round == result.round()
          && portion == result.portion()
          && version.equals(result.version())
          && task.accepts(result.slices());
    }

    public Result run() {
      if (!VERSION.equals(version)) {
        throw new IllegalArgumentException("Incompatible rival rules");
      }
      return new Result(version, id, round, portion, task.run());
    }
  }

  public record Result(String version, UUID id, int round, int portion, List<Finale.Slice> slices) {
    public Result {
      slices = List.copyOf(slices);
    }
  }

  public record Step(
      List<Work> work,
      Optional<Rival.Answer> answer,
      int start,
      int left,
      int bestSafe,
      int days) {}

  public record Advice(String version, int best, Optional<Suggestion> change) {}

  public record Suggestion(int gain, List<Integer> days, List<Rival.Change> changes) {}

  public Advice advice(Game game, ForkJoinPool pool) {
    return rival.advice(game.parse(), game.seed(), pool);
  }

  public void validate(Game game) {
    rival.validate(game.parse());
  }

  public Step next(UUID id, Game game, List<List<Result>> rounds) {
    var step =
        rival.next(
            game.parse(),
            game.seed(),
            rounds.stream().map(r -> r.stream().map(Result::slices).toList()).toList());
    return new Step(
        IntStream.range(0, step.work().size())
            .mapToObj(i -> new Work(VERSION, id, rounds.size() + 1, i, step.work().get(i)))
            .toList(),
        step.answer(),
        step.start(),
        step.left(),
        step.bestSafe(),
        step.days());
  }
}
