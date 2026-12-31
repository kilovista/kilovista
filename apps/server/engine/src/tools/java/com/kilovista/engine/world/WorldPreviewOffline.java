// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import static com.kilovista.engine.world.ProfileJson.JSON;

import java.io.IOException;
import java.io.PrintStream;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.StringJoiner;
import java.util.function.ToDoubleFunction;
import tools.jackson.databind.node.ArrayNode;

/** Writes the shared Estate A profiles used by the web app. */
public final class WorldPreviewOffline {
  private static final String BUNDLE_NAME = "world-preview.json";

  private static final DateTimeFormatter LOCAL_TIME =
      DateTimeFormatter.ofPattern("HH:mm", Locale.ROOT).withZone(WorldTime.ZONE);

  private WorldPreviewOffline() {}

  public static void main(String[] args) throws IOException {
    var estate = WorldEstate.generate(WorldEstate.DEFAULT_SEED, WorldEstate.DEFAULT_HOUSE_COUNT);
    var runs = runs(estate);
    ProfileJson.write(args, BUNDLE_NAME, bundle(estate, runs));
    printPeaks(runs, System.out);
  }

  static List<WorldRun> runs(WorldEstate estate) {
    return WorldRun.NIGHT_SHARES.stream().map(share -> WorldRun.simulate(estate, share)).toList();
  }

  static String bundle(WorldEstate estate, List<WorldRun> runs) {
    var root = JSON.createObjectNode();
    root.put("start", WorldTime.START.toString());
    root.put("timeZone", WorldTime.ZONE.getId());
    root.put("stepMinutes", WorldTime.STEP_MINUTES);
    var houses = root.putArray("houses");
    for (var house : estate.houses()) {
      var row = houses.addObject();
      row.put("id", house.id()).put("feeder", house.feeder());
      row.put("x", house.x()).put("y", house.y());
      row.put("hasCar", house.car().isPresent()).put("hasPv", house.hasPv());
    }
    var steps = runs.getFirst().steps();
    profiles(root.putArray("houseBaseW"), steps, WorldRun.HousePower::baseW);
    profiles(root.putArray("housePvW"), steps, WorldRun.HousePower::pvW);
    return ProfileJson.format(root);
  }

  private static void profiles(
      ArrayNode rows, List<WorldRun.Step> steps, ToDoubleFunction<WorldRun.HousePower> value) {
    for (int id = 0; id < steps.getFirst().houses().size(); id++) {
      var series = rows.addArray();
      for (var step : steps) {
        series.add(Math.round(value.applyAsDouble(step.houses().get(id).power())));
      }
    }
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
