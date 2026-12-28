// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import com.kilovista.engine.world.Season;
import com.kilovista.engine.world.district.CampaignSearch.Choice;
import com.kilovista.engine.world.district.CampaignSearch.Prices;
import com.kilovista.engine.world.district.CampaignSearch.Year;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** Exhaustive campaign report. */
public final class WorldCampaignTable {
  static final int SEED = 2026;

  static final Prices PRICES = new Prices(88, 47, 2, 2, 30, 30, 50, 50);

  static final CommunityBattery BATTERY = new CommunityBattery(115, 500);

  static final List<String> ITEMS = List.of("CA", "CB", "BA", "BB", "BS", "TA", "TB", "IA", "IB");

  private static final List<Integer> RULE_MASKS =
      List.of(0, 1, 2, 4, 8, 16, 32, 64, 128, 256, 3, 96, 384);

  private WorldCampaignTable() {}

  @SuppressWarnings("PMD.SystemPrintln")
  public static void main(String[] args) throws IOException {
    var out = new StringBuilder("# Riverside campaign\n\n");
    setup(out);
    for (int seed = 2026; seed <= 2028; seed++) {
      long start = System.nanoTime();
      var search = new CampaignSearch(new CampaignPhysics(seed), PRICES, BATTERY);
      if (seed == SEED) {
        distribution(out, search);
        examples(out, search);
        rules(out, search);
      }
      out.append("\n## Plan statistics for ").append(seed).append("\n\n");
      for (var check : checks(search)) {
        out.append("- ").append(check.detail()).append('\n');
      }
      if (seed == SEED) {
        var check = robustness(search);
        out.append("- ").append(check.detail()).append('\n');
      }
      System.out.println(
          String.format(
              Locale.ROOT, "Seed %d finished in %.2f s", seed, (System.nanoTime() - start) / 1e9));
    }
    var file = Path.of(args[0]);
    Files.createDirectories(file.toAbsolutePath().getParent());
    Files.writeString(file, out);
    System.out.println("Wrote " + file);
  }

  private static void setup(StringBuilder out) {
    out.append("Seasonal income ")
        .append(PRICES.first())
        .append(" in autumn, then ")
        .append(PRICES.later())
        .append(" credits, reserve ")
        .append(PRICES.reserve())
        .append(", spread fee ")
        .append(PRICES.fee())
        .append(".\n\n");
    out.append("Network surcharge ")
        .append(CampaignPhysics.NETWORK_FEE_PER_HOUSE)
        .append(" price units per house served by an upgraded transformer each season. ")
        .append("Bill (price units) = energy + battery energy + network + lost solar.\n\n");
    out.append("Curtailment depth ")
        .append(CampaignPhysics.DEPTH * 100)
        .append("%. Exports earn no payment. Curtailed energy is in kWh.\n\n");
    out.append("C = coordination, B = battery, T = upgrade, I = inverter. S = substation.\n\n");
    out.append("|Item|Credits|\n|---|---:|\n");
    for (int i = 0; i < ITEMS.size(); i++) {
      out.append("|").append(ITEMS.get(i)).append("|").append(PRICES.cost(1 << i)).append("|\n");
    }
    out.append("\n\n")
        .append(BATTERY.kw())
        .append(" kW / ")
        .append(BATTERY.kwh())
        .append(" kWh, 90% round trip.\n");
  }

  private static void distribution(StringBuilder out, CampaignSearch search) {
    out.append("\n## Stars for 2026\n\n|Stars|Plans|\n|---:|---:|\n");
    for (int i = 12; i >= 0; i--) {
      out.append(String.format(Locale.ROOT, "|%d|%d|\n", i, search.count(i)));
    }
    out.append(
        String.format(
            Locale.ROOT, "\n%d plans, %.5f%% with 12 stars.\n", search.total(), share(search)));
  }

  private static double share(CampaignSearch search) {
    return 100.0 * search.count(12) / search.total();
  }

  private static String names(int mask) {
    var result = new ArrayList<String>();
    for (int i = 0; i < ITEMS.size(); i++) {
      if ((mask & (1 << i)) != 0) {
        result.add(ITEMS.get(i));
      }
    }
    return result.isEmpty() ? "—" : String.join("+", result);
  }

  private static String timer(Choice choice) {
    if ((choice.owned() & CampaignPhysics.BOTH) == CampaignPhysics.BOTH) {
      return "auto";
    }
    return choice.spread() ? "22–02" : "22";
  }

