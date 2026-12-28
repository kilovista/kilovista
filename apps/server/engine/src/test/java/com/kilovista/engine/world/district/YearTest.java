// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.kilovista.engine.RandomCases;
import com.kilovista.engine.RandomCases.IntRange;
import com.kilovista.engine.RivalMatch;
import com.kilovista.engine.WorldCampaign;
import com.kilovista.engine.world.district.Rival.Game;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.concurrent.ForkJoinPool;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

class YearTest {
  private static final Rival ENGINE = new Rival();

  private static final Finale EMPTY = Finale.plan(0);

  @Test
  void pinsTrialDaysAndPrices() throws Exception {
    var data = new StringBuilder().append(WorldCampaignTable.PRICES).append(Finale.rules());
    for (int index : List.of(0, 2054, 125, 8193)) {
      data.append(Finale.plan(index).summary(7).days());
    }
    for (int goals = 0; goals < 8; goals++) {
      int stars = seasonStars(goals);
      data.append(stars);
    }
    var digest =
        MessageDigest.getInstance("SHA-256")
            .digest(data.toString().getBytes(StandardCharsets.UTF_8));
    assertEquals(
        "1:da6477e45284ec20f1c74f1cc1e0f9ea682823c25d0324fd744c20aae8561cb6",
        RivalMatch.VERSION + ":" + HexFormat.of().formatHex(digest),
        "Update RivalMatch.VERSION, YearTest, RivalWorkerTest, openapi.json, year-store.ts,"
            + " web fixtures and browser year codes. Check the digest for gameplay changes.");
  }

  @Test
  void awardsForGridCarsAndReserveBits() {
    assertEquals(
        List.of(0, 1, 1, 1, 1, 2, 2, 3),
        IntStream.range(0, 8).map(YearTest::seasonStars).boxed().toList(),
        "All goal combinations");
  }

  private static int seasonStars(int goals) {
    var outcome =
        new CampaignPhysics.Outcome(
            0, goals < 4 ? 1.1 : 1, (goals & 2) != 0, 0, 0, 0, 0, 0, List.of());
    return new CampaignSearch.Choice(0, 0, false, false, outcome).stars((goals & 1) != 0);
  }

  private static Game game(int owned, Finale finale) {
    return new Game(List.of(EMPTY, EMPTY, EMPTY, Finale.plan(owned * 4)), finale);
  }

  private static RivalMatch.Advice advice(Game game, int seed, int threads) {
    try (var pool = new ForkJoinPool(threads)) {
      return ENGINE.advice(game, seed, pool);
    }
  }

  @Test
  void perfect() {
    var game = game(45, new Finale(3183, true, false));
    assertEquals(
        new RivalMatch.Advice(RivalMatch.VERSION, 0, Optional.empty()),
        advice(game, 45, 2),
        "All days safe");
  }

  @Test
  void rebuild() {
    var game = game(103, new Finale(623, false, false));
    assertEquals(
        new RivalMatch.Advice(RivalMatch.VERSION, 12, Optional.empty()),
        advice(game, 103, 2),
        "Only a rebuild improves 987 to 999");
  }

  @Test
  void seasonalPurchaseCannotBeSwapped() {
    var game = game(1, Finale.plan(4));
    var swap = Finale.plan(8);
    assertTrue(
        Rival.single(game.finale(), swap) && !Rival.affordable(ENGINE.year(game)).contains(swap),
        "CA was bought before the finale");
  }

  @Test
  void implicitTimers() {
    var game = game(5, new Finale(13, true, true));
    var suggestion = advice(game, 5, 2).change().orElseThrow();
    assertEquals(
        List.of(new Rival.Change("CB", true, "FINALE")),
        suggestion.changes(),
        "Second coordinator silently disables timers");
  }

  private static final class Samples {
    private static final List<FinaleStudy.Start> STARTS = FinaleStudy.starts();
  }

