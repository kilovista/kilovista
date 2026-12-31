// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import static com.kilovista.engine.world.district.CampaignRules.BATTERY;
import static com.kilovista.engine.world.district.CampaignRules.SEED;

import com.kilovista.engine.world.Campaign;
import com.kilovista.engine.world.EstateReplay;
import com.kilovista.engine.world.PowerSeries;
import com.kilovista.engine.world.Season;
import com.kilovista.engine.world.WorldDay;
import com.kilovista.engine.world.WorldPower;
import com.kilovista.engine.world.WorldScenario;
import com.kilovista.engine.world.WorldTime;
import com.kilovista.engine.world.district.CampaignPhysics.Day;
import com.kilovista.engine.world.district.CampaignPhysics.SiteFlow;
import com.kilovista.engine.world.district.CommunityBattery.Load;
import com.kilovista.engine.world.district.CommunityBattery.Plan;
import com.kilovista.engine.world.district.CommunityBattery.Run;
import java.util.List;

/** A joint forecast includes upstream rescheduling. Only the resulting timers are replayed. */
final class FinalePhysics {
  static final int STATION = 512;

  static final int WALL_A = 1024;

  static final int WALL_B = 2048;

  static final int ALL = 4095;

  static final int RATING = 1000;

  private static final double REVERSE = Campaign.RIVERSIDE.reverseLimit();

  private static final Run OFF = new Run(new PowerSeries(new double[WorldTime.STEPS]), 0);

  private final WorldDistrictRun.Regional region;

  private final Day forecast;

  private final EstateReplay left;

  private final EstateReplay right;

  private final Plan planA;

  private final Plan planB;

  private final Plan[] upstream = new Plan[64];

  private final int[] groups = new int[64];

  private final int base;

  private final int mode;

  private final FinaleEvent event;

  FinalePhysics(FinaleEvent event, Season season, int mask, int mode) {
    this.event = event;
    this.mode = mode;
    base = mask & PlanCode.SHARED;
    var a =
        Campaign.RIVERSIDE.installed(
            event.secondCarPercent(), true, event.homes(), (mask & WALL_A) != 0);
    var b =
        Campaign.RIVERSIDE.installed(
            event.secondCarPercent(), true, event.homes(), (mask & WALL_B) != 0);
    var settings =
        new CampaignPhysics.Settings(
            season, mask & CampaignPhysics.BOTH, PlanCode.full(mode), PlanCode.spread(mode));
    var scenario =
        new WorldScenario(
            SEED,
            WorldDistrict.HOUSES,
            settings.full() ? 1 : .5,
            WorldScenario.Timers.COORDINATED,
            0);
    region =
        WorldDistrictRun.regional(
            scenario,
            season,
            a,
            b,
            settings.timer(CampaignPhysics.COORD_A),
            settings.timer(CampaignPhysics.COORD_B));
    left = new EstateReplay(region.left(), region.forecast().estateA(), season, a);
    right = new EstateReplay(region.right(), region.forecast().estateB(), season, b);
    // Replay the planned timers once, using the regional run for fixed base loads.
    forecast = compact(season.forecast(), Day.from(region.forecast()));
    planA = BATTERY.plan(forecast.a());
    planB = BATTERY.plan(forecast.b());
    var l = flows(forecast.a(), forecast.solarA(), planA, true);
    var r = flows(forecast.b(), forecast.solarB(), planB, false);
    for (int i = 0; i < 64; i++) {
      int key = l[i / 8].key() * 8 + r[i % 8].key();
      groups[i] = key;
      if (key == i) {
        upstream[key] =
            BATTERY.plan(
                CampaignPhysics.Controller.upstream(forecast, l[i / 8].flow(), r[i % 8].flow()));
      }
    }
  }

  Day forecastDay() {
    return forecast;
  }

  Day full(WorldDay weather) {
    return event.supply(Day.from(region.apply(weather)));
  }

  Day compact(WorldDay weather) {
    return compact(weather, forecast);
  }

  private Day compact(WorldDay weather, Day reference) {
    var a = left.apply(weather);
    var b = right.apply(weather);
    var block = region.parking(weather);
    var l = new Load[WorldTime.STEPS];
    var r = new Load[WorldTime.STEPS];
    var sub = new Load[WorldTime.STEPS];
    double peak = 0;
    for (int i = 0; i < WorldTime.STEPS; i++) {
      var step = block.steps().get(i);
      peak = StrictMath.max(peak, step.connectionRatio());
      l[i] = new Load(a.watts().at(i), reference.a().get(i).base());
      r[i] = new Load(b.watts().at(i), reference.b().get(i).base());
      sub[i] =
          new Load(
              a.watts().at(i) + b.watts().at(i) + step.connectionW(),
              reference.sub().get(i).base());
    }
    long ready = a.ready() + b.ready() + block.cars().stream().filter(c -> c.ready()).count();
    int total = reference.carsTotal();
    return event.supply(
        new Day(
            List.of(l),
            List.of(r),
            List.of(sub),
            a.solar(),
            b.solar(),
            block.steps(),
            ready,
            total,
            peak,
            ready == total,
            a.bill() + b.bill() + block.cost()));
  }

