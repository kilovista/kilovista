// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import com.kilovista.engine.RivalMatch;
import com.kilovista.engine.WorldCampaign;
import com.kilovista.engine.WorldCampaign.FinaleCause;
import com.kilovista.engine.WorldCampaign.FinaleForecast;
import com.kilovista.engine.WorldCampaign.FinaleReading;
import com.kilovista.engine.WorldCampaign.FinaleSummary;
import com.kilovista.engine.world.Campaign;
import com.kilovista.engine.world.Season;
import com.kilovista.engine.world.WorldDay;
import com.kilovista.engine.world.WorldTime;
import com.kilovista.engine.world.district.CampaignPhysics.Preview;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.ForkJoinPool;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import jdk.jfr.Event;
import jdk.jfr.Label;
import jdk.jfr.Name;
import jdk.jfr.StackTrace;

/**
 * One installed kit and timer setting. Equipment bits from least significant are coordination A/B,
 * batteries A/B/station, transformers A/B, inverters A/B, station upgrade and insulation A/B.
 * Spread applies only in estates without coordination.
 */
public record Finale(int equipment, boolean allNight, boolean spread) {
  public Finale {
    if (equipment < 0
        || equipment > FinalePhysics.ALL
        || (spread && PlanCode.coordinated(equipment))) {
      throw new IllegalArgumentException("Invalid equipment or timers");
    }
  }

  public record Prices(int TS, int WA, int WB) {}

  public record Rules(
      int grant,
      Prices prices,
      int spreadFee,
      List<Integer> starLimits,
      int days,
      int secondCarPercent,
      int squareKw,
      int squareStartHour,
      int squareEndHour,
      int homesPerEstate) {
    public Rules {
      starLimits = List.copyOf(starLimits);
    }
  }

  static final int DAYS = WorldCampaign.FINALE_DAYS;

  public static final long TRIAL_SEED = 1;

  private static final List<Integer> LIMITS = List.of(850, 950, 980);

  private static final String CODES = ".ABCDEFGHIJKLMNOPQ";

  static final List<String> ITEMS =
      Stream.concat(CampaignRules.ITEMS.stream(), Stream.of("TS", "WA", "WB")).toList();

  static Rules rules() {
    var city = FinaleEvent.CITY;
    int insulation = 60;
    return new Rules(
        140,
        new Prices(120, insulation, insulation),
        8,
        LIMITS,
        DAYS,
        city.secondCarPercent(),
        city.squareKw(),
        FinaleEvent.START,
        FinaleEvent.END,
        city.homes());
  }

  public static Finale from(WorldCampaign.Settings settings) {
    return new Finale(
        CampaignPlanner.equipment(settings.items(), ITEMS), settings.full(), settings.spread());
  }

  public static int stars(int safe) {
    int stars = 0;
    for (int limit : LIMITS) {
      if (safe >= limit) {
        stars++;
      }
    }
    return stars;
  }

  int mode() {
    return PlanCode.mode(allNight, spread);
  }

  public int index() {
    return PlanCode.pack(equipment, mode());
  }

  int group() {
    return PlanCode.pack(equipment & PlanCode.SHARED, mode());
  }

  static Finale plan(int i) {
    return PlanCode.unpack(i);
  }

  public record Result(double peak, boolean ready, String cause, double bill) {
    public boolean safe() {
      return peak <= 1 && ready;
    }
  }

  /** Day numbers 1 to 1,000 cycle through seasons so every prefix is balanced. */
  public Result day(long seed, int number) {
    var preview = single(seed, number);
    var r = TrialStats.read(preview, rating());
    var bill = CampaignPlanner.bill(preview, CampaignPhysics.networkCharge(equipment));
    return new Result(
        r.peak(),
        r.ready(),
        r.overloaded() ? r.cause() : r.ready() ? "" : "departure",
        bill.total());
  }

  private int rating() {
    return (equipment & FinalePhysics.STATION) == 0
        ? WorldDistrict.SUBSTATION_KVA
        : FinalePhysics.RATING;
  }

  private static WorldDay trial(Season season, long seed, int number) {
    return season.trial(seed, Math.ceilDiv(number, Season.YEAR.size()), Campaign.RIVERSIDE);
  }

  public static WorldCampaign.Weather weather(int seed) {
    var temperatures = new ArrayList<Double>(DAYS);
    var sun = new ArrayList<Double>(DAYS);
    for (int i = 1; i <= DAYS; i++) {
      var season = season(i);
      var day = trial(season, seed, i);
      // At 21:00 the daily cycle crosses the mean and the winter offset is active.
      temperatures.add(StrictMath.round(season.outdoorC(36, day) * 10) / 10.0);
      sun.add(StrictMath.round(day.sun() * 100) / 100.0);
    }
    return new WorldCampaign.Weather(
        RivalMatch.VERSION, List.copyOf(temperatures), List.copyOf(sun));
  }