  private static void examples(StringBuilder out, CampaignSearch search) {
    out.append("\n## Cheapest winner per minimal set and five failures\n\n");
    out.append("No winning set is a strict subset of a minimal set. ");
    out.append("Ranked by stars, then credits spent, then bill. ");
    out.append("G grid, C cars, R reserve. ");
    out.append("Energy costs cover three draws. Network charges apply once.\n\n");
    out.append("End minus start in kWh per draw, in A/B/substation order.\n\n");
    out.append("|Plan|Season|Buy|Night %|Timer|Forecast|Draw max|Goals met|Stars|Left|Energy|");
    out.append("Battery energy|Network|Lost solar|Cut kWh|Bill|ΔSOC 1|ΔSOC 2|ΔSOC 3|\n");
    out.append("|---|---|---|---:|---|---:|---:|---|" + "---:|".repeat(8) + "---|---|---|\n");
    for (var year : search.minimal()) {
      example(out, names(year.owned()), year);
    }
    example(out, "None", search.rule(0));
    example(out, "CA+CB", search.rule(3));
    example(out, "TA+TB", search.rule(96));
    example(
        out,
        "Spread",
        search.example(
            java.util.stream.IntStream.range(0, 4)
                .mapToObj(index -> search.choice(index, 0, true, true))
                .toList()));
    example(out, "BS", search.rule(16));
  }

  private static void example(StringBuilder out, String name, Year year) {
    int previous = 0;
    int cash = 0;
    int i = 0;
    for (var choice : year.path()) {
      cash = choice.balance(PRICES, previous, cash);
      var result = choice.result();
      String goals =
          (result.worst() <= 1 ? "G" : "-")
              + (result.ready() ? "C" : "-")
              + (cash >= PRICES.reserve() ? "R" : "-");
      out.append(
          String.format(
              Locale.ROOT,
              "|%s|%s|%s|%d|%s|%.4f|%.4f|%s|%d|%d|%.2f|%.2f|%.2f|%.2f|%.2f|%.2f|%s|%n",
              name,
              List.of(Season.values()).get(i),
              names(previous ^ choice.owned()),
              choice.full() ? 100 : 50,
              timer(choice),
              result.forecast(),
              result.worst(),
              goals,
              choice.stars(cash >= PRICES.reserve()),
              cash,
              result.energy(),
              result.batteryEnergy(),
              result.network(),
              result.lostSolar(),
              result.curtailedKwh(),
              result.bill(),
              balances(result)));
      i++;
      previous = choice.owned();
    }
  }

  private static String balances(CampaignPhysics.Outcome result) {
    var values = new ArrayList<String>();
    for (var b : result.balances()) {
      values.add(String.format(Locale.ROOT, "%.1f/%.1f/%.1f", b.a(), b.b(), b.sub()));
    }
    return String.join("|", values);
  }

  private static void rules(StringBuilder out, CampaignSearch search) {
    out.append("\n### Annual totals for minimal winners\n\n");
    out.append("|Set|Autumn|Winter|Spring|Summer|Credits|Energy|");
    out.append("Battery energy|Network|Lost solar|Cut kWh|Bill|\n");
    out.append("|---|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|\n");
    for (var year : search.minimal()) {
      out.append('|').append(names(year.owned()));
      int previous = 0;
      for (var choice : year.path()) {
        out.append('|').append(names(choice.owned() ^ previous));
        previous = choice.owned();
      }
      out.append(
          String.format(
              Locale.ROOT,
              "|%d|%.2f|%.2f|%.2f|%.2f|%.2f|%.2f|%n",
              year.spent(),
              year.energy(),
              year.batteryEnergy(),
              year.network(),
              year.lostSolar(),
              year.curtailedKwh(),
              year.bill()));
    }
    out.append("\n## Best result per rule\n\n");
    out.append(
        "Purchase dates and settings optimized. Both coordinators start in autumn for CA+CB.\n\n");
    billHeader(out);
    for (int mask : RULE_MASKS) {
      row(out, mask == 0 ? "Buy nothing" : names(mask), search.rule(mask));
    }
    if (search.count(12) > 0) {
      var cheapest = search.topFive().getFirst();
      row(out, "Cheapest 12 (" + names(cheapest.owned()) + ")", cheapest);
      var lowest = search.lowestBillPlan().orElseThrow();
      row(out, "Lowest bill with 12 (" + names(lowest.owned()) + ")", lowest);
    }
  }

