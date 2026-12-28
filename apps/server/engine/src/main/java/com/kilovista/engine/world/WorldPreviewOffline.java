// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import java.io.IOException;
import java.io.PrintStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.StringJoiner;
import java.util.function.ToDoubleFunction;

/** Writes the shared Estate A profiles used by the web app. */
public final class WorldPreviewOffline {
  private static final String BUNDLE_NAME = "world-preview.json";

  private static final String ARRAY_END = "\n]";

  private static final DateTimeFormatter LOCAL_TIME =
      DateTimeFormatter.ofPattern("HH:mm", Locale.ROOT).withZone(WorldTime.ZONE);

  private WorldPreviewOffline() {}

  public static void main(String[] args) throws IOException {
    if (args.length != 1 || !Path.of(args[0]).isAbsolute()) {
      throw new IllegalArgumentException("Expected an absolute directory for the world bundle");
    }
    var directory = Files.createDirectories(Path.of(args[0]));
    var estate = WorldEstate.generate(WorldEstate.DEFAULT_SEED, WorldEstate.DEFAULT_HOUSE_COUNT);
    var runs = runs(estate);
    writeBundle(directory, bundle(estate, runs));
    printPeaks(runs, System.out);
  }

  private static void writeBundle(Path directory, String bundle) throws IOException {
    var pending = Files.createTempFile(directory, "world-preview-", ".tmp");
    try {
      Files.writeString(pending, bundle);
      Files.move(
          pending,
          directory.resolve(BUNDLE_NAME),
          StandardCopyOption.ATOMIC_MOVE,
          StandardCopyOption.REPLACE_EXISTING);
    } finally {
      Files.deleteIfExists(pending);
    }
  }

  static List<WorldRun> runs(WorldEstate estate) {
    return WorldRun.NIGHT_SHARES.stream().map(share -> WorldRun.simulate(estate, share)).toList();
  }

  static String bundle(WorldEstate estate, List<WorldRun> runs) {
    var out = header(estate);
    appendProfiles(out, runs.getFirst().steps());
    return out.append("}\n").toString();
  }

  private static StringBuilder header(WorldEstate estate) {
    var out =
        new StringBuilder("{\"start\":\"")
            .append(WorldTime.START)
            .append("\",\"timeZone\":\"")
            .append(WorldTime.ZONE)
            .append("\",\"stepMinutes\":")
            .append(WorldTime.STEP_MINUTES)
            .append(",\"houses\":[\n");
    var houses = new StringJoiner(",\n");
    for (var house : estate.houses()) {
      houses.add(houseJson(house));
    }
    return out.append(houses).append(ARRAY_END);
  }

  private static void appendProfiles(StringBuilder out, List<WorldRun.Step> steps) {
    appendHouseSeries(out, "houseBaseW", steps, WorldRun.HousePower::baseW);
    appendHouseSeries(out, "housePvW", steps, WorldRun.HousePower::pvW);
  }

  private static String houseJson(WorldEstate.House house) {
    return "{\"id\":"
        + house.id()
        + ",\"feeder\":"
        + house.feeder()
        + ",\"x\":"
        + house.x()
        + ",\"y\":"
        + house.y()
        + ",\"hasCar\":"
        + house.car().isPresent()
        + ",\"hasPv\":"
        + house.hasPv()
        + "}";
  }

  private static void appendHouseSeries(
      StringBuilder out,
      String key,
      List<WorldRun.Step> steps,
      ToDoubleFunction<WorldRun.HousePower> value) {
    out.append(",\n\"").append(key).append("\":[");
    for (int index = 0; index < steps.getFirst().houses().size(); index++) {
      int house = index;
      nextSeries(out, index);
      appendSeries(out, steps, step -> value.applyAsDouble(step.houses().get(house).power()));
    }
    out.append(ARRAY_END);
  }

  private static void nextSeries(StringBuilder out, int index) {
    if (index > 0) {
      out.append(',');
    }
    out.append('\n');
  }

  private static void appendSeries(
      StringBuilder out, List<WorldRun.Step> steps, ToDoubleFunction<WorldRun.Step> value) {
    out.append('[');
    for (int index = 0; index < steps.size(); index++) {
      if (index > 0) {
        out.append(',');
      }
      double reading = value.applyAsDouble(steps.get(index));
      out.append(Math.round(reading));
    }
    out.append(']');
  }

  private static void printPeaks(List<WorldRun> runs, PrintStream out) {
    var table = new StringJoiner(" | ", "Peaks (local time and loading ratio) ", "");
    for (var run : runs) {
      table.add(
          String.format(
              Locale.ROOT,
              "%.0f%%: evening %s %.4f, night %s %.4f",
              run.nightShare() * 100,
              LOCAL_TIME.format(run.eveningPeak().start()),
              run.eveningPeak().ratio(),
              LOCAL_TIME.format(run.nightPeak().start()),
              run.nightPeak().ratio()));
    }
    out.println(table);
  }
}