  private record Replay(
      FinalePhysics physics, Function<CampaignPhysics.Day, Preview> controller, Season season) {
    Preview actual(long seed, int number) {
      return controller.apply(physics.compact(trial(season, seed, number)));
    }
  }

  private Replay prepare(Season season) {
    return prepare(season, false);
  }

  private Replay prepare(Season season, boolean trace) {
    var physics = new FinalePhysics(FinaleEvent.CITY, season, equipment, mode());
    var controller =
        new CampaignPhysics(CampaignRules.SEED)
            .draws(physics.forecastDay(), equipment, CampaignRules.BATTERY, trace);
    return new Replay(physics, controller, season);
  }

  private Preview single(long seed, int number) {
    return prepare(season(number)).actual(seed, number);
  }

  public FinaleReading replay(int number) {
    return replay(number, TRIAL_SEED);
  }

  public FinaleReading replay(int number, long seed) {
    var preview = prepare(season(number), true).actual(seed, number);
    var stats = TrialStats.read(preview, rating());
    var season = season(number);
    double network = CampaignPhysics.networkCharge(equipment);
    var day = CampaignPlanner.day(preview, network, rating());
    return new FinaleReading(
        season.name(),
        season.start().atZone(WorldTime.ZONE).toOffsetDateTime().toString(),
        stats.safe(),
        code(stats.code()),
        day,
        GridReason.of(day, preview, equipment, rating()));
  }

  private static String code(int index) {
    return String.valueOf(CODES.charAt(index));
  }

  private FinaleForecast forecast(Replay replay) {
    var preview = replay.controller().apply(replay.physics().forecastDay());
    var sites = new LinkedHashMap<String, Double>();
    for (var values : CampaignPlanner.readings(preview, rating())) {
      sites.put(
          CampaignPlanner.SITES.get(sites.size()),
          Arrays.stream(values).map(StrictMath::abs).max().orElseThrow());
    }
    return new FinaleForecast(replay.season().name(), Collections.unmodifiableMap(sites));
  }

  /** The four seed-independent planning days, without running any trials. */
  public List<FinaleForecast> forecast() {
    return Season.YEAR.stream().map(this::prepare).map(this::forecast).toList();
  }

  public FinaleSummary summary() {
    return summary(TRIAL_SEED);
  }

  public FinaleSummary summary(long seed) {
    var seasons = Season.YEAR.stream().map(this::prepare).toList();
    var days = new StringBuilder(DAYS);
    var counts = new int[CODES.length()];
    for (int i = 0; i < DAYS; i++) {
      var preview = seasons.get(i % seasons.size()).actual(seed, i + 1);
      int index = TrialStats.read(preview, rating()).code();
      days.append(CODES.charAt(index));
      counts[index]++;
    }
    var causes =
        IntStream.range(1, counts.length)
            .filter(i -> counts[i] > 0)
            .mapToObj(i -> new FinaleCause(code(i), counts[i]))
            .sorted(Comparator.comparingInt(FinaleCause::count).reversed())
            .toList();
    var items =
        IntStream.range(0, ITEMS.size())
            .filter(i -> (equipment & (1 << i)) != 0)
            .mapToObj(ITEMS::get)
            .toList();
    return new FinaleSummary(
        items,
        allNight,
        spread,
        counts[0],
        stars(counts[0]),
        days.toString(),
        causes,
        seasons.stream().map(this::forecast).toList());
  }

  private static Season season(int number) {
    if (number < 1 || number > DAYS) {
      throw new IllegalArgumentException("Day outside finale");
    }
    return Season.YEAR.get((number - 1) % Season.YEAR.size());
  }

  /** Indexed by day number, independent of worker order. */
  public static final class Scores {
    private static final int MISSED = 17;

    private final byte[] causes;

    private Scores(int days) {
      causes = new byte[days];
    }

    private byte causeAt(int index) {
      if (causes[index] < 0) {
        throw new IllegalStateException("Missing day");
      }
      return causes[index];
    }

    private void put(int index, int code) {
      if (code < 0 || (causes[index] >= 0 && causes[index] != code)) {
        throw new IllegalArgumentException("Invalid or conflicting result");
      }
      causes[index] = (byte) code;
    }

    Slice slice(Finale p, int first, int last) {
      var codes = new StringBuilder();
      for (int i = first - 1; i < last; i++) {
        codes.append(CODES.charAt(causeAt(i)));
      }
      return new Slice(p, first, codes.toString());
    }

    public boolean safe(int number) {
      return causeAt(number - 1) == 0;
    }

    public int count(int days) {
      int safe = 0;
      for (int i = 0; i < days; i++) {
        safe += causeAt(i) == 0 ? 1 : 0;
      }
      return safe;
    }

