// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import static com.kilovista.engine.world.district.WorldCampaignTable.BATTERY;
import static com.kilovista.engine.world.district.WorldCampaignTable.ITEMS;
import static com.kilovista.engine.world.district.WorldCampaignTable.PRICES;
import static com.kilovista.engine.world.district.WorldCampaignTable.SEED;

import com.kilovista.engine.RivalMatch;
import com.kilovista.engine.WorldCampaign.Bill;
import com.kilovista.engine.WorldCampaign.Day;
import com.kilovista.engine.WorldCampaign.Plan;
import com.kilovista.engine.WorldCampaign.Round;
import com.kilovista.engine.WorldCampaign.Rules;
import com.kilovista.engine.world.Campaign;
import com.kilovista.engine.world.Season;
import com.kilovista.engine.world.WorldTime;
import com.kilovista.engine.world.district.CampaignPhysics.Preview;
import com.kilovista.engine.world.district.CommunityBattery.Load;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.function.IntFunction;
import java.util.stream.IntStream;

/** Riverside decisions for a single season, independent of the player's cash history. */
public final class CampaignPlanner {
  private final CampaignPhysics physics = new CampaignPhysics(SEED);

  static final List<String> SITES = List.of("A", "B", "BLOCK", "SUBSTATION");

  public static Rules rules() {
    var prices = new LinkedHashMap<String, Integer>();
    for (int i = 0; i < ITEMS.size(); i++) {
      prices.put(ITEMS.get(i), PRICES.cost(1 << i));
    }
    var campaign = Campaign.RIVERSIDE;
    var rounds = new ArrayList<Round>();
    for (var season : Season.values()) {
      rounds.add(
          new Round(
              season.name(),
              season == Season.AUTUMN ? PRICES.first() : PRICES.later(),
              season.start().atZone(WorldTime.ZONE).toOffsetDateTime().toString(),
              campaign.carShare(season),
              campaign.pumpShare(season),
              campaign.panelShare(season)));
    }
    return new Rules(
        RivalMatch.VERSION,
        Collections.unmodifiableMap(prices),
        PRICES.reserve(),
        PRICES.fee(),
        campaign.reverseLimit(),
        List.of(.5, 1.0),
        WorldTime.ZONE.getId(),
        WorldTime.STEP_MINUTES,
        List.of("ordinary", "cold-or-cloudy", "sunny-long-trips"),
        List.copyOf(rounds),
        Finale.rules());
  }

  public Plan plan(Season season, List<String> items, boolean full, boolean spread) {
    return plan(season, equipment(items), full, spread);
  }

  private static int equipment(List<String> items) {
    return equipment(items, ITEMS);
  }

  static int equipment(List<String> items, List<String> catalog) {
    int mask = 0;
    for (var item : items) {
      int index = catalog.indexOf(item);
      if (index < 0 || (mask & (1 << index)) != 0) {
        throw new IllegalArgumentException("Unknown or duplicate equipment");
      }
      mask |= 1 << index;
    }
    return mask;
  }

  public static int fee(List<String> items, boolean spread) {
    return fee(equipment(items) & CampaignPhysics.BOTH, spread);
  }

  private static int fee(int coordination, boolean spread) {
    return spread && coordination != CampaignPhysics.BOTH ? PRICES.fee() : 0;
  }

  public IntFunction<Day> draws(Season season, List<String> items, boolean full, boolean spread) {
    int owned = equipment(items);
    var settings = new CampaignPhysics.Settings(season, owned & CampaignPhysics.BOTH, full, spread);
    var preview = physics.draws(settings, owned, BATTERY);
    double network = CampaignPhysics.networkCharge(owned);
    return index -> day(preview.apply(index), network);
  }