  private static Game sample(int index) {
    var base = Samples.STARTS.get(index);
    var plans = Rival.affordable(base.year());
    return Rival.game(base.year(), plans.get(index % plans.size()));
  }

  private static boolean oneEdit(Finale a, Finale b) {
    var left = items(a);
    var right = items(b);
    if (left.equals(right)) {
      return (a.allNight() != b.allNight()) ^ (a.spread() != b.spread());
    }
    var added = right.stream().filter(i -> !left.contains(i)).count();
    var removed = left.stream().filter(i -> !right.contains(i)).count();
    return added == 1
        && removed <= 1
        && a.allNight() == b.allNight()
        && b.spread() == (a.spread() && !right.containsAll(List.of("CA", "CB")));
  }

  private static List<String> items(Finale p) {
    return IntStream.range(0, 12)
        .filter(i -> (p.equipment() & (1 << i)) != 0)
        .mapToObj(Finale.ITEMS::get)
        .toList();
  }

  @RandomCases(tries = 12, seed = 20261227L)
  void legalEdits(@IntRange(min = 0, max = 199) int index) {
    var game = sample(index);
    var year = ENGINE.year(game);
    var plans = Rival.affordable(year);
    var expected =
        IntStream.range(0, 16384)
            .filter(i -> (i & 14) != 14)
            .mapToObj(Finale::plan)
            .filter(p -> oneEdit(game.finale(), p))
            .filter(p -> items(p).containsAll(items(game.seasons().getLast())))
            .filter(p -> affordable(year, p))
            .toList();
    assertEquals(
        expected,
        plans.stream().filter(p -> Rival.single(game.finale(), p)).toList(),
        "All and only affordable edits retaining purchases");
  }

  private static boolean affordable(CampaignSearch.Year year, Finale p) {
    var rules = WorldCampaign.rules();
    var prices = new HashMap<>(rules.prices());
    prices.put("TS", rules.finale().prices().TS());
    prices.put("WA", rules.finale().prices().WA());
    prices.put("WB", rules.finale().prices().WB());
    var owned = items(Finale.plan(year.owned() * 4));
    int cost =
        items(p).stream()
            .filter(i -> !owned.contains(i))
            .mapToInt(i -> Objects.requireNonNull(prices.get(i)))
            .sum();
    return year.spent() + cost + (p.spread() ? rules.finale().spreadFee() : 0)
        <= WorldCampaignTable.PRICES.annual() + rules.finale().grant();
  }

  @RandomCases(tries = 3, seed = 20261227L)
  void replay(@IntRange(min = 10, max = 199) int index, @IntRange(min = 1, max = 10000) int seed) {
    var game = sample(index);
    var answer = advice(game, seed, 2);
    assertEquals(advice(game, seed, 1), answer, "Same result on one and two threads");
    answer.change().ifPresent(s -> verify(game, seed, s));
  }

  private static void verify(Game game, int seed, RivalMatch.Suggestion suggestion) {
    int index = game.finale().index();
    for (var change : suggestion.changes()) {
      index ^=
          switch (change.item()) {
            case "night" -> 1;
            case "spread" -> 2;
            default -> 4 << Finale.ITEMS.indexOf(change.item());
          };
    }
    var target = Finale.plan((index & 14) == 14 ? index - 2 : index);
    assertTrue(affordable(ENGINE.year(game), target), "Within remaining funds");
    ENGINE.validate(new Game(game.seasons(), target));
    var a = game.finale().summary(seed);
    var b = target.summary(seed);
    assertEquals(b.safe() - a.safe(), suggestion.gain(), "Net gain");
    assertEquals(
        IntStream.rangeClosed(1, 1000)
            .filter(i -> a.days().charAt(i - 1) != '.' && b.days().charAt(i - 1) == '.')
            .boxed()
            .toList(),
        suggestion.days(),
        "Rescued days");
  }
}
