// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import com.kilovista.engine.world.Season;
import com.kilovista.engine.world.district.CampaignPhysics.Outcome;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.TreeMap;
import java.util.function.Consumer;

/** Visit every legal prefix. Physics depends only on the season and current choices. */
final class CampaignSearch {
  private static final int MIN_SEASONS = 3;

  private static final int PERFECT = 12;

  private static final int TOP = 5;

  record Prices(
      int first,
      int later,
      int reserve,
      int fee,
      int coordination,
      int battery,
      int upgrade,
      int inverter) {
    int cost(int mask) {
      return Integer.bitCount(mask & CampaignPhysics.BOTH) * coordination
          + Integer.bitCount(
                  mask & (CampaignPhysics.BAT_A | CampaignPhysics.BAT_B | CampaignPhysics.BAT_SUB))
              * battery
          + Integer.bitCount(mask & (CampaignPhysics.LARGE_A | CampaignPhysics.LARGE_B)) * upgrade
          + Integer.bitCount(mask & CampaignPhysics.INVERTERS) * inverter;
    }

    int annual() {
      return first + 3 * later;
    }

    int income(int index) {
      return index == 0 ? first : later;
    }

    List<Prices> neighbours() {
      var variations = new ArrayList<Prices>();
      for (int d : List.of(-1, 1)) {
        variations.add(
            new Prices(first, later, reserve, fee + d, coordination, battery, upgrade, inverter));
        variations.add(
            new Prices(first, later, reserve, fee, coordination + d, battery, upgrade, inverter));
        variations.add(
            new Prices(first, later, reserve, fee, coordination, battery + d, upgrade, inverter));
        variations.add(
            new Prices(first, later, reserve, fee, coordination, battery, upgrade + d, inverter));
        variations.add(
            new Prices(first, later, reserve, fee, coordination, battery, upgrade, inverter + d));
      }
      return variations;
    }
  }

  record Choice(int index, int owned, boolean full, boolean spread, Outcome result) {
    int balance(Prices prices, int previous, int cash) {
      return cash
          + prices.income(index)
          - prices.cost(owned ^ previous)
          - (spread ? prices.fee() : 0);
    }

    int stars(boolean reserve) {
      int other = (result.ready() ? 1 : 0) + (reserve ? 1 : 0);
      return result.worst() <= 1 ? 1 + other : Math.min(other, 1);
    }
  }

  record Year(List<Choice> path, int stars, int spent, double bill) {
    double energy() {
      return path.stream().mapToDouble(c -> c.result().energy()).sum();
    }

    double batteryEnergy() {
      return path.stream().mapToDouble(c -> c.result().batteryEnergy()).sum();
    }

    double lostSolar() {
      return path.stream().mapToDouble(c -> c.result().lostSolar()).sum();
    }

    double curtailedKwh() {
      return path.stream().mapToDouble(c -> c.result().curtailedKwh()).sum();
    }

    double network() {
      return path.stream().mapToDouble(c -> c.result().network()).sum();
    }

    int owned() {
      return path.getLast().owned();
    }

    long gridLosses() {
      return path.stream().filter(c -> c.result().worst() > 1).count();
    }
  }

  static final Comparator<Year> ORDER =
      Comparator.comparingInt(Year::stars)
          .reversed()
          .thenComparingInt(Year::spent)
          .thenComparingDouble(Year::bill);

  private final Prices prices;

  private final int budget;

  private final List<List<Choice>> options;

  private final Choice[] path = new Choice[Season.YEAR.size()];

  private final long[] counts = new long[PERFECT + 1];

  private final Map<Integer, Year> best = new TreeMap<>();

  private final List<Year> leaders = new ArrayList<>();

  private final int minimum;

  private final Consumer<Year> visitor;

  private Optional<Year> eleven = Optional.empty();

  private long surprises;

  private long tooFew;

  private long summer;

  private double highest;

  private Optional<Year> economical = Optional.empty();

  Year bestEleven() {
    return eleven.orElseThrow();
  }

  static CampaignSearch analyze(CampaignPhysics physics, Prices prices, CommunityBattery battery) {
    return new CampaignSearch(prices, prepare(physics, battery), 0, y -> {}).enumerate(false);
  }

  static CampaignSearch rival(Consumer<Year> visitor) {
    return new CampaignSearch(
            CampaignRules.PRICES,
            prepare(new CampaignPhysics(CampaignRules.SEED), CampaignRules.BATTERY),
            PERFECT,
            visitor)
        .enumerate(true);
  }

