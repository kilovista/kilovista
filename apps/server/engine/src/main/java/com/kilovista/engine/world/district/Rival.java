// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import static com.kilovista.engine.world.district.CampaignRules.PRICES;

import com.kilovista.engine.RivalMatch;
import com.kilovista.engine.RivalMatch.Advice;
import com.kilovista.engine.RivalMatch.Field;
import com.kilovista.engine.RivalMatch.InvalidGame;
import com.kilovista.engine.RivalMatch.Suggestion;
import com.kilovista.engine.world.Season;
import com.kilovista.engine.world.district.CampaignSearch.Year;
import com.kilovista.engine.world.district.Finale.Portion;
import com.kilovista.engine.world.district.Finale.Scores;
import com.kilovista.engine.world.district.Finale.Slice;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.TreeMap;
import java.util.concurrent.ForkJoinPool;
import java.util.function.Consumer;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

/** Shared annual search. A caller supplies the barrier between rounds. */
public final class Rival {
  private static final String FINALE = "FINALE";

  private static final int PERFECT = 15;

  private static final List<Integer> ENDS = List.of(64, 256, Finale.DAYS);

  public record Game(List<Finale> seasons, Finale finale) {
    public Game {
      seasons = List.copyOf(seasons);
      if (seasons.size() != Season.YEAR.size()) {
        throw new IllegalArgumentException("Expected four seasons");
      }
    }

    int bought(int bit) {
      for (int i = 0; i < Season.YEAR.size(); i++) {
        if ((seasons.get(i).equipment() & bit) != 0) {
          return i;
        }
      }
      return (finale.equipment() & bit) != 0 ? 4 : 5;
    }

    int distance(Game other) {
      int cost = Integer.bitCount(finale.equipment() ^ other.finale.equipment());
      for (int bit = 1; bit <= FinalePhysics.ALL; bit *= 2) {
        if (bought(bit) != other.bought(bit)) {
          cost++;
        }
      }
      int settings = Integer.bitCount(finale.mode() ^ other.finale.mode());
      for (int i = 0; i < Season.YEAR.size(); i++) {
        settings += Integer.bitCount(seasons.get(i).mode() ^ other.seasons.get(i).mode());
      }
      return cost * 11 + settings;
    }
  }

  private static final int TIE = 5;

  public record Score(int stars, int safe) {
    boolean wins(Score best) {
      return stars == best.stars && safe >= best.safe - TIE;
    }
  }

  public record Reason(
      String change, Season season, String cause, int days, int stars, int causeDays) {}

  public record Answer(
      Game game,
      Score score,
      Score best,
      boolean playerWins,
      Optional<Reason> reason,
      String stage,
      Score player,
      String playerDays,
      String rivalDays,
      List<Change> changes,
      boolean dominant) {
    public Answer {
      changes = List.copyOf(changes);
    }
  }

  @FunctionalInterface
  public interface Runner {
    List<List<Slice>> run(List<Portion> work);
  }

  private static final Finale.Rules RULES = Finale.rules();

  private final List<Year> perfect;

  private final CampaignSearch search;

  private final List<Year> starts;

  public Rival() {
    var years = new ArrayList<Year>();
    search = CampaignSearch.rival(years::add);
    perfect = List.copyOf(years);
    starts =
        perfect.stream()
            .collect(
                Collectors.toMap(Year::owned, y -> y, (a, b) -> a.spent() <= b.spent() ? a : b))
            .values()
            .stream()
            .toList();
  }

  private static final List<Finale> PLANS =
      IntStream.range(0, PlanCode.SIZE)
          .filter(PlanCode::valid)
          .mapToObj(Finale::plan)
          .filter(p -> cost(p) <= PRICES.annual() + RULES.grant())
          .toList();

  private static int cost(Finale p) {
    return CampaignRules.equipmentCost(p.equipment(), RULES.prices())
        + (p.spread() ? RULES.spreadFee() : 0);
  }

  private static boolean fits(Year y, Finale p) {
    return (p.equipment() & y.owned()) == y.owned() && remaining(y, p) >= 0;
  }

  static int remaining(Year year, Finale plan) {
    int available = PRICES.annual() - year.spent() + RULES.grant();
    return available - (cost(plan) - PRICES.cost(year.owned()));
  }

