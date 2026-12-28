// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.kilovista.engine.RandomCases;
import com.kilovista.engine.RandomCases.IntRange;
import com.kilovista.engine.world.district.Finale.Portion;
import com.kilovista.engine.world.district.Rival.Game;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Random;
import java.util.concurrent.ForkJoinPool;
import org.junit.jupiter.api.Test;

class RivalTest {
  private static final Finale EMPTY = Finale.plan(0);

  @RandomCases(tries = 8, seed = 20261227L)
  void split(long seed, @IntRange(min = 1, max = 15) int cut) {
    var plans = List.of(EMPTY, Finale.plan(2048), Finale.plan(15 * 4));
    var all = new Portion(seed, 1, 16, plans).run();
    var parts = new ArrayList<List<Finale.Slice>>();
    for (var plan : plans) {
      parts.add(new Portion(seed, 1, cut, List.of(plan)).run());
    }
    parts.add(new Portion(seed, cut + 1, 16, plans.reversed()).run());
    parts.add(parts.getLast());
    Collections.shuffle(parts, new Random(seed));
    var result = Finale.merge(16, parts);
    var expected = Finale.merge(16, List.of(all));
    for (var plan : plans) {
      for (int day = 1; day <= 16; day++) {
        assertEquals(
            Rival.get(expected, plan).cause(day), Rival.get(result, plan).cause(day), "Day cause");
      }
    }
  }

  private static final class Sample {
    private static final Rival ENGINE = new Rival();

    private static final java.util.Map<Finale, Finale.Scores> SCORES = evaluate();

    private static final List<Rival.Candidate> LEADERS = ENGINE.leaders(SCORES);

    private static java.util.Map<Finale, Finale.Scores> evaluate() {
      try (var pool = new ForkJoinPool(4)) {
        return Finale.evaluate(
            java.util.stream.IntStream.range(0, 16384)
                .filter(i -> (i & 14) != 14)
                .mapToObj(Finale::plan)
                .toList(),
            1,
            1000,
            pool);
      }
    }
  }

  @RandomCases(tries = 5, seed = 20261227L)
  void raceMatchesExhaustive(int index, long seed) {
    var random = new Random(seed);
    var leaders = Sample.LEADERS;
    var game = leaders.get(Math.floorMod(index, leaders.size())).game();
    var expected = Sample.ENGINE.choose(game, leaders, Sample.SCORES);
    var answer =
        Sample.ENGINE.play(
            game,
            1,
            work -> {
              var parts = new ArrayList<List<Finale.Slice>>();
              for (var batch : work) {
                int cut = random.nextInt(batch.firstDay(), batch.lastDay() + 1);
                parts.add(replay(batch, batch.firstDay(), cut));
                if (cut < batch.lastDay()) {
                  parts.add(replay(batch, cut + 1, batch.lastDay()));
                }
              }
              parts.add(parts.getFirst());
              Collections.shuffle(parts, random);
              return parts;
            });
    assertEquals(expected, answer, "Split, retry and completion order");
    assertTrue(answer.playerWins(), "A qualifying player wins");
  }

  private static List<Finale.Slice> replay(Portion batch, int first, int last) {
    return batch.plans().stream()
        .map(p -> Rival.get(Sample.SCORES, p).slice(p, first, last))
        .toList();
  }

  @RandomCases(tries = 30, seed = 20261227L)
  void legalAndCompetitive(@IntRange(min = 0, max = 511) int mask, boolean full) {
    var plan = new Finale(mask, full, false);
    var game = new Game(Collections.nCopies(4, EMPTY), plan);
    var engine = Sample.ENGINE;
    var answer = engine.choose(game, Sample.LEADERS, Sample.SCORES);
    RivalTable.verifyPromise(engine, game, answer, Sample.SCORES);
    var year = engine.year(answer.game());
    var start =
        new FinaleStudy.Start(
            "Rival",
            year.owned(),
            WorldCampaignTable.PRICES.annual() - year.spent(),
            0,
            year.stars(),
            year);
    var study = new FinaleStudy();
    assertTrue(study.legal(start).contains(answer.game().finale().index()), "Affordable finale");
    int safe = Rival.get(Sample.SCORES, plan).count(1000);
    int stars = engine.year(game).stars() + Finale.stars(safe);
    assertEquals(
        year.stars() + Finale.stars(answer.score().safe()), answer.score().stars(), "Legal year");
    assertTrue(
        answer.score().stars() > stars
            || (answer.score().stars() == stars && answer.score().safe() >= safe),
        "Competitive");
  }