  void contenders(int threshold, Consumer<Year> accept) {
    new CampaignSearch(prices, options, threshold, accept).enumerate(false);
  }

  private CampaignSearch(
      Prices prices, List<List<Choice>> options, int minimum, Consumer<Year> visitor) {
    this.minimum = minimum;
    this.visitor = visitor;
    this.options = options;
    this.prices = prices;
    budget = prices.annual();
  }

  private List<Year> minimalWinners = List.of();

  private CampaignSearch enumerate(boolean winnersOnly) {
    visit(0, 0, 0, 0, 0, true, false, winnersOnly);
    if (minimum == 0) {
      minimalWinners = minimalSets(winningSets());
    }
    return this;
  }

  // Purchase pacing and equipment diversity depend only on perfect paths and the fixed coordination
  // benchmark.
  List<CampaignSearch> variations() {
    return prices.neighbours().stream()
        .map(p -> new CampaignSearch(p, options, 0, y -> {}).enumerate(true))
        .toList();
  }

  boolean paced() {
    return tooFew == 0 && summerExamples() > 0;
  }

  long summerExamples() {
    return minimal().stream().filter(y -> y.path().get(2).owned() != y.owned()).count();
  }

  long coordinatedSets() {
    return minimal().stream().filter(y -> (y.owned() & CampaignPhysics.BOTH) != 0).count();
  }

  int sharedItems() {
    return minimal().stream().mapToInt(Year::owned).reduce(CampaignPhysics.ALL, (a, b) -> a & b);
  }

  long without(int items) {
    return minimal().stream().filter(y -> (y.owned() & items) == 0).count();
  }

  boolean diverse() {
    return minimal().size() >= 4
        && without(CampaignPhysics.UPGRADES) > 0
        && without(CampaignPhysics.INVERTERS) > 0
        && sharedItems() == 0
        && coordinatedSets() > 0
        && best.values().stream()
            .noneMatch(
                y ->
                    y.stars() == PERFECT
                        && (Integer.bitCount(y.owned()) == 1
                            || y.owned() == CampaignPhysics.INVERTERS));
  }

  private static List<List<Choice>> prepare(CampaignPhysics physics, CommunityBattery battery) {
    var options = new ArrayList<List<Choice>>();
    for (var season : Season.YEAR) {
      for (int mask = 0; mask <= CampaignPhysics.ALL; mask++) {
        options.add(
            choices(physics, season, mask, battery, options.size() / (CampaignPhysics.ALL + 1)));
      }
    }
    return options;
  }

  private static List<Choice> choices(
      CampaignPhysics physics, Season season, int mask, CommunityBattery battery, int index) {
    boolean both = PlanCode.coordinated(mask);
    var list = new ArrayList<Choice>();
    for (int i = 0; i < (both ? PlanCode.SPREAD_BIT : PlanCode.MODES); i++) {
      boolean full = PlanCode.full(i);
      boolean spread = PlanCode.spread(i);
      list.add(
          new Choice(
              index, mask, full, spread, physics.evaluate(season, mask, full, spread, battery)));
    }
    return list;
  }

  private void visit(
      int index,
      int previous,
      int cash,
      int stars,
      double bill,
      boolean safe,
      boolean lost,
      boolean winnersOnly) {
    int available = CampaignPhysics.ALL ^ previous;
    // Descend through all subsets of the unowned items, including the empty set.
    int additions = available;
    while (true) {
      if (prices.cost(additions) <= cash + prices.income(index)) {
        for (var choice : options.get(index * (CampaignPhysics.ALL + 1) + (previous | additions))) {
          int left = choice.balance(prices, previous, cash);
          if (left >= 0) {
            path[index] = choice;
            advance(index, choice, left, stars, bill, safe, lost, winnersOnly);
          }
        }
      }
      if (additions == 0) {
        return;
      }
      additions = (additions - 1) & available;
    }
  }

  private void advance(
      int index,
      Choice choice,
      int left,
      int stars,
      double bill,
      boolean safe,
      boolean lost,
      boolean winnersOnly) {
    int score = stars + choice.stars(left >= prices.reserve());
    if (score + 3 * (path.length - 1 - index) < minimum
        || (winnersOnly && score != (index + 1) * 3)) {
      return;
    }
    double total = bill + choice.result().bill();
    boolean forecast = safe && choice.result().forecast() <= 1;
    boolean overload = lost || choice.result().worst() > 1;
    if (index + 1 < path.length) {
      visit(index + 1, choice.owned(), left, score, total, forecast, overload, winnersOnly);
      return;
    }
    if (minimum > 0) {
      visitor.accept(new Year(List.of(path), score, budget - left, total));
      return;
    }
    counts[score]++;
    if (forecast && overload) {
      surprises++;
    }
    int spent = budget - left;
    if (score == PERFECT) {
      highest = Math.max(highest, total);
      considerBill(spent, total);
      countTiming(choice.owned());
    }
    considerEleven(score, spent, total);
    recordYear(choice.owned(), score, spent, total);
  }