  // Local bits are battery, transformer and inverter. B uses the next bit after each A.
  private static int bits(int local, boolean a) {
    int battery = a ? CampaignPhysics.BAT_A : CampaignPhysics.BAT_B;
    int transformer = a ? CampaignPhysics.LARGE_A : CampaignPhysics.LARGE_B;
    int inverter = a ? CampaignPhysics.INV_A : CampaignPhysics.INV_B;
    return ((local & 1) == 0 ? 0 : battery)
        | ((local & 2) == 0 ? 0 : transformer)
        | ((local & 4) == 0 ? 0 : inverter);
  }

  record Flow(SiteFlow flow, int key, double peak, int step) {}

  private static Flow[] flows(List<Load> load, PowerSeries solar, Plan plan, boolean a) {
    var run = BATTERY.follow(plan, load);
    var result = new Flow[8];
    for (int i = 0; i < 8; i++) {
      int rating =
          a ? CampaignPhysics.ratingA(bits(i, true)) : CampaignPhysics.ratingB(bits(i, false));
      var battery = (i & 1) == 0 ? OFF : run;
      var flow =
          SiteFlow.dispatch(
              battery,
              load,
              solar,
              (i & 4) == 0 ? 0 : CampaignPhysics.DEPTH,
              rating * 1000 * REVERSE);
      int key = battery.watts().equals(flow.delta()) ? i & 1 : i;
      double peak = 0;
      int step = 0;
      for (int j = 0; j < WorldTime.STEPS; j++) {
        double value = load.get(j).relative(flow.delta().at(j), rating, REVERSE);
        if (value > peak) {
          peak = value;
          step = signed(j, load.get(j), flow.delta().at(j));
        }
      }
      result[i] = new Flow(flow, key, peak, step);
    }
    return result;
  }

  private static int signed(int i, Load load, double delta) {
    return load.watts() + delta < 0 ? -1 : i;
  }

  private record Station(double off, double on, int offStep, int onStep) {
    int step(int flags) {
      return (flags & 1) == 0 ? offStep : onStep;
    }
  }

  private Station stationPeaks(Day day, Flow a, Flow b, int pair) {
    var loads = CampaignPhysics.Controller.upstream(day, a.flow(), b.flow());
    var delta = BATTERY.follow(upstream[groups[pair]], loads).watts();
    int offStep = 0;
    int onStep = 0;
    double on = 0;
    double off = 0;
    for (int i = 0; i < WorldTime.STEPS; i++) {
      double local = a.flow().delta().at(i) + b.flow().delta().at(i);
      double low = va(day.sub().get(i), local);
      if (low > off) {
        off = low;
        offStep = signed(i, day.sub().get(i), local);
      }
      double high = va(day.sub().get(i), local + delta.at(i));
      if (high > on) {
        on = high;
        onStep = signed(i, day.sub().get(i), local + delta.at(i));
      }
    }
    return new Station(off, on, offStep, onStep);
  }

  private static double va(Load load, double delta) {
    return WorldPower.transformerVa(load.watts() + delta, load.base());
  }

  @FunctionalInterface
  interface Sink {
    void accept(int index, double a, double b, double block, double sub, boolean ready, int cause);
  }

  void combine(Day day, Sink sink) {
    var l = flows(day.a(), day.solarA(), planA, true);
    var r = flows(day.b(), day.solarB(), planB, false);
    // Equal net changes can share a station replay only with the same forecast plan.
    var cache = new Station[64];
    for (int i = 0; i < 64; i++) {
      int key = l[i / 8].key() * 8 + r[i % 8].key();
      if (groups[i] != groups[key]) {
        key = i;
      }
      if (i == key) {
        cache[i] = stationPeaks(day, l[i / 8], r[i % 8], i);
      }
      var peak = cache[key];
      int owned = base | bits(i / 8, true) | bits(i % 8, false);
      for (int flags = 0; flags < 4; flags++) {
        double kva = (flags & 1) == 0 ? peak.off() : peak.on();
        int rating = (flags & 2) == 0 ? WorldDistrict.SUBSTATION_KVA : RATING;
        int mask = owned | ((flags & 1) * CampaignPhysics.BAT_SUB) | ((flags >> 1) * STATION);
        sink.accept(
            PlanCode.pack(mask, mode),
            l[i / 8].peak(),
            r[i % 8].peak(),
            day.block(),
            kva / (1000 * rating),
            day.ready(),
            cause(day, l[i / 8], r[i % 8], kva / (1000 * rating), peak.step(flags)));
      }
    }
  }

  private static int cause(Day day, Flow a, Flow b, double station, int step) {
    double peak =
        StrictMath.max(StrictMath.max(a.peak(), b.peak()), StrictMath.max(station, day.block()));
    boolean within = peak <= 1;
    if (within) {
      return day.ready() ? 0 : 17;
    }
    if (peak == a.peak()) {
      return driver(a.step());
    }
    if (peak == b.peak()) {
      return 4 + driver(b.step());
    }
    if (peak == day.block()) {
      return blockCause(day);
    }
    return 12 + driver(step);
  }

  private static int blockCause(Day day) {
    int i = 0;
    for (var c : day.connections()) {
      if (c.connectionRatio() == day.block()) {
        return 8 + driver(c.connectionW() < 0 ? -1 : i);
      }
      i++;
    }
    throw new IllegalStateException("Missing block peak");
  }

  static int driver(int step) {
    return step < 0 ? 1 : step >= 40 && step < 72 ? 2 : step >= 16 && step < 40 ? 3 : 4;
  }
}