  Year year(Game game) {
    var choices = new ArrayList<CampaignSearch.Choice>();
    int mask = 0;
    int cash = 0;
    for (var p : game.seasons()) {
      if (p.equipment() > CampaignPhysics.ALL || (mask & p.equipment()) != mask) {
        throw new InvalidGame(Field.SEASONS.get(choices.size()));
      }
      var c = search.choice(choices.size(), p.equipment(), p.allNight(), p.spread());
      cash = c.balance(PRICES, mask, cash);
      if (cash < 0) {
        throw new InvalidGame(Field.SEASONS.get(choices.size()));
      }
      mask = p.equipment();
      choices.add(c);
    }
    var y = search.example(choices);
    if (!fits(y, game.finale())) {
      throw new InvalidGame(Field.FINALE);
    }
    return y;
  }

  static Game game(Year y, Finale p) {
    return new Game(
        y.path().stream().map(c -> new Finale(c.owned(), c.full(), c.spread())).toList(), p);
  }

  static List<Portion> portions(long seed, int first, int last, List<Finale> plans) {
    var groups =
        plans.stream()
            .collect(Collectors.groupingBy(Finale::group, TreeMap::new, Collectors.toList()));
    var work = new ArrayList<Portion>();
    var batch = new ArrayList<Finale>();
    int size = Math.max(1, 128 / (last - first + 1));
    int n = 0;
    for (var group : groups.values()) {
      batch.addAll(group);
      n++;
      if (n % size == 0) {
        work.add(new Portion(seed, first, last, batch));
        batch.clear();
      }
    }
    if (!batch.isEmpty()) {
      work.add(new Portion(seed, first, last, batch));
    }
    return work;
  }

  private boolean reachable(Finale p) {
    return starts.stream().anyMatch(y -> fits(y, p));
  }

  static Scores get(Map<Finale, Scores> scores, Finale p) {
    return Objects.requireNonNull(scores.get(p));
  }

  public void validate(Game game) {
    year(game);
  }

  public record Step(
      List<Portion> work, Optional<Answer> answer, int start, int left, int bestSafe, int days) {
    public Step {
      work = List.copyOf(work);
    }
  }

  public record Change(String item, boolean enabled, String when) {
    private static List<Change> differences(Game from, Game to, Optional<Reason> reason) {
      var result = new ArrayList<Change>();
      for (int i = 0; i <= Season.YEAR.size(); i++) {
        var a = i == Season.YEAR.size() ? from.finale() : from.seasons().get(i);
        var b = i == Season.YEAR.size() ? to.finale() : to.seasons().get(i);
        String when = i == Season.YEAR.size() ? FINALE : Season.YEAR.get(i).name();
        int diff = a.index() ^ b.index();
        while (diff != 0) {
          int bit = Integer.lowestOneBit(diff);
          diff ^= bit;
          String item = PlanCode.name(bit);
          if (bit < PlanCode.MODES || result.stream().noneMatch(c -> c.item().equals(item))) {
            result.add(new Change(item, (b.index() & bit) != 0, when));
          }
        }
      }
      reason.ifPresent(
          r ->
              result.sort(
                  Comparator.<Change, Boolean>comparing(c -> !c.item().equals(r.change()))
                      .thenComparing(c -> !c.when().equals(r.season().name()))));
      return List.copyOf(result);
    }
  }

  static List<Finale> affordable(Year year) {
    return PLANS.stream().filter(p -> fits(year, p)).toList();
  }

  static boolean single(Finale from, Finale to) {
    if (from.equipment() == to.equipment()) {
      return Integer.bitCount(from.mode() ^ to.mode()) == 1;
    }
    return from.allNight() == to.allNight()
        && (from.spread() == to.spread() || PlanCode.coordinated(to.equipment()))
        && Integer.bitCount(to.equipment() & ~from.equipment()) == 1
        && Integer.bitCount(from.equipment() & ~to.equipment()) <= 1;
  }