  private void considerEleven(int score, int spent, double total) {
    if (score == PERFECT - 1
        && (eleven.isEmpty() || better(score, spent, total, eleven.orElseThrow()))) {
      eleven = Optional.of(new Year(List.of(path), score, spent, total));
    }
  }

  private void recordYear(int mask, int score, int spent, double bill) {
    // The always-coordinate rule starts in autumn. Other rules allow delayed purchases.
    boolean eligible = mask != CampaignPhysics.BOTH || path[0].owned() == mask;
    var prior = best.get(mask);
    boolean improve = eligible && (prior == null || better(score, spent, bill, prior));
    boolean top = leaders.size() < TOP || better(score, spent, bill, leaders.getLast());
    if (improve || top) {
      var year = new Year(List.of(path), score, spent, bill);
      if (improve) {
        best.put(mask, year);
      }
      if (top) {
        leaders.add(year);
        leaders.sort(ORDER);
        if (leaders.size() > TOP) {
          leaders.removeLast();
        }
      }
    }
  }

  private static boolean better(int score, int spent, double bill, Year other) {
    if (score != other.stars()) {
      return score > other.stars();
    }
    return spent == other.spent() ? bill < other.bill() : spent < other.spent();
  }

  Year example(List<Choice> choices) {
    int cash = 0;
    int previous = 0;
    double bill = 0;
    int stars = 0;
    for (var choice : choices) {
      cash = choice.balance(prices, previous, cash);
      previous = choice.owned();
      stars += choice.stars(cash >= prices.reserve());
      bill += choice.result().bill();
    }
    return new Year(choices, stars, budget - cash, bill);
  }

  Choice choice(int index, int owned, boolean full, boolean spread) {
    return options.get(index * (CampaignPhysics.ALL + 1) + owned).stream()
        .filter(c -> c.full() == full && c.spread() == spread)
        .findFirst()
        .orElseThrow();
  }

  long count(int stars) {
    return counts[stars];
  }

  long total() {
    return Arrays.stream(counts).sum();
  }

  long forecastMisses() {
    return surprises;
  }

  private void considerBill(int spent, double total) {
    if (economical.isEmpty()
        || total < economical.orElseThrow().bill()
        || (total == economical.orElseThrow().bill() && spent < economical.orElseThrow().spent())) {
      economical = Optional.of(new Year(List.of(path), PERFECT, spent, total));
    }
  }

  Optional<Year> lowestBillPlan() {
    return economical;
  }

  List<Year> topFive() {
    return List.copyOf(leaders);
  }

  Year rule(int mask) {
    return Objects.requireNonNull(best.get(mask));
  }

  private void countTiming(int owned) {
    int previous = 0;
    int purchases = 0;
    for (var choice : path) {
      if (choice.owned() != previous) {
        purchases++;
        previous = choice.owned();
      }
    }
    // With only three pre-summer seasons, three purchases on distinct dates
    // also imply that a year ending early bought in every one of them.
    if (purchases < MIN_SEASONS) {
      tooFew++;
    }
    if (path[2].owned() != owned) {
      summer++;
    }
  }

  long shortYears() {
    return tooFew;
  }

  long summerBuyers() {
    return summer;
  }

  double maximumBill() {
    return highest;
  }

  List<Year> winningSets() {
    return best.values().stream().filter(y -> y.stars() == PERFECT).sorted(ORDER).toList();
  }

  List<Year> minimal() {
    return minimalWinners;
  }

  private static List<Year> minimalSets(List<Year> winners) {
    return winners.stream()
        .filter(
            y ->
                winners.stream()
                    .noneMatch(
                        other ->
                            other.owned() != y.owned()
                                && (other.owned() & y.owned()) == other.owned()))
        .sorted(ORDER)
        .toList();
  }

  int annualIncome() {
    return budget;
  }

  int single() {
    return best.values().stream()
        .filter(y -> (Integer.bitCount(y.owned()) == 1 || y.owned() == CampaignPhysics.INVERTERS))
        .mapToInt(Year::stars)
        .max()
        .orElseThrow();
  }
}
