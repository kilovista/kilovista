// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import com.kilovista.engine.world.Campaign;
import com.kilovista.engine.world.PowerSeries;
import com.kilovista.engine.world.Season;
import com.kilovista.engine.world.WorldDay;
import com.kilovista.engine.world.WorldEstate;
import com.kilovista.engine.world.WorldPower;
import com.kilovista.engine.world.WorldRun;
import com.kilovista.engine.world.WorldScenario;
import com.kilovista.engine.world.WorldScenario.Timers;
import com.kilovista.engine.world.WorldTime;
import com.kilovista.engine.world.district.CommunityBattery.Load;
import com.kilovista.engine.world.district.CommunityBattery.Plan;
import com.kilovista.engine.world.district.CommunityBattery.Run;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Function;
import java.util.function.IntFunction;
import org.jspecify.annotations.Nullable;

/** Equipment bits identify the nine independent one-off purchases. */
final class CampaignPhysics {
  static final int COORD_A = 1;

  static final int COORD_B = 2;

  static final int BOTH = COORD_A | COORD_B;

  static final int BAT_A = 4;

  static final int BAT_B = 8;

  static final int BAT_SUB = 16;

  static final int LARGE_A = 32;

  static final int LARGE_B = 64;

  static final int INV_A = 128;

  static final int INV_B = 256;

  static final int INVERTERS = INV_A | INV_B;

  static final int UPGRADES = LARGE_A | LARGE_B;

  static final int ALL = 511;

  static final double DEPTH = .40;

  static final int NETWORK_FEE_PER_HOUSE = 40;

  private static final Campaign CAMPAIGN = Campaign.RIVERSIDE;

  static final double REVERSE_LIMIT = CAMPAIGN.reverseLimit();

  private static final int UPGRADED_B_KVA = 400;

  private final long seed;

  private final Map<Settings, CachedDays> cache = new ConcurrentHashMap<>();

  private final Map<Settings, CachedDays> hardCache = new ConcurrentHashMap<>();

  // Keep the expensive simulation outside the map's bin lock, even on hash collisions.
  private final class CachedDays {
    private @Nullable List<Day> value;

    synchronized List<Day> get(Settings settings, boolean hard) {
      if (value == null) {
        if (hard) {
          var replay = settings.forecast(seed);
          value = settings.season().hardDays().stream().map(replay).map(Day::from).toList();
        } else {
          value = simulate(settings);
        }
      }
      return value;
    }
  }

  private List<Day> days(Settings settings) {
    return cache.computeIfAbsent(settings, ignored -> new CachedDays()).get(settings, false);
  }

  List<Preview> hard(Settings settings, int owned, CommunityBattery battery) {
    var apply = draws(days(settings).getFirst(), owned, battery, true);
    var cached = hardCache.computeIfAbsent(settings, ignored -> new CachedDays());
    return cached.get(settings, true).stream().map(apply).toList();
  }

  CampaignPhysics(long seed) {
    this.seed = seed;
  }

  record Settings(Season season, int coordination, boolean full, boolean spread) {
    Timers timer(int estate) {
      if ((coordination & estate) != 0) {
        return Timers.COORDINATED;
      }
      return spread ? Timers.STAGGERED : Timers.SYNCHRONISED;
    }

    WorldDistrictRun simulate(long seed, int index) {
      var day = index == 0 ? season.forecast() : season.draw(seed, index, CAMPAIGN);
      return forecast(seed).apply(day);
    }

    Function<WorldDay, WorldDistrictRun> forecast(long seed) {
      var scenario =
          new WorldScenario(seed, WorldDistrict.HOUSES, full ? 1 : .5, Timers.COORDINATED, 0);
      return WorldDistrictRun.forecast(scenario, season, CAMPAIGN, timer(COORD_A), timer(COORD_B));
    }
  }

