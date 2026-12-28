// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class BalanceReportTest {
  // Synthetic plans cost their mask in credits. Each holds its first N days.
  private static final List<Integer> SAFE = List.of(500, 980, 990, 955, 499, 995, 975, 999);

  private static final List<String> ITEMS =
      List.of("Coordination A", "Coordination B", "Battery A");

  private static final int BUDGET = 6;

  @Test
  void flagsOnlyItemsBelowTenPercent(@TempDir Path dir) throws Exception {
    try (var db = DriverManager.getConnection("jdbc:duckdb:");
        var sql = db.createStatement()) {
      BalanceReport.configure(sql, dir);
      // Each base mask leaves the three item bits clear. Only the first pair gains five days.
      sql.execute(
          """
          create table items as from (values (1,'A'), (2,'B'), (4,'C')) t(bit,item);
          create table scores as
          select 8*i + bit as mask, false as all_night, false as spread,
                 true as affordable, 0 as stars, 500 + if(i=0 and bit>0,5,0) as safe
          from (values (0,11), (1,11), (2,10), (4,9)) t(bit,n)
          cross join range(11) r(i) where i<n
          """);
      var actual = new ArrayList<String>();
      var query = Files.readString(Path.of("src/tuning/resources/02-items.sql"));
      try (var rows = sql.executeQuery(query)) {
        while (rows.next()) {
          actual.add(
              rows.getString("item")
                  + "|"
                  + rows.getInt("pairs")
                  + "|"
                  + rows.getDouble("gain_5_pct")
                  + "|"
                  + rows.getString("flags"));
        }
      }
      assertEquals(
          List.of("A|11|9.09|dud", "B|10|10.0|", "C|9|11.11|"),
          actual,
          "One qualifying gain in eleven, ten and nine pairs");
    }
  }

  @Test
  void questions(@TempDir Path dir) throws Exception {
    try (var db = DriverManager.getConnection("jdbc:duckdb:");
        var sql = db.createStatement()) {
      BalanceReport.configure(sql, dir);
      sql.execute(
          """
          create table plans(plan int, mask int, all_night boolean, spread boolean,
                             cost int, affordable boolean);
          create table days as select d as day, 'WINTER' as season, -5 as evening_c,
            .25 as sunshine from range(1,1001) t(d);
          create table results(plan int, day int, cause int);
          create table starts as from (values ('W1',0,6,1,5,1,2,3,4), ('R1',0,6,0,5,1,2,3,4))
            t(name, owned, budget, player, best, station_first, cheapest, dearest, local_first)
          """);
      for (int i = 0; i < SAFE.size(); i++) {
        sql.execute(
            "insert into plans values ("
                + i
                + ","
                + i
                + ",false,false,"
                + i
                + ","
                + (i <= BUDGET)
                + ")");
        sql.execute(
            "insert into results select " + i + ",day,if(day<=" + SAFE.get(i) + ",0,2) from days");
      }
      var page = BalanceReport.report(sql, Path.of("src/tuning/resources"));
      Assertions.assertAll(
          () -> checkDays(page),
          () -> checkItems(page),
          () -> checkCampaigns(page),
          () -> checkStrategies(page),
          () -> assertThrows(SQLException.class, () -> sql.execute("set threads=3"), "Locked"));
    }
  }

  private static List<String> rows(String page, String name) {
    return page.substring(page.indexOf("## " + name))
        .lines()
        .skip(6)
        .takeWhile(s -> s.startsWith("|"))
        .toList();
  }

  private static void checkDays(String page) {
    var histogram = new int[4];
    int hard = 0;
    int failures = 0;
    int strong = 0;
    for (int plan = 0; plan < SAFE.size(); plan++) {
      int safe = SAFE.get(plan);
      if (plan <= BUDGET) {
        histogram[Finale.stars(safe)]++;
      }
      failures += 1000 - safe;
      strong += safe > 850 ? 1000 - safe : 0;
    }
    for (int day = 1; day <= 1000; day++) {
      int failed = 0;
      for (int safe : SAFE.subList(0, BUDGET + 1)) {
        failed += day > safe ? 1 : 0;
      }
      hard += failed > .9 * (BUDGET + 1) ? 1 : 0;
    }
    assertEquals(
        IntStream.range(0, 4).mapToObj(i -> "|" + i + "|" + histogram[i] + "|").toList(),
        rows(page, "01"),
        "Question 01");
    assertEquals(
        List.of("|WINTER|freezing|dim|" + hard + "|1000|"), rows(page, "04"), "Question 04");
    assertEquals(
        List.of("|WINTER|A night peak|" + failures + "|" + strong + "|"),
        rows(page, "05"),
        "Question 05");
  }

  private static double percentile(int[] gains, double q) {
    double index = (gains.length - 1) * q;
    int low = (int) index;
    return Math.round(10 * (gains[low] + (index - low) * (gains[low + 1] - gains[low]))) / 10.0;
  }

  private static boolean wins(int mask) {
    return Finale.stars(SAFE.get(mask)) == 3;
  }

  private static void checkItems(String page) {
    var expected = new ArrayList<String>();
    for (String item : ITEMS) {
      int bit = 1 << ITEMS.indexOf(item);
      var absent = IntStream.range(0, SAFE.size()).filter(i -> (i & bit) == 0).boxed().toList();
      var gains =
          absent.stream()
              .filter(i -> SAFE.get(i) >= 500 && i + bit <= BUDGET)
              .mapToInt(i -> SAFE.get(i + bit) - SAFE.get(i))
              .sorted()
              .toArray();
      double useful =
          Math.round(10000.0 * Arrays.stream(gains).filter(g -> g >= 5).count() / gains.length)
              / 100.0;
      long winners = IntStream.range(0, SAFE.size()).filter(BalanceReportTest::wins).count();
      double share = 100.0 * absent.stream().filter(i -> wins(i + bit)).count() / winners;
      double median = percentile(gains, .5);
      expected.add(
          "|"
              + item
              + "|"
              + gains.length
              + "|"
              + median
              + "|"
              + percentile(gains, .9)
              + "|"
              + useful
              + "|50.0|"
              + share
              + "|"
              + (useful < 10 ? "dud" : "")
              + "|");
    }
    assertEquals(
        expected.stream().sorted().toList(),
        rows(page, "02").stream().filter(s -> !s.contains("—")).toList(),
        "Question 02");
  }

  private static void checkCampaigns(String page) {
    var wins = IntStream.rangeClosed(0, BUDGET).filter(BalanceReportTest::wins).boxed().toList();
    var roads =
        wins.stream().filter(a -> wins.stream().noneMatch(b -> b < a && (a & b) == b)).toList();
    long pairs =
        roads.stream()
            .mapToLong(a -> roads.stream().filter(b -> a < b && (a & b) == 0).count())
            .sum();
    assertEquals(
        roads.stream()
            .map(
                a ->
                    "|"
                        + roads.size()
                        + "|"
                        + ITEMS.get(Integer.numberOfTrailingZeros(a))
                        + "|"
                        + roads.stream().filter(b -> (a & b) == 0).count()
                        + "|"
                        + pairs
                        + "|")
            .toList(),
        rows(page, "03"),
        "Question 03");
    int n = roads.size();
    assertEquals(
        List.of("|" + n + "|" + n + "|" + n + "|0|false|"), rows(page, "07"), "Question 07");
    int cheap = wins.getFirst();
    int waste = IntStream.rangeClosed(cheap + 1, BUDGET).anyMatch(i -> !wins(i)) ? 2 : 0;
    int need = Integer.bitCount(cheap) >= 2 ? 2 : 0;
    assertEquals(
        List.of("|2|2|1|1|" + need + "|" + waste + "|2|true|false|false|"),
        rows(page, "06"),
        "Question 06");
  }

  private static void checkStrategies(String page) {
    var strategies = new StringBuilder("|");
    for (int i = 1; i <= 4; i++) {
      strategies.append(wins(i) ? 1 : 0).append('|');
    }
    assertEquals(List.of(strategies + "true|"), rows(page, "08"), "Question 08");
    var random = new ArrayList<String>();
    for (int i = 0; i < 4; i++) {
      int ordinary = Finale.stars(SAFE.getFirst()) == i ? 1 : 0;
      int all = ordinary + (Finale.stars(SAFE.get(1)) == i ? 1 : 0);
      random.add("|" + i + "|" + all + "|" + ordinary + "|false|");
    }
    assertEquals(random, rows(page, "09"), "Question 09");
    int gain = SAFE.get(5) - SAFE.getFirst();
    int improved = gain > 0 ? 1 : 0;
    int stars = Finale.stars(SAFE.get(5)) > Finale.stars(SAFE.getFirst()) ? 1 : 0;
    // Every saved day has the same cause.
    assertEquals(
        List.of("|" + improved + "|" + stars + "|" + improved + "|false|"),
        rows(page, "10"),
        "Question 10");
  }
}