    public String cause(int number) {
      return describe(causeAt(number - 1));
    }

    static String describe(int code) {
      if (code == 0) {
        return "";
      }
      if (code == MISSED) {
        return "departure";
      }
      return CampaignPlanner.SITES.get((code - 1) / 4)
          + " "
          + List.of("solar export", "night peak", "evening peak", "day peak").get((code - 1) % 4);
    }
  }

  /** Same forecast and estate replay for plans differing only in downstream equipment. */
  public static Map<Finale, Scores> evaluate(
      List<Finale> plans, long seed, int days, ForkJoinPool pool) {
    season(days);
    var work =
        plans.stream().collect(Collectors.groupingBy(Finale::group)).values().stream()
            .map(g -> pool.submit(() -> new Portion(seed, 1, days, g).run()))
            .toList();
    return merge(days, work.stream().map(t -> t.join()).toList());
  }

  @Name("kilovista.RivalPortion")
  @StackTrace(false)
  @SuppressWarnings("UnusedVariable") // JFR reads the payload directly.
  private static final class PortionEvent extends Event {
    @Label("Plans")
    private final int plans;

    @Label("Days")
    private final int days;

    PortionEvent(int plans, int days) {
      this.plans = plans;
      this.days = days;
    }
  }

  /** Inclusive global day numbers. One character per day, using the summary alphabet. */
  public record Portion(long seed, int firstDay, int lastDay, List<Finale> plans) {
    public Portion {
      season(firstDay);
      season(lastDay);
      if (firstDay > lastDay) {
        throw new IllegalArgumentException("Empty range");
      }
      plans = List.copyOf(plans);
    }

    /** Each assigned plan must cover the entire range exactly once, in any order. */
    public boolean accepts(List<Slice> slices) {
      if (slices.size() != plans.size()) {
        return false;
      }
      var missing = new HashSet<>(plans);
      for (var slice : slices) {
        if (!missing.remove(slice.plan())
            || slice.firstDay() != firstDay
            || slice.codes().length() != lastDay - firstDay + 1
            || slice.codes().chars().anyMatch(code -> CODES.indexOf(code) < 0)) {
          return false;
        }
      }
      return true;
    }

    public List<Slice> run() {
      var event = new PortionEvent(plans.size(), lastDay - firstDay + 1);
      event.begin();
      var result = compute();
      event.commit();
      return result;
    }

    private List<Slice> compute() {
      var scores = new HashMap<Finale, Scores>();
      for (var plan : plans) {
        scores.put(plan, new Scores(lastDay - firstDay + 1));
      }
      var groups = plans.stream().collect(Collectors.groupingBy(Finale::group));
      for (var group : groups.values()) {
        for (var season : Season.YEAR) {
          new Batch(group, season).run(scores, seed, firstDay, lastDay);
        }
      }
      return plans.stream()
          .map(
              p -> {
                var codes = new StringBuilder();
                for (byte cause : Objects.requireNonNull(scores.get(p)).causes) {
                  codes.append(CODES.charAt(cause));
                }
                return new Slice(p, firstDay, codes.toString());
              })
          .toList();
    }
  }

  public record Slice(Finale plan, int firstDay, String codes) {}

  public static Map<Finale, Scores> merge(int days, List<List<Slice>> parts) {
    var scores = new HashMap<Finale, Scores>();
    for (var part : parts) {
      for (var slice : part) {
        var target =
            scores.computeIfAbsent(
                slice.plan(),
                p -> {
                  var blank = new Scores(days);
                  Arrays.fill(blank.causes, (byte) -1);
                  return blank;
                });
        for (int i = 0; i < slice.codes().length(); i++) {
          target.put(slice.firstDay() - 1 + i, CODES.indexOf(slice.codes().charAt(i)));
        }
      }
    }
    return Map.copyOf(scores);
  }

  private record Batch(List<Finale> plans, Season season) {
    void run(Map<Finale, Scores> scores, long seed, int start, int days) {
      var first = plans.getFirst();
      var p = new FinalePhysics(FinaleEvent.CITY, season, first.equipment, first.mode());
      var output = new Scores[PlanCode.SIZE];
      for (var plan : plans) {
        output[plan.index()] = Objects.requireNonNull(scores.get(plan));
      }
      for (int n = Season.YEAR.indexOf(season); n < days; n += Season.YEAR.size()) {
        if (n + 1 < start) {
          continue;
        }
        var day = p.compact(trial(season, seed, n + 1));
        int j = n + 1 - start;
        p.combine(
            day,
            (index, a, b, c, s, ready, cause) -> {
              var target = output[index];
              if (target != null) {
                target.causes[j] = (byte) cause;
              }
            });
      }
    }
  }
}