  record Outcome(
      double forecast,
      double worst,
      boolean ready,
      double energy,
      double batteryEnergy,
      double network,
      double lostSolar,
      double curtailedKwh,
      List<Balance> balances) {
    double bill() {
      return energy + batteryEnergy + network + lostSolar;
    }
  }

  static double networkCharge(int owned) {
    int a = (owned & LARGE_A) == 0 ? 0 : WorldEstate.DEFAULT_HOUSE_COUNT;
    int b = (owned & LARGE_B) == 0 ? 0 : WorldDistrict.HOUSES_B;
    return (a + b) * NETWORK_FEE_PER_HOUSE;
  }

  record Balance(double a, double b, double sub) {}

  record Day(
      List<Load> a,
      List<Load> b,
      List<Load> sub,
      PowerSeries solarA,
      PowerSeries solarB,
      List<WorldDistrictRun.BlockStep> connections,
      long carsReady,
      int carsTotal,
      double block,
      boolean ready,
      double bill) {
    Day {
      a = List.copyOf(a);
      b = List.copyOf(b);
      sub = List.copyOf(sub);
      connections = List.copyOf(connections);
    }

    static Day from(WorldDistrictRun run) {
      int size = run.steps().size();
      var a = new Load[size];
      var b = new Load[size];
      var sub = new Load[size];
      var solarA = new double[size];
      var solarB = new double[size];
      for (int i = 0; i < size; i++) {
        var step = run.steps().get(i);
        solarA[i] = solar(step.estateA());
        solarB[i] = solar(step.estateB());
        a[i] = new Load(step.estateA().transformerW(), DistrictGrid.baseW(step.estateA()));
        b[i] = new Load(step.estateB().transformerW(), DistrictGrid.baseW(step.estateB()));
        sub[i] = new Load(step.substationW(), a[i].base() + b[i].base() + step.block().baseW());
      }
      int cars = run.estateA().cars().size() + run.estateB().cars().size() + run.blockCars().size();
      return new Day(
          List.of(a),
          List.of(b),
          List.of(sub),
          new PowerSeries(solarA),
          new PowerSeries(solarB),
          run.steps().stream().map(WorldDistrictRun.Step::block).toList(),
          run.carsReady(),
          cars,
          run.worstRelativeLoading(WorldDistrictRun.Site.BLOCK),
          run.carsReady() == cars,
          run.cost());
    }

    private static double solar(WorldRun.Step step) {
      return step.houses().stream().mapToDouble(h -> h.power().pvW()).sum();
    }

    double peak(int owned, Dispatch plan) {
      double peak = block;

      for (int i = 0; i < a.size(); i++) {
        double left = plan.left().delta().at(i);
        double right = plan.right().delta().at(i);
        peak = Math.max(peak, a.get(i).relative(left, ratingA(owned), REVERSE_LIMIT));
        peak = Math.max(peak, b.get(i).relative(right, ratingB(owned), REVERSE_LIMIT));
        peak =
            Math.max(
                peak,
                sub.get(i)
                    .relative(
                        left + right + plan.sub().watts().at(i), WorldDistrict.SUBSTATION_KVA, 1));
      }
      return peak;
    }
  }

  static int ratingA(int owned) {
    return (owned & LARGE_A) == 0 ? WorldDistrict.TRANSFORMER_A_KVA : 630;
  }

  static int ratingB(int owned) {
    return (owned & LARGE_B) == 0 ? WorldDistrict.TRANSFORMER_B_KVA : UPGRADED_B_KVA;
  }

