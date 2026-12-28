// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import com.kilovista.engine.RivalMatch;
import com.kilovista.engine.world.Campaign;
import com.kilovista.engine.world.Season;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.List;
import java.util.Objects;
import java.util.concurrent.ForkJoinPool;
import java.util.stream.IntStream;
import org.duckdb.DuckDBConnection;

public final class BalanceReport {
  private static final List<String> TABLES = List.of("plans", "days", "results", "starts");

  private static final int DAYS = Finale.rules().days();

  private static final int BUDGET = WorldCampaignTable.PRICES.annual() + Finale.rules().grant();

  private BalanceReport() {}

  public static void main(String[] args) throws SQLException, IOException {
    var dir = Files.createDirectories(Path.of(args[0])).toRealPath();
    long seed = Long.parseLong(args[2]);
    var key = RivalMatch.VERSION + "/" + seed;
    var stamp = dir.resolve("version");
    try (var db = DriverManager.getConnection("jdbc:duckdb:");
        var sql = db.createStatement()) {
      configure(sql, dir);
      if (Boolean.parseBoolean(args[3])
          || !Files.exists(stamp)
          || !key.equals(Files.readString(stamp))
          || TABLES.stream().anyMatch(t -> !Files.isRegularFile(dir.resolve(t + ".parquet")))) {
        Files.deleteIfExists(stamp);
        generate(db.unwrap(DuckDBConnection.class), sql, seed);
        for (var table : TABLES) {
          sql.execute(
              "copy "
                  + table
                  + " to "
                  + file(dir, table)
                  + " (format parquet, compression zstd, row_group_size 32768)");
          sql.execute("drop table " + table);
        }
        Files.writeString(stamp, key);
      }
      for (var table : TABLES) {
        sql.execute("create view " + table + " as from read_parquet(" + file(dir, table) + ")");
      }
      var page =
          "# Finale balance, seed "
              + seed
              + "\n\n"
              + "Each plan faces "
              + DAYS
              + " days. Star thresholds are "
              + Finale.rules().starLimits()
              + " safe days. Affordable plans cost at most "
              + BUDGET
              + " credits. "
              + "Items and causes include every legal plan.\n\n"
              + report(sql, Path.of(args[1]));
      Files.writeString(dir.resolve("report.md"), page);
    }
  }

  private static String file(Path dir, String table) {
    return "'" + dir.resolve(table + ".parquet").toString().replace("'", "''") + "'";
  }

  static void configure(Statement sql, Path dir) throws SQLException {
    sql.execute(
        "set threads=2; set autoinstall_known_extensions=false;"
            + "set autoload_known_extensions=false; set allowed_directories=['"
            + dir.toString().replace("'", "''")
            + "/']; set enable_external_access=false;"
            + "set lock_configuration=true");
  }

  private static void generate(DuckDBConnection db, Statement sql, long seed) throws SQLException {
    sql.execute(
        """
        create table plans(plan int, mask int, all_night boolean, spread boolean,
          cost int, affordable boolean);
        create table results(plan smallint, day smallint, cause tinyint);
        create table days(day int, season varchar, evening_c double, sunshine double);
        create table starts(name varchar, owned int, budget int, player int, best int,
          station_first int, cheapest int, dearest int, local_first int)
        """);
    try (var days = db.createAppender("days")) {
      for (int i = 0; i < DAYS; i++) {
        var season = List.of(Season.values()).get(i % 4);
        var d = season.trial(seed, i / 4 + 1, Campaign.RIVERSIDE);
        days.beginRow()
            .append(i + 1)
            .append(season.name())
            .append(season.outdoorC(24, d))
            .append(d.sun())
            .endRow();
      }
    }
    var safe = new int[16384];
    var plans =
        IntStream.range(0, safe.length).filter(i -> (i & 14) != 14).mapToObj(Finale::plan).toList();
    try (var pool = new ForkJoinPool(2);
        var kit = db.createAppender("plans");
        var results = db.createAppender("results")) {
      var scores = Finale.evaluate(plans, seed, DAYS, pool);
      // Append in plan/day order so Parquet statistics can prune whole groups.
      for (var p : plans) {
        int cost = FinaleStudy.price(p.index());
        kit.beginRow()
            .append(p.index())
            .append(p.equipment())
            .append(p.allNight())
            .append(p.spread())
            .append(cost)
            .append(cost <= BUDGET);
        kit.endRow();
        var score = Rival.get(scores, p);
        safe[p.index()] = score.count(DAYS);
        var codes = score.slice(p, 1, DAYS).codes();
        for (short day = 1; day <= DAYS; day++) {
          byte cause = (byte) ".ABCDEFGHIJKLMNOPQ".indexOf(codes.charAt(day - 1));
          results.beginRow().append((short) p.index()).append(day).append(cause).endRow();
        }
      }
    }
    try (var starts = db.createAppender("starts")) {
      for (var row : new FinaleStudy().play(FinaleStudy.starts(), safe)) {
        var s = row.start();
        starts
            .beginRow()
            .append(s.name())
            .append(s.mask())
            .append(FinaleStudy.budget(s))
            .append(row.player())
            .append(row.best());
        for (int policy = 0; policy < 4; policy++) {
          starts.append(FinaleStudy.greedy(s, policy));
        }
        starts.endRow();
      }
    }
  }

  static String report(Statement sql, Path questions) throws IOException, SQLException {
    var page = new StringBuilder();
    try (var files = Files.list(questions)) {
      for (var path : files.filter(p -> p.toString().endsWith(".sql")).sorted().toList()) {
        var query = Files.readString(path);
        if (path.endsWith("00.sql")) {
          sql.execute(query);
          continue;
        }
        page.append("## ")
            .append(path.getFileName().toString().replace(".sql", "").replace('-', ' '))
            .append("\n\n");
        page.append(query.lines().findFirst().orElseThrow().substring(3)).append("\n\n");
        try (var rows = sql.executeQuery(query)) {
          var meta = rows.getMetaData();
          int n = meta.getColumnCount();
          for (int i = 1; i <= n; i++) {
            page.append('|').append(meta.getColumnLabel(i));
          }
          page.append("|\n").append("|---".repeat(n)).append("|\n");
          while (rows.next()) {
            for (int i = 1; i <= n; i++) {
              page.append('|').append(Objects.toString(rows.getString(i), "—"));
            }
            page.append("|\n");
          }
        }
        page.append("\n");
      }
    }
    return page.toString();
  }
}