  Plan plan(Season season, int owned, boolean full, boolean spread) {
    int coordination = owned & CampaignPhysics.BOTH;
    var settings = new CampaignPhysics.Settings(season, coordination, full, spread);
    var previews = physics.preview(settings, owned, BATTERY);
    double network = CampaignPhysics.networkCharge(owned);
    var days = previews.stream().map(run -> day(run, network)).toList();
    int worst = 1;
    double energy = 0;
    double battery = 0;
    double lost = 0;
    boolean ready = true;
    for (int i = 1; i < days.size(); i++) {
      var draw = days.get(i);
      if (draw.worstRelativeLoading() > days.get(worst).worstRelativeLoading()) {
        worst = i;
      }
      ready &= previews.get(i).day().ready();
      energy += draw.bill().energy();
      battery += draw.bill().batteryEnergy();
      lost += draw.bill().lostSolar();
    }
    var peak = days.get(worst);
    var items =
        IntStream.range(0, ITEMS.size())
            .filter(i -> (owned & (1 << i)) != 0)
            .mapToObj(ITEMS::get)
            .toList();
    return new Plan(
        season.name(),
        items,
        full,
        spread,
        fee(coordination, spread),
        days,
        HardForecast.select(physics.hard(settings, owned, BATTERY)),
        days.getFirst().worstRelativeLoading(),
        peak.worstRelativeLoading(),
        peak.worstRelativeLoading() <= 1,
        ready,
        energy + battery + network + lost,
        GridReason.of(peak, previews.get(worst), owned, WorldDistrict.SUBSTATION_KVA));
  }

  private static Day day(Preview preview, double network) {
    return day(preview, network, WorldDistrict.SUBSTATION_KVA);
  }

  static Bill bill(Preview preview, double network) {
    double energy = preview.day().bill();
    var plan = preview.dispatch();
    double battery = plan.left().battery().cost() + plan.right().battery().cost();
    double lost = plan.left().lostSolar() + plan.right().lostSolar();
    return new Bill(energy, battery, network, lost, energy + battery + network + lost);
  }

  static Day day(Preview preview, double network, int rating) {
    var run = preview.day();
    var plan = preview.dispatch();
    var sites = new LinkedHashMap<String, List<Double>>();
    double peak = -1;
    String site = SITES.getFirst();
    int step = 0;
    for (var series : readings(preview, rating)) {
      String name = SITES.get(sites.size());
      for (int i = 0; i < series.length; i++) {
        if (Math.abs(series[i]) > peak) {
          peak = Math.abs(series[i]);
          site = name;
          step = i;
        }
      }
      sites.put(name, Arrays.stream(series).boxed().toList());
    }
    return new Day(
        Collections.unmodifiableMap(sites),
        run.carsReady(),
        run.carsTotal(),
        site,
        step,
        peak,
        bill(preview, network),
        plan.left().curtailedKwh() + plan.right().curtailedKwh(),
        preview.charge());
  }

  static List<double[]> readings(Preview preview) {
    return readings(preview, WorldDistrict.SUBSTATION_KVA);
  }

  static List<double[]> readings(Preview preview, int stationKva) {
    var run = preview.day();
    var plan = preview.dispatch();
    int count = run.a().length;
    var a = new double[count];
    var b = new double[count];
    var block = new double[count];
    var sub = new double[count];
    for (int i = 0; i < count; i++) {
      double left = plan.left().delta()[i];
      double right = plan.right().delta()[i];
      a[i] = signed(run.a()[i], left, preview.ratingA(), CampaignPhysics.REVERSE_LIMIT);
      b[i] = signed(run.b()[i], right, preview.ratingB(), CampaignPhysics.REVERSE_LIMIT);
      var connection = run.connections().get(i);
      block[i] = Math.copySign(connection.connectionRatio(), connection.connectionW());
      double delta = left + right + plan.sub().watts()[i];
      sub[i] = signed(run.sub()[i], delta, stationKva, 1);
    }
    return List.of(a, b, block, sub);
  }

  private static double signed(Load load, double delta, int rating, double reverse) {
    return Math.copySign(load.relative(delta, rating, reverse), load.watts() + delta);
  }
}
