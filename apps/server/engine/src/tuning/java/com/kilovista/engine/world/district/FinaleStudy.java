// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import static com.kilovista.engine.world.district.WorldCampaignTable.BATTERY;
import static com.kilovista.engine.world.district.WorldCampaignTable.PRICES;
import static com.kilovista.engine.world.district.WorldCampaignTable.SEED;

import com.kilovista.engine.world.Season;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.SplittableRandom;

final class FinaleStudy {
  record Start(String name, int mask, int cash, int worst, int stars, CampaignSearch.Year year) {}

  static List<Start> starts() {
    var physics = new CampaignPhysics(SEED);
    var search = new CampaignSearch(physics, PRICES, BATTERY);
    var starts = new ArrayList<Start>();
    for (var year : search.winningSets()) {
      starts.add(start(physics, "W" + (starts.size() + 1), year));
    }
    starts.add(start(physics, "Eleven", search.bestEleven()));
    starts.add(start(physics, "Passive", search.rule(0)));
    var random = new SplittableRandom(20261223);
    for (int i = 1; i <= 200; i++) {
      starts.add(randomYear(physics, random, i));
    }
    return starts;
  }

  private static Start start(CampaignPhysics physics, String name, CampaignSearch.Year year) {
    int site =
        year.path().stream()
            .flatMap(
                c -> {
                  var settings =
                      new CampaignPhysics.Settings(
                          List.of(Season.values()).get(c.index()),
                          c.owned() & 3,
                          c.full(),
                          c.spread());
                  return physics.preview(settings, c.owned(), BATTERY).stream().skip(1);
                })
            .map(p -> TrialStats.read(p, WorldDistrict.SUBSTATION_KVA))
            .max(Comparator.comparingDouble(TrialStats::peak))
            .orElseThrow()
            .siteIndex();
    return new Start(name, year.owned(), PRICES.annual() - year.spent(), site, year.stars(), year);
  }

  private static Start randomYear(CampaignPhysics physics, SplittableRandom rng, int id) {
    int mask = 0;
    int cash = 0;
    int stars = 0;
    var path = new ArrayList<CampaignSearch.Choice>();
    for (var season : Season.values()) {
      int y = path.size();
      var legal = new ArrayList<Integer>();
      for (int i = 0; i < 2048; i++) {
        int owned = i / 4;
        int fee = (i & 2) == 0 ? 0 : PRICES.fee();
        if ((owned & mask) == mask
            && (i & 14) != 14
            && PRICES.cost(owned ^ mask) + fee <= cash + PRICES.income(y)) {
          legal.add(i);
        }
      }
      int i = legal.get(rng.nextInt(legal.size()));
      boolean full = (i & 1) != 0;
      boolean spread = (i & 2) != 0;
      var choice =
          new CampaignSearch.Choice(
              y, i / 4, full, spread, physics.evaluate(season, i / 4, full, spread, BATTERY));
      path.add(choice);
      cash = choice.balance(PRICES, mask, cash);
      mask = i / 4;
      stars += choice.stars(cash >= PRICES.reserve());
    }
    return start(
        physics, "R" + id, new CampaignSearch.Year(path, stars, PRICES.annual() - cash, 0));
  }

  private static final Finale.Rules RULES = Finale.rules();

  static int cost(int mask) {
    var prices = RULES.prices();
    return PRICES.cost(mask)
        + ((mask & 512) == 0 ? 0 : prices.TS())
        + ((mask & 1024) == 0 ? 0 : prices.WA())
        + ((mask & 2048) == 0 ? 0 : prices.WB());
  }

  static int price(int i) {
    return cost(i / 4) + ((i & 2) == 0 ? 0 : RULES.spreadFee());
  }

  static int budget(Start start) {
    return start.cash() + RULES.grant() + cost(start.mask());
  }

  List<Integer> legal(Start start) {
    var plans = new ArrayList<Integer>();
    for (int m = start.mask(); m < 4096; m = (m + 1) | start.mask()) {
      for (int i = 4 * m; i < 4 * m + ((m & 3) == 3 ? 2 : 4); i++) {
        if (price(i) <= budget(start)) {
          plans.add(i);
        }
      }
    }
    return plans;
  }

  record Row(Start start, List<Integer> plans, int player, int best) {}

  List<Row> play(List<Start> starts, int... safe) {
    var rng = new SplittableRandom(20261224);
    var rows = new ArrayList<Row>();
    for (var start : starts) {
      var plans = legal(start);
      int player = plans.get(rng.nextInt(plans.size()));
      int best = player;
      for (int i : plans) {
        if (safe[i] > safe[best] || (safe[i] == safe[best] && price(i) < price(best))) {
          best = i;
        }
      }
      rows.add(new Row(start, plans, player, best));
    }
    return rows;
  }

  static int greedy(Start start, int policy) {
    int mask = start.mask();
    var order = new ArrayList<Integer>();
    for (int bit = 1; bit < 4096; bit *= 2) {
      order.add(bit);
    }
    order.sort(Comparator.comparingInt(i -> policy == 2 ? -cost(i) : cost(i)));
    if (policy == 0) {
      order.addFirst(512);
    }
    boolean local = policy == 3;
    if (local) {
      order.addAll(0, relief(start.worst()));
    }
    for (int bit : order) {
      int next = mask | bit;
      if (cost(next) <= budget(start)) {
        mask = next;
      }
    }
    return mask;
  }

  private static List<Integer> relief(int site) {
    return switch (site) {
      case 0 -> List.of(32, 1024, 1, 4, 128);
      case 1 -> List.of(64, 2048, 2, 8, 256);
      case 3 -> List.of(512, 1024, 2048, 16, 1, 2, 4, 8);
      default -> List.of();
    };
  }
}