  @RandomCases(tries = 24, seed = 20261227L)
  void grant(@IntRange(min = 0, max = 100) int extra) {
    var study = new FinaleStudy();
    assertTrue(best(study, extra) >= best(study, 0), "Additional grant");
  }

  private static int best(FinaleStudy study, int extra) {
    var y = Sample.ENGINE.year(new Game(Collections.nCopies(4, EMPTY), EMPTY));
    var start = new FinaleStudy.Start("Savings", 0, extra, 0, y.stars(), y);
    return study.legal(start).stream()
        .mapToInt(i -> Rival.get(Sample.SCORES, Finale.plan(i)).count(1000))
        .max()
        .orElseThrow();
  }

  @Test
  void recommendsOnlyReachableFinalesThenAPrecedingSeason() {
    var player = new Game(Collections.nCopies(4, EMPTY), EMPTY);
    var engine = Sample.ENGINE;
    var first = engine.choose(player, Sample.LEADERS, Sample.SCORES);
    var y = engine.year(player);
    var best =
        Sample.SCORES.keySet().stream()
            .sorted(java.util.Comparator.comparingInt(Finale::index))
            .filter(
                p -> {
                  try {
                    engine.year(Rival.game(y, p));
                    return true;
                  } catch (IllegalArgumentException invalid) {
                    return false;
                  }
                })
            .max(java.util.Comparator.comparingInt(p -> Rival.get(Sample.SCORES, p).count(1000)))
            .orElseThrow();
    var second = engine.choose(Rival.game(y, best), Sample.LEADERS, Sample.SCORES);
    var spreadLeaders =
        Sample.LEADERS.stream().filter(c -> c.game().seasons().getFirst().spread()).toList();
    org.junit.jupiter.api.Assertions.assertAll(
        () -> verifySpread(Rival.game(y, best), spreadLeaders.getFirst()),
        () -> verifySpread(Rival.game(y, best), spreadLeaders.getLast()),
        () -> assertEquals("FINALE", first.stage(), "First retry"),
        () -> assertEquals(player.seasons(), first.game().seasons(), "Locked year"),
        () -> assertEquals("YEAR", second.stage(), "No local improvement"),
        () -> assertEquals(1000, first.rivalDays().length(), "Board"));
  }

  private static void verifySpread(Game player, Rival.Candidate leader) {
    var answer = Sample.ENGINE.choose(player, List.of(leader), Sample.SCORES);
    assertTrue(
        answer.changes().stream().anyMatch(c -> "spread".equals(c.item()) && c.enabled()),
        "Recommend spreading when the leading year starts with it");
  }

  @Test
  void autumn() {
    // A battery and B transformer cost 80. Spreading leaves 6, then 53, 100 and 147.
    var p = new Finale(68, false, true);
    var q = new Finale(68, false, false);
    var early = new Game(List.of(p, q, q, q), q);
    var late = new Game(List.of(new Finale(4, false, true), q, q, q), q);
    var battery = new Finale(4, false, false);
    var omitted = new Game(List.of(new Finale(4, false, true), battery, battery, battery), battery);
    org.junit.jupiter.api.Assertions.assertAll(
        () -> assertEquals(82, Sample.ENGINE.year(early).spent(), "One fee"),
        () -> assertEquals(11, early.distance(late), "One shifted purchase"),
        () -> assertEquals(22, early.distance(omitted), "One omitted purchase"));
  }
}