  private static void billHeader(StringBuilder out) {
    out.append("|Rule|Stars|Grid losses|Credits spent|Energy|");
    out.append("Battery energy|Network|Lost solar|Cut kWh|Bill|\n");
    out.append("|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|\n");
  }

  private static void row(StringBuilder out, String label, Year year) {
    out.append(
        String.format(
            Locale.ROOT,
            "|%s|%d|%d|%d|%.2f|%.2f|%.2f|%.2f|%.2f|%.2f|%n",
            label,
            year.stars(),
            year.gridLosses(),
            year.spent(),
            year.energy(),
            year.batteryEnergy(),
            year.network(),
            year.lostSolar(),
            year.curtailedKwh(),
            year.bill()));
  }

  record Check(boolean held, String detail) {}

  static List<Check> checks(CampaignSearch search) {
    long losses = search.rule(CampaignPhysics.BOTH).gridLosses();
    return List.of(
        new Check(
            search.paced(),
            "years with purchases in fewer than three seasons "
                + search.shortYears()
                + ", summer buyers "
                + search.summerBuyers()
                + ", minimal summer examples "
                + search.summerExamples()),
        new Check(
            search.diverse() && losses > 0,
            "minimal equipment sets "
                + search.minimal().size()
                + ", shared "
                + names(search.sharedItems())
                + ", upgrade-free "
                + search.without(CampaignPhysics.UPGRADES)
                + ", inverter-free "
                + search.without(CampaignPhysics.INVERTERS)
                + ", IA+IB stars "
                + search.rule(CampaignPhysics.INVERTERS).stars()
                + ", coordinated "
                + search.coordinatedSets()
                + ", coordination grid losses "
                + losses
                + ", single maximum "
                + search.single()),
        bills(search),
        margins(search, search.minimal()),
        money(search),
        new Check(search.forecastMisses() > 0, "forecast misses " + search.forecastMisses()));
  }

  private static Check money(CampaignSearch search) {
    int cost = search.topFive().getFirst().spent();
    long wins = search.count(12);
    return new Check(
        wins * 5000 >= search.total()
            && wins * 20 <= search.total()
            && cost * 10 >= 7 * search.annualIncome(),
        String.format(
            Locale.ROOT,
            "budget spent %d/%d, %d/%d perfect (%.5f%%)",
            cost,
            search.annualIncome(),
            wins,
            search.total(),
            share(search)));
  }

  private static Check margins(CampaignSearch search, List<Year> minimal) {
    double worst =
        minimal.stream()
            .flatMap(y -> y.path().stream())
            .mapToDouble(c -> c.result().worst())
            .max()
            .orElse(Double.POSITIVE_INFINITY);
    double nothing =
        search.rule(0).path().stream()
            .skip(1)
            .mapToDouble(c -> c.result().worst())
            .min()
            .orElseThrow();
    var spread = search.choice(0, 0, true, true).result();
    return new Check(
        worst <= .96 && nothing >= 1.10 && spread.forecast() <= .95 && spread.worst() >= 1.05,
        String.format(
            Locale.ROOT,
            "peak loading, winners max %.5f, nothing min %.5f, autumn spread %.5f/%.5f",
            worst,
            nothing,
            spread.forecast(),
            spread.worst()));
  }

  private static Check bills(CampaignSearch search) {
    var winner = search.topFive().getFirst();
    var lowest = search.lowestBillPlan().orElse(winner);
    double saving = 1 - lowest.bill() / winner.bill();
    double premium = search.maximumBill() / lowest.bill() - 1;
    return new Check(
        saving >= .05 && lowest.spent() > winner.spent(),
        String.format(
            Locale.ROOT,
            "bill %.3f%% saved, %.2f vs %.2f price units, %d vs %d credits, max %.2f (+%.3f%%)",
            100 * saving,
            winner.bill(),
            lowest.bill(),
            winner.spent(),
            lowest.spent(),
            search.maximumBill(),
            100 * premium));
  }

  static Check robustness(CampaignSearch search) {
    long held = 0;
    // Changing prices cannot change the coordinated cars' physical grid losses.
    boolean loses = search.rule(CampaignPhysics.BOTH).gridLosses() > 0;
    for (var variant : search.variations()) {
      boolean first = variant.paced();
      boolean second = variant.diverse() && loses;
      if (first && second) {
        held++;
      }
    }
    return new Check(
        held >= 7,
        "price changes preserving purchase pacing and equipment diversity " + held + "/10");
  }
}