  // The target is signed active power after accounting for the fixed reactive load.
  static double trim(Load load, double batteryW, double solarW, double depth, double limitVa) {
    double net = load.watts() + batteryW;
    if (net >= 0 || WorldPower.transformerVa(net, load.base()) <= limitVa) {
      return 0;
    }
    double needed = Math.max(0, load.target(-limitVa) - net);
    // Keep cancellation in the inverse VA calculation from leaving a one-ulp overload.
    double bound = Math.min(depth * solarW, -net);
    double cut = Math.min(bound, needed + 4 * Math.ulp(limitVa));
    if (cut == bound || withinLimit(load, batteryW + cut, limitVa)) {
      return cut;
    }
    // With a high reactive component, the inverse can be ill-conditioned. Verify the
    // actual addition order used for scoring and keep the feasible end of the bracket.
    for (int i = 0; i < 54; i++) {
      double middle = (cut + bound) / 2;
      if (withinLimit(load, batteryW + middle, limitVa)) {
        bound = middle;
      } else {
        cut = middle;
      }
    }
    return bound;
  }

  private static boolean withinLimit(Load load, double delta, double limitVa) {
    return WorldPower.transformerVa(load.watts() + delta, load.base()) <= limitVa;
  }

  record SiteFlow(Run battery, PowerSeries delta, double curtailedKwh, double lostSolar) {
    static SiteFlow dispatch(
        Run run, List<Load> loads, PowerSeries solar, double depth, double limitVa) {
      if (depth == 0) {
        return new SiteFlow(run, run.watts(), 0, 0);
      }
      var delta = run.watts().toArray();
      double curtailed = 0;
      double lost = 0;
      for (int i = 0; i < loads.size(); i++) {
        double cut = trim(loads.get(i), delta[i], solar.at(i), depth, limitVa);
        if (cut > 0) {
          curtailed += cut * CommunityBattery.HOURS / 1000;
          lost -= WorldRun.meterCost(-cut, WorldTime.ratePerKwh(i));
          delta[i] += cut;
        }
      }
      return new SiteFlow(run, new PowerSeries(delta), curtailed, lost);
    }
  }

  record Dispatch(SiteFlow left, SiteFlow right, Run sub) {
    Balance balance() {
      return new Balance(
          left.battery().changeWh() / 1000,
          right.battery().changeWh() / 1000,
          sub.changeWh() / 1000);
    }
  }

  record Controller(
      CommunityBattery battery,
      Optional<Plan> a,
      Optional<Plan> b,
      Optional<Plan> sub,
      double depthA,
      double depthB,
      double limitA,
      double limitB) {
    static Controller plan(Day forecast, int owned, CommunityBattery battery) {
      Optional<Plan> a =
          (owned & BAT_A) == 0 ? Optional.empty() : Optional.of(battery.plan(forecast.a()));
      Optional<Plan> b =
          (owned & BAT_B) == 0 ? Optional.empty() : Optional.of(battery.plan(forecast.b()));
      var local =
          new Controller(
              battery,
              a,
              b,
              Optional.empty(),
              (owned & INV_A) == 0 ? 0 : DEPTH,
              (owned & INV_B) == 0 ? 0 : DEPTH,
              ratingA(owned) * 1000 * REVERSE_LIMIT,
              ratingB(owned) * 1000 * REVERSE_LIMIT);
      if ((owned & BAT_SUB) == 0) {
        return local;
      }
      var flows = local.apply(forecast);
      var station = battery.plan(upstream(forecast, flows.left(), flows.right()));
      return new Controller(
          battery,
          a,
          b,
          Optional.of(station),
          local.depthA(),
          local.depthB(),
          local.limitA(),
          local.limitB());
    }

    static List<Load> upstream(Day day, SiteFlow left, SiteFlow right) {
      var loads = new Load[day.sub().size()];
      for (int i = 0; i < loads.length; i++) {
        var load = day.sub().get(i);
        loads[i] = new Load(load.watts() + left.delta().at(i) + right.delta().at(i), load.base());
      }
      return List.of(loads);
    }

    Dispatch apply(Day day) {
      return apply(day, null);
    }

    private Run follow(
        Plan plan, List<Load> loads, String site, @Nullable Map<String, List<Integer>> charge) {
      if (charge == null) {
        return battery.follow(plan, loads);
      }
      var trace = new ArrayList<Integer>(loads.size());
      var run = battery.follow(plan, loads, trace);
      charge.put(site, List.copyOf(trace));
      return run;
    }

    Dispatch apply(Day day, @Nullable Map<String, List<Integer>> charge) {
      var off = new Run(new PowerSeries(new double[day.a().size()]), 0);
      var left =
          SiteFlow.dispatch(
              a.map(p -> follow(p, day.a(), "A", charge)).orElse(off),
              day.a(),
              day.solarA(),
              depthA,
              limitA);
      var right =
          SiteFlow.dispatch(
              b.map(p -> follow(p, day.b(), "B", charge)).orElse(off),
              day.b(),
              day.solarB(),
              depthB,
              limitB);
      var station =
          sub.map(p -> follow(p, upstream(day, left, right), "SUBSTATION", charge)).orElse(off);
      return new Dispatch(left, right, station);
    }
  }