  public Advice advice(Game player, long seed, ForkJoinPool pool) {
    var plans = affordable(year(player));
    var from = player.finale();
    var nearby = plans.stream().filter(p -> p.equals(from) || single(from, p)).toList();
    int days = RULES.days();
    var scores = Finale.evaluate(nearby, seed, days, pool);
    var before = get(scores, from);
    int safe = before.count(days);
    // Plan index order breaks ties independently of batch completion order.
    var winner =
        nearby.stream().max(Comparator.comparingInt(p -> get(scores, p).count(days))).orElseThrow();
    var after = get(scores, winner);
    int gain = after.count(days) - safe;
    if (gain <= TIE) {
      if (safe < days) {
        var rest = plans.stream().filter(p -> !scores.containsKey(p)).toList();
        gain =
            Finale.evaluate(rest, seed, days, pool).values().stream()
                .mapToInt(s -> s.count(days) - safe)
                .reduce(gain, Math::max);
      }
      return new Advice(RivalMatch.VERSION, gain, Optional.empty());
    }
    var saved =
        IntStream.rangeClosed(1, days)
            .filter(i -> !before.safe(i) && after.safe(i))
            .boxed()
            .toList();
    var target = new Game(player.seasons(), winner);
    var changes =
        Change.differences(player, target, Optional.empty()).stream()
            .filter(c -> !"spread".equals(c.item()) || !PlanCode.coordinated(winner.equipment()))
            .toList();
    return new Advice(RivalMatch.VERSION, gain, Optional.of(new Suggestion(gain, saved, changes)));
  }

  private List<Finale> survivors(List<Finale> plans, Map<Finale, Scores> scores, int end) {
    return plans.stream()
        .filter(p -> reachable(p) && end - get(scores, p).count(end) <= 20)
        .toList();
  }

  /** Reconstruct the shortlist from committed rounds, without replaying any simulation. */
  public Step next(Game player, long seed, List<List<List<Slice>>> rounds) {
    var year = year(player);
    var parts = new ArrayList<List<Slice>>();
    var plans = PLANS;
    int first = 1;
    int round = 0;
    int high = 0;
    Map<Finale, Scores> scores = Map.of();
    for (int end : ENDS) {
      if (round == rounds.size()) {
        return new Step(
            portions(seed, first, end, plans),
            Optional.empty(),
            PLANS.size(),
            plans.size(),
            high,
            first - 1);
      }
      parts.addAll(rounds.get(round));
      round++;
      scores = new HashMap<>(Finale.merge(end, parts));
      var qualified = survivors(plans, scores, end);
      if (qualified.isEmpty()) {
        if (round == rounds.size()) {
          return new Step(
              portions(seed, 1, Finale.DAYS, PLANS),
              Optional.empty(),
              PLANS.size(),
              PLANS.size(),
              0,
              0);
        }
        scores = Finale.merge(Finale.DAYS, rounds.get(round));
        high = scores.values().stream().mapToInt(r -> r.count(Finale.DAYS)).max().orElseThrow();
        break;
      }
      var keep = new HashSet<>(qualified);
      plans = plans.stream().filter(p -> keep.contains(p) || fits(year, p)).toList();
      scores.keySet().retainAll(new HashSet<>(plans));
      high = scores.values().stream().mapToInt(r -> r.count(end)).max().orElseThrow();
      first = end + 1;
    }
    var leaders = leaders(scores);
    return new Step(
        List.of(),
        Optional.of(choose(player, leaders, scores)),
        PLANS.size(),
        1,
        high,
        Finale.DAYS);
  }

  public Answer play(Game player, long seed, Runner runner) {
    validate(player);
    var rounds = new ArrayList<List<List<Slice>>>();
    while (true) {
      var step = next(player, seed, rounds);
      if (step.answer().isPresent()) {
        return step.answer().orElseThrow();
      }
      rounds.add(runner.run(step.work()));
    }
  }

  Map<Finale, Scores> race(long seed, Runner runner) {
    var parts = new ArrayList<List<Slice>>();
    var plans = PLANS;
    int first = 1;
    for (int end : ENDS) {
      parts.addAll(runner.run(portions(seed, first, end, plans)));
      var scores = Finale.merge(end, parts);
      plans = survivors(plans, scores, end);
      first = end + 1;
    }
    if (plans.isEmpty()) {
      var full = Finale.merge(Finale.DAYS, runner.run(portions(seed, 1, Finale.DAYS, PLANS)));
      return full;
    }
    var scores = new HashMap<Finale, Scores>();
    var all = Finale.merge(Finale.DAYS, parts);
    plans.forEach(p -> scores.put(p, get(all, p)));
    return scores;
  }

