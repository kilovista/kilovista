// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFileAttributeView;
import java.nio.file.attribute.PosixFilePermissions;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

class WorldPreviewOfflineTest {
  private static final WorldEstate ESTATE = WorldEstate.generate(2026, 80);

  private static final List<WorldRun> RUNS = WorldPreviewOffline.runs(ESTATE);

  private static final DateTimeFormatter CLOCK =
      DateTimeFormatter.ofPattern("HH:mm", Locale.ROOT).withZone(WorldTime.ZONE);

  @Test
  void defaultTransformerPeaksMatchGoldenValues() {
    String expected =
        """
        0.00 18:30 0.9677 07:30 0.2466
        0.25 19:30 0.8680 22:00 0.4416
        0.50 19:30 0.7599 22:00 0.6138
        0.75 18:45 0.6416 22:00 0.8113
        1.00 19:00 0.5268 22:00 1.0269""";
    String actual =
        RUNS.stream().map(WorldPreviewOfflineTest::peakRow).collect(Collectors.joining("\n"));
    assertEquals(expected, actual, "Default load peaks at each of the five charging shares");
  }

  @Test
  void bundleContainsOnlyClockAndHouseProfiles() {
    String bundle = WorldPreviewOffline.bundle(ESTATE, RUNS);
    var root = JsonMapper.builder().build().readTree(bundle);
    assertAll(
        () ->
            assertTrue(
                bundle.getBytes(StandardCharsets.UTF_8).length <= 57_000, "57 KB bundle budget"),
        () -> assertTrue(bundle.lines().count() <= 246, "Bundle line budget"),
        () -> assertEquals(80, root.required("houses").size(), "House metadata written once"),
        () -> assertEquals(WorldTime.START.toString(), root.required("start").asString(), "Start"),
        () -> assertEquals(WorldTime.ZONE.getId(), root.required("timeZone").asString(), "Zone"),
        () -> assertEquals(15, root.required("stepMinutes").intValue(), "Quarter-hour steps"),
        () -> assertEquals(6, root.size(), "Only clock, houses, base load and PV"),
        () -> verifyHouseParts(root));
  }

  @Test
  void defaultEstateHasOneBillPerHouseAtEveryShare() {
    for (var run : RUNS) {
      assertEquals(80, run.houseCost().size(), "One daily bill per house");
    }
  }

  @Test
  void defaultEstateReportsFourFeedersAtEveryShare() {
    for (var run : RUNS) {
      for (var step : run.steps()) {
        assertEquals(4, step.feederRatios().size(), "One loading per feeder");
      }
    }
  }

  private static void verifyHouseParts(JsonNode root) {
    var steps = RUNS.getFirst().steps();
    var base = root.required("houseBaseW");
    var pv = root.required("housePvW");
    assertEquals(ESTATE.houses().size(), base.size(), "Base load written once per house");
    assertEquals(ESTATE.houses().size(), pv.size(), "PV written once per house");
    for (var house : ESTATE.houses()) {
      int id = house.id();
      assertEquals(steps.size(), base.get(id).size(), "Base load spans one day");
      assertEquals(steps.size(), pv.get(id).size(), "PV spans one day");
      for (int step = 0; step < steps.size(); step++) {
        var power = steps.get(step).houses().get(id).power();
        assertEquals(Math.round(power.baseW()), base.get(id).get(step).longValue(), "Base load");
        assertEquals(Math.round(power.pvW()), pv.get(id).get(step).longValue(), "Solar power");
      }
    }
  }

  @Test
  void regenerationPreservesFilePermissions(@TempDir Path directory) throws IOException {
    var file = "profile.json";
    var output = Files.writeString(directory.resolve(file), "old");
    var posix =
        Files.getFileStore(directory).supportsFileAttributeView(PosixFileAttributeView.class);
    var permissions = PosixFilePermissions.fromString("rw-r-----");
    if (posix) {
      Files.setPosixFilePermissions(output, permissions);
    }
    ProfileJson.write(new String[] {directory.toString()}, file, "new");
    assertAll(
        () -> assertEquals("new", Files.readString(output), "Replaced bundle"),
        () -> {
          if (posix) {
            assertEquals(permissions, Files.getPosixFilePermissions(output), "Existing access");
          }
        });
  }

  @Test
  void regeneratedBundleMatchesCommittedBytes(@TempDir Path output) throws IOException {
    var committed = Path.of("../../../apps/web/src/world/data/world-preview.json");
    WorldPreviewOffline.main(new String[] {output.toString()});
    assertArrayEquals(
        Files.readAllBytes(committed),
        Files.readAllBytes(output.resolve("world-preview.json")),
        "Regenerate with :apps:server:engine:worldPreview");
  }

  @Test
  void offlineRunnerRequiresAbsoluteDirectory() {
    assertThrows(
        IllegalArgumentException.class,
        () -> WorldPreviewOffline.main(new String[] {"build/world-preview"}),
        "The CLI requires an absolute output directory");
  }

  private static String peakRow(WorldRun run) {
    var evening = run.eveningPeak();
    var night = run.nightPeak();
    return String.format(
        Locale.ROOT,
        "%.2f %s %.4f %s %.4f",
        run.nightShare(),
        CLOCK.format(evening.start()),
        evening.ratio(),
        CLOCK.format(night.start()),
        night.ratio());
  }
}
