// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine;

import com.kilovista.engine.RivalMatch.Game;
import com.kilovista.engine.RivalMatch.Plan;
import com.kilovista.engine.RivalMatch.Result;
import com.kilovista.engine.RivalMatch.Step;
import com.kilovista.engine.RivalMatch.Work;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import org.openjdk.jmh.annotations.Benchmark;
import org.openjdk.jmh.annotations.BenchmarkMode;
import org.openjdk.jmh.annotations.Mode;
import org.openjdk.jmh.annotations.OutputTimeUnit;
import org.openjdk.jmh.annotations.Param;
import org.openjdk.jmh.annotations.Scope;
import org.openjdk.jmh.annotations.Setup;
import org.openjdk.jmh.annotations.State;

@State(Scope.Benchmark)
@BenchmarkMode(Mode.AverageTime)
@OutputTimeUnit(TimeUnit.MILLISECONDS)
public class RivalBenchmark {
  private static final UUID ID = new UUID(0, 1);

  private static final RivalMatch MATCH = new RivalMatch();

  @Param({"empty", "attentive"})
  private String player = "empty";

  private Inputs inputs = EMPTY;

  // Prepare each history once in the task JVM, outside the timed operations.
  private record Inputs(Game game, Work first, Work last, List<List<Result>> rounds) {
    static Inputs prepare(Game game) {
      var start = MATCH.next(ID, game, List.of());
      var one = start.work().stream().map(Work::run).toList();
      var second = MATCH.next(ID, game, List.of(one));
      var two = second.work().stream().map(Work::run).toList();
      var rounds = List.of(one, two);
      var end = MATCH.next(ID, game, rounds);
      return new Inputs(game, start.work().getFirst(), end.work().getFirst(), rounds);
    }
  }

  private static final String SYNC = "sync";

  private static final Plan NONE = new Plan(List.of(), "half", SYNC);

  private static final Plan BOTH = new Plan(List.of("CA", "CB"), "full", SYNC);

  private static final Plan STORAGE = new Plan(List.of("CA", "CB", "BA", "BB"), "full", SYNC);

  private static final Inputs EMPTY =
      Inputs.prepare(new Game(Collections.nCopies(4, NONE), NONE, 1));

  private static final Inputs ATTENTIVE =
      Inputs.prepare(
          new Game(
              List.of(BOTH, BOTH, STORAGE, STORAGE),
              new Plan(List.of("CA", "CB", "BA", "BB", "TS"), "full", SYNC),
              2));

  @Setup
  public void prepare() {
    inputs = "empty".equals(player) ? EMPTY : ATTENTIVE;
  }

  @Benchmark
  public Result roundOne() {
    return inputs.first().run();
  }

  @Benchmark
  public Result lastRound() {
    return inputs.last().run();
  }

  @Benchmark
  public Step afterOne() {
    return MATCH.next(ID, inputs.game(), inputs.rounds().subList(0, 1));
  }

  @Benchmark
  public Step afterTwo() {
    return MATCH.next(ID, inputs.game(), inputs.rounds());
  }
}