  record Candidate(Game game, Score score) {}

  List<Candidate> leaders(Map<Finale, Scores> scores) {
    var ranked = scores.keySet().stream().sorted(Comparator.comparingInt(Finale::index)).toList();
    var counts = new int[PlanCode.SIZE];
    var awards = new int[PlanCode.SIZE];
    scores.forEach(
        (p, r) -> {
          int index = p.index();
          counts[index] = r.count(Finale.DAYS);
          awards[index] = Finale.stars(counts[index]);
        });
    var result = new ArrayList<Candidate>();
    var best =
        ranked.stream()
            .filter(this::reachable)
            .mapToInt(p -> counts[p.index()])
            .max()
            .orElseThrow();
    int floor = 12 + Finale.stars(best);
    var shortlist =
        ranked.stream()
            .filter(p -> counts[p.index()] >= best - TIE && (floor < PERFECT || reachable(p)))
            .toList();
    Consumer<Year> consider =
        y -> {
          for (var p : shortlist) {
            int safe = counts[p.index()];
            var score = new Score(y.stars() + awards[p.index()], safe);
            if (score.stars() >= floor && fits(y, p)) {
              result.add(new Candidate(game(y, p), score));
            }
          }
        };
    if (floor == PERFECT) {
      perfect.forEach(consider);
    } else {
      search.contenders(floor - 3, consider);
    }
    var top = best(result);
    return result.stream().filter(c -> c.score().wins(top)).toList();
  }

  private static Score best(List<Candidate> candidates) {
    return candidates.stream()
        .map(Candidate::score)
        .max(Comparator.comparingInt(Score::stars).thenComparingInt(Score::safe))
        .orElseThrow();
  }

  private static Candidate closest(Game player, List<Candidate> leaders) {
    return leaders.stream()
        .min(Comparator.comparingInt(x -> x.game().distance(player)))
        .orElseThrow();
  }

  Answer choose(Game player, List<Candidate> leaders, Map<Finale, Scores> scores) {
    var top = best(leaders);
    var c = target(player, leaders, scores);
    var own = get(scores, player.finale());
    var mine = score(year(player), own);
    boolean win = mine.wins(top);
    boolean local = !win && c.game().seasons().equals(player.seasons());
    var reason = win ? Optional.<Reason>empty() : explain(player, c.game(), scores);
    var changes = Change.differences(player, c.game(), reason);
    boolean dominant =
        reason
            .filter(
                r ->
                    (r.days() > 0 && 2 * r.days() >= c.score().safe() - mine.safe())
                        || (r.stars() > 0
                            && 2 * r.stars()
                                >= (local
                                    ? c.score().stars() - mine.stars()
                                    : year(c.game()).stars() - year(player).stars())))
            .isPresent();
    return new Answer(
        c.game(),
        c.score(),
        top,
        win,
        reason,
        local ? FINALE : "YEAR",
        mine,
        own.slice(player.finale(), 1, Finale.DAYS).codes(),
        get(scores, c.game().finale()).slice(c.game().finale(), 1, Finale.DAYS).codes(),
        changes,
        dominant);
  }

  private static Score score(Year y, Scores result) {
    int safe = result.count(Finale.DAYS);
    return new Score(y.stars() + Finale.stars(safe), safe);
  }

  private Candidate target(Game player, List<Candidate> leaders, Map<Finale, Scores> scores) {
    var y = year(player);
    var mine = score(y, get(scores, player.finale()));
    var top = best(leaders);
    if (mine.wins(top)) {
      return closest(player, leaders.stream().filter(c -> c.score().equals(top)).toList());
    }
    var options =
        affordable(y).stream()
            .map(p -> new Candidate(new Game(player.seasons(), p), score(y, get(scores, p))))
            .toList();
    var local = best(options);
    if (mine.wins(local)) {
      return closest(player, leaders);
    }
    return closest(player, options.stream().filter(c -> c.score().wins(local)).toList());
  }