  record Preview(
      Day day, Dispatch dispatch, int ratingA, int ratingB, Map<String, List<Integer>> charge) {}

  // Share the immutable forecast controller, never materialize sibling draws.
  IntFunction<Preview> draws(Settings settings, int owned, CommunityBattery battery) {
    var replay = settings.forecast(seed);
    var apply = draws(Day.from(replay.apply(settings.season().forecast())), owned, battery, true);
    return index ->
        apply.apply(
            Day.from(
                replay.apply(
                    index == 0
                        ? settings.season().forecast()
                        : settings.season().draw(seed, index, CAMPAIGN))));
  }

  Function<Day, Preview> draws(Day forecast, int owned, CommunityBattery battery) {
    return draws(forecast, owned, battery, false);
  }

  Function<Day, Preview> draws(Day forecast, int owned, CommunityBattery battery, boolean trace) {
    var control = Controller.plan(forecast, owned, battery);
    return day -> {
      var charge = trace ? new LinkedHashMap<String, List<Integer>>() : null;
      var dispatch = control.apply(day, charge);
      return new Preview(
          day,
          dispatch,
          ratingA(owned),
          ratingB(owned),
          charge == null ? Map.of() : Collections.unmodifiableMap(charge));
    };
  }

  List<Preview> preview(Settings settings, int owned, CommunityBattery battery) {
    var runs = days(settings);
    return runs.stream().map(draws(runs.getFirst(), owned, battery, true)).toList();
  }

  private List<Day> simulate(Settings settings) {
    var result = new ArrayList<Day>();
    for (int i = 0; i <= 3; i++) {
      result.add(Day.from(settings.simulate(seed, i)));
    }
    return result;
  }

  Outcome evaluate(
      Season season, int owned, boolean full, boolean spread, CommunityBattery battery) {
    var settings = new Settings(season, owned & BOTH, full, spread);
    var runs = days(settings);
    var forecast = runs.getFirst();
    var control = Controller.plan(forecast, owned, battery);
    var balances = new ArrayList<Balance>();
    double batteryEnergy = 0;
    double lost = 0;
    double curtailed = 0;
    double worst = 0;
    double bill = 0;
    boolean ready = true;
    for (var day : runs.subList(1, runs.size())) {
      var plan = control.apply(day);
      balances.add(plan.balance());
      batteryEnergy += plan.left().battery().cost() + plan.right().battery().cost();
      lost += plan.left().lostSolar() + plan.right().lostSolar();
      curtailed += plan.left().curtailedKwh() + plan.right().curtailedKwh();
      worst = Math.max(worst, day.peak(owned, plan));
      ready &= day.ready();
      bill += day.bill();
    }
    return new Outcome(
        forecast.peak(owned, control.apply(forecast)),
        worst,
        ready,
        bill,
        batteryEnergy,
        networkCharge(owned),
        lost,
        curtailed,
        List.copyOf(balances));
  }
}
