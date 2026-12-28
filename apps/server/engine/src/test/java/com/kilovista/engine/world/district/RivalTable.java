// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import com.kilovista.engine.world.Season;
import com.kilovista.engine.world.district.Finale.Portion;
import com.kilovista.engine.world.district.Finale.Scores;
import com.kilovista.engine.world.district.Finale.Slice;
import com.kilovista.engine.world.district.FinaleStudy.Row;
import com.kilovista.engine.world.district.Rival.Game;
import java.io.PrintStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.ForkJoinPool;
import java.util.stream.IntStream;

public final class RivalTable {
  private static final int BASE = 1;

  private static final int COMPARISONS = 11;

  private static final PrintStream OUT = System.out;

  private final Rival rival = new Rival();

  private final List<FinaleStudy.Start> starts = FinaleStudy.starts();

  private final List<Integer> moves = new ArrayList<>();

  private final int[] reference = new int[16384];

  private final List<Integer> winners = new ArrayList<>();

  private final List<Game> players = new ArrayList<>();

  private final Map<Game, Integer> weights = new LinkedHashMap<>();

  private int one;

  private int more;

  private int exact;

  private long work;

  private long exhaustive;

  private static double seconds(long start) {
    return (System.nanoTime() - start) / 1e9;
  }

  public static void main(String[] args) {
    long start = System.nanoTime();
    var table = new RivalTable();
    if (List.of(args).contains("stage")) {
      try (var pool = new ForkJoinPool(14)) {
        table.trial(BASE, pool);
      }
      return;
    }
    if (List.of(args).contains("timing")) {
      try (var pool = new ForkJoinPool(14)) {
        table.trial(BASE, pool);
      }
      table.benchmark();
      return;
    }
    try (var pool = new ForkJoinPool(14)) {
      for (int seed = 1; seed <= 21; seed++) {
        table.trial(seed, pool);
      }
    }
    table.report();
    OUT.printf(Locale.ROOT, "Total %.3fs%n", seconds(start));
  }

  private void report() {
    moves.sort(null);
    OUT.printf(Locale.ROOT, "Exact %d/8547 plan-days %d/%d%n", exact, work, exhaustive);
    OUT.printf(
        Locale.ROOT,
        "Seeds 2-21 absolute movement median %d max %d mean %.2f one %d more %d / %d%n",
        moves.get(570),
        moves.getLast(),
        moves.stream().mapToInt(i -> i).average().orElseThrow(),
        one,
        more,
        moves.size());
  }

  private void trial(int seed, ForkJoinPool pool) {
    long start = System.nanoTime();
    var plans =
        IntStream.range(0, 16384).filter(i -> (i & 14) != 14).mapToObj(Finale::plan).toList();
    var scores = Finale.evaluate(plans, seed, 1000, pool);
    var safe = new int[16384];
    scores.forEach((p, r) -> safe[p.index()] = r.count(1000));

    if (seed == BASE) {
      var rows = new FinaleStudy().play(starts, safe);
      System.arraycopy(safe, 0, reference, 0, safe.length);
      rows.stream().limit(57).forEach(r -> winners.add(r.best()));
      games(rows, scores);
    } else {
      sensitivity(safe);
    }
    if (seed <= COMPARISONS) {
      var race = rival.race(seed, batches -> replay(batches, scores));
      var leaders = rival.leaders(race);
      if (leaders.equals(rival.leaders(scores))) {
        exact += players.size();
      }
      OUT.printf(
          Locale.ROOT,
          "Seed %d leaders %d, finalists %d, %.3fs%n",
          seed,
          leaders.size(),
          race.size(),
          seconds(start));
    }
  }

  private void sensitivity(int... safe) {
    for (int i : winners) {
      moves.add(Math.abs(reference[i] - safe[i]));
      int delta = Math.abs(Finale.stars(reference[i]) - Finale.stars(safe[i]));
      one += delta == 1 ? 1 : 0;
      more += delta > 1 ? 1 : 0;
    }
  }

  private List<List<Slice>> replay(List<Portion> batches, Map<Finale, Scores> scores) {
    var result = new ArrayList<List<Slice>>();
    for (var b : batches) {
      var slices = new ArrayList<Slice>();
      for (var p : b.plans()) {
        var r = Rival.get(scores, p);
        slices.add(r.slice(p, b.firstDay(), b.lastDay()));
        work += b.lastDay() - b.firstDay() + 1;
        if (b.firstDay() == BASE) {
          exhaustive += 1000;
        }
      }
      result.add(slices);
    }
    return result;
  }