  static Map<String, Finale> changes(Finale from, Finale to) {
    var changes = new LinkedHashMap<String, Finale>();
    int diff = from.index() ^ to.index();
    while (diff != 0) {
      int bit = Integer.lowestOneBit(diff);
      diff ^= bit;
      int next = from.index() ^ bit;
      // Adding the second coordinator switches off the now redundant timer fee.
      if (bit >= PlanCode.MODES && !PlanCode.valid(next)) {
        next ^= PlanCode.SPREAD_BIT;
      }
      if (PlanCode.valid(next)) {
        String name = PlanCode.name(bit);
        changes.put(name, Finale.plan(next));
      }
    }
    return changes;
  }

  private Optional<Reason> explain(Game player, Game rival, Map<Finale, Scores> scores) {
    var y = year(player);
    if (!player.seasons().equals(rival.seasons())) {
      return Change.differences(player, rival, Optional.empty()).stream()
          .filter(c -> !FINALE.equals(c.when()))
          .map(c -> seasonReason(player, y, c))
          .max(Comparator.comparingInt(Reason::stars));
    }
    var before = get(scores, player.finale());
    return changes(player.finale(), rival.finale()).entrySet().stream()
        .filter(e -> fits(y, e.getValue()))
        .map(e -> days(e.getKey(), before, get(scores, e.getValue())))
        .max(Comparator.comparingInt(Reason::days));
  }

  private Reason seasonReason(Game player, Year baseline, Change change) {
    var season = Season.valueOf(change.when());
    int index = Season.YEAR.indexOf(season);
    var seasons = new ArrayList<>(player.seasons());
    var plan = seasons.get(index);
    var item = change.item();
    int bit = Finale.ITEMS.indexOf(item);
    if ("spread".equals(item) && PlanCode.coordinated(plan.equipment())) {
      return new Reason(item, season, "none", 0, 0, 0);
    }
    if (bit < 0) {
      seasons.set(
          index,
          Finale.plan(
              plan.index() ^ ("night".equals(item) ? PlanCode.ALL_NIGHT : PlanCode.SPREAD_BIT)));
    } else {
      for (int i = index; i < Season.YEAR.size(); i++) {
        var old = seasons.get(i);
        int mask = change.enabled() ? old.equipment() | (1 << bit) : old.equipment() & ~(1 << bit);
        seasons.set(
            i, new Finale(mask, old.allNight(), old.spread() && !PlanCode.coordinated(mask)));
      }
    }
    int gain = annualGain(baseline, seasons);
    return new Reason(item, season, gain > 0 ? "stars" : "none", 0, gain, 0);
  }

  private int annualGain(Year baseline, List<Finale> seasons) {
    var path = new ArrayList<CampaignSearch.Choice>();
    int cash = 0;
    int previous = 0;
    for (var p : seasons) {
      var choice = search.choice(path.size(), p.equipment(), p.allNight(), p.spread());
      cash = choice.balance(PRICES, previous, cash);
      if (cash < 0) {
        return 0;
      }
      previous = p.equipment();
      path.add(choice);
    }
    return search.example(path).stars() - baseline.stars();
  }

  private record Failure(Season season, String cause) {}

  private static Reason days(String name, Scores before, Scores after) {
    var counts = new LinkedHashMap<Failure, Integer>();
    for (int i = 1; i <= Finale.DAYS; i++) {
      if (after.safe(i) && !before.safe(i)) {
        counts.merge(
            new Failure(Season.YEAR.get((i - 1) % Season.YEAR.size()), before.cause(i)),
            1,
            Integer::sum);
      }
    }
    var main =
        counts.entrySet().stream()
            .max(Map.Entry.comparingByValue())
            .map(Map.Entry::getKey)
            .orElse(new Failure(Season.AUTUMN, "none"));
    return new Reason(
        name,
        main.season(),
        main.cause(),
        after.count(Finale.DAYS) - before.count(Finale.DAYS),
        Finale.stars(after.count(Finale.DAYS)) - Finale.stars(before.count(Finale.DAYS)),
        counts.getOrDefault(main, 0));
  }
}