  private static double[] forecasts() {
    var peaks = new double[16384];
    for (int mask : List.of(0, 1024, 2048, 3072)) {
      for (int i = 0; i < 14; i++) {
        for (var season : Season.values()) {
          var physics = new FinalePhysics(FinaleEvent.CITY, season, mask + i / 4, i % 4);
          physics.combine(
              physics.forecastDay(),
              (index, a, b, c, s, ready, cause) ->
                  peaks[index] = Math.max(peaks[index], Math.max(Math.max(a, b), Math.max(c, s))));
        }
      }
    }
    return peaks;
  }

  private static int greedy(Row row, double... peak) {
    int mask = row.start().mask();
    var order = Comparator.<Integer>comparingDouble(i -> peak[i]).thenComparingInt(i -> i);
    int current =
        row.plans().stream().filter(i -> i / 4 == row.start().mask()).min(order).orElseThrow();
    while (true) {
      int owned = mask;
      int next =
          row.plans().stream()
              .filter(i -> (i / 4 & owned) == owned && Integer.bitCount(i / 4 ^ owned) == 1)
              .min(order)
              .orElse(current);
      if (peak[next] >= peak[current]) {
        return current;
      }
      current = next;
      mask = next / 4;
    }
  }

  private final Set<Game> distinct = new HashSet<>();

  private final Set<Integer> sets = new HashSet<>();

  private int worse;

  private int beaten;

  private int won;

  private int losses;

  private int explained;

  private void games(List<Row> rows, Map<Finale, Scores> scores) {
    var peaks = forecasts();
    var leaders = rival.leaders(scores);
    var totals = new long[3][8];
    var measured = baseline(scores);
    for (var row : rows) {
      for (int i : List.of(row.player(), greedy(row, peaks), row.best())) {
        var game = Rival.game(row.start().year(), Finale.plan(i));
        var answer = rival.choose(game, leaders, scores);
        verifyPromise(rival, game, answer, scores);
        var counts = totals[players.size() % 3];
        stageCounts(game, row, answer, counts, measured);
        record(game, answer, Rival.get(scores, game.finale()).count(1000), row);
        players.add(game);
        weights.put(
            game,
            answer.playerWins() ? 0 : Rival.changes(game.finale(), answer.game().finale()).size());
      }
    }
    OUT.println(
        "Random, attentive, best: FINALE YEAR wins affordable dominant-F dominant-Y "
            + "extra completed plans and extra plan-days");
    OUT.println(Arrays.deepToString(totals));
    OUT.printf(
        Locale.ROOT,
        "Worse %d beaten %d/259 sets %d wins %d/259 distinct %d explained %d/%d%n",
        worse,
        beaten,
        sets.size(),
        won,
        distinct.size(),
        explained,
        losses);
  }

  static void verifyPromise(
      Rival rival, Game game, Rival.Answer answer, Map<Finale, Scores> scores) {
    if (!"FINALE".equals(answer.stage()) || !answer.dominant()) {
      return;
    }
    var reason = answer.reason().orElseThrow();
    var one =
        Objects.requireNonNull(
            Rival.changes(game.finale(), answer.game().finale())
                .get(answer.changes().getFirst().item()));
    rival.validate(new Game(game.seasons(), one));
    var before = Rival.get(scores, game.finale());
    var after = Rival.get(scores, one);
    checkDays(reason, before, after);
  }

  private static void checkDays(Rival.Reason reason, Scores before, Scores after) {
    int saved = 0;
    for (int day = 1; day <= 1000; day++) {
      if (List.of(Season.values()).get((day - 1) % 4) == reason.season()
          && before.cause(day).equals(reason.cause())
          && after.safe(day)) {
        saved++;
      }
    }
    if (saved != reason.causeDays() || after.count(1000) - before.count(1000) != reason.days()) {
      throw new AssertionError(reason);
    }
  }

  private Map<Finale, Integer> baseline(Map<Finale, Scores> scores) {
    var measured = new HashMap<Finale, Integer>();
    long baseline = work;
    long full = exhaustive;
    rival.race(
        BASE,
        b -> {
          for (var batch : b) {
            for (var plan : batch.plans()) {
              measured.put(plan, batch.lastDay());
            }
          }
          return replay(b, scores);
        });
    OUT.println("Baseline plan-days " + (work - baseline));
    work = baseline;
    exhaustive = full;
    return measured;
  }

  private static void stageCounts(
      Game game, Row row, Rival.Answer answer, long[] counts, Map<Finale, Integer> measured) {
    int stage = answer.playerWins() ? 2 : "FINALE".equals(answer.stage()) ? 0 : 1;
    counts[stage]++;
    if (stage == 0
        && row.plans().contains(answer.game().finale().index())
        && game.seasons().equals(answer.game().seasons())) {
      counts[3]++;
    }
    if (answer.dominant()) {
      counts[4 + stage]++;
    }
    for (int index : row.plans()) {
      int days = measured.getOrDefault(Finale.plan(index), 0);
      counts[6] += days < 1000 ? 1 : 0;
      counts[7] += 1000 - days;
    }
  }

  private void benchmark() {
    var sorted =
        players.stream()
            .sorted(Comparator.comparingInt(g -> Objects.requireNonNull(weights.get(g))))
            .toList();
    timing(sorted.get(sorted.size() / 2), "Median");
    timing(sorted.getLast(), "Largest");
  }

  private void record(Game game, Rival.Answer answer, int safe, Row row) {
    int kind = players.size() % 3;
    int stars = row.start().stars() + Finale.stars(safe);
    var score = answer.score();
    distinct.add(answer.game());
    if (score.stars() < stars || (score.stars() == stars && score.safe() < safe)) {
      worse++;
    }
    if (answer.playerWins()) {
      sets.add(row.start().mask());
      won += kind == 2 ? 1 : 0;
    } else {
      losses++;
      beaten += kind == 0 ? 1 : 0;
      int gain = score.safe() - safe;
      if (answer
          .reason()
          .filter(
              r ->
                  (r.days() > 0 && 2 * r.days() >= gain)
                      || (r.stars() > 0 && 2 * r.stars() >= 12 - row.start().stars()))
          .isPresent()) {
        explained++;
      }
    }
    example(game, answer, safe, row, kind, stars);
  }

  private static void example(
      Game game, Rival.Answer answer, int safe, Row row, int kind, int stars) {
    if (kind == 0 && List.of("W1", "W2", "Passive", "R1", "R2").contains(row.start().name())) {
      OUT.println(
          row.start().name() + " " + game + " " + stars + "/" + safe + " " + answer.score());
    }
  }

  private static void timing(Game game, String name) {
    for (int threads : List.of(1, 4, 14)) {
      try (var pool = new ForkJoinPool(threads)) {
        long start = System.nanoTime();
        var engine = new Rival();
        for (int run = 0; run < 2; run++) {
          var meter = new Meter(pool);
          var answer = engine.play(game, 1, meter);
          double wall = seconds(start);
          meter.times.sort(null);
          OUT.printf(
              Locale.ROOT,
              "%s %d threads run %d %.3fs %d days %d shared replays %d portions "
                  + "sum %.3fs median %.3fs max %.3fs %s%n",
              name,
              threads,
              run,
              wall,
              meter.days,
              meter.replays,
              meter.times.size(),
              meter.times.stream().mapToDouble(d -> d).sum(),
              meter.times.get(meter.times.size() / 2),
              meter.times.getLast(),
              answer.score());
          start = System.nanoTime();
        }
      }
    }
  }

  private static final class Meter implements Rival.Runner {
    private final ForkJoinPool pool;

    private final List<Double> times = new ArrayList<>();

    private int days;

    private long replays;

    Meter(ForkJoinPool pool) {
      this.pool = pool;
    }

    @Override
    public List<List<Slice>> run(List<Portion> work) {
      for (var b : work) {
        replays +=
            b.plans().stream().map(Finale::group).distinct().count()
                * (b.lastDay() - b.firstDay() + 1);
        days += b.plans().size() * (b.lastDay() - b.firstDay() + 1);
      }
      return work.stream().map(b -> pool.submit(() -> measure(b))).toList().stream()
          .map(t -> t.join())
          .toList();
    }

    private List<Slice> measure(Portion b) {
      long start = System.nanoTime();
      var result = b.run();
      synchronized (times) {
        times.add(seconds(start));
      }
      return result;
    }
  }
}
