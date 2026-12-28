// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

class WorldDistrictPreviewOfflineTest {
  @Test
  void regeneratedBundleMatchesCommittedBytes(@TempDir Path directory) throws IOException {
    WorldDistrictPreviewOffline.main(new String[] {directory.toString()});
    var actual = directory.resolve("world-district.json");
    var expected = Path.of("../../../apps/web/src/world/data/world-district.json");
    var runs = JsonMapper.builder().build().readTree(Files.readAllBytes(actual)).required("runs");
    assertAll(
        () -> assertEquals(9, runs.size(), "All shares and timer policies"),
        () -> runs.forEach(run -> verifyBlock(run.required("steps"))),
        () -> assertTrue(Files.size(actual) <= 1_000_000, "District byte budget"),
        () -> assertTrue(Files.readString(actual).lines().count() <= 1500, "District line budget"),
        () ->
            assertArrayEquals(
                Files.readAllBytes(expected),
                Files.readAllBytes(actual),
                "Regenerate with :apps:server:engine:worldDistrictPreview"));
  }

  private static void verifyBlock(JsonNode steps) {
    assertEquals(96, steps.size(), "Block readings span one day");
    for (var step : steps) {
      var block = step.required("block");
      var floors = block.required("floorGroupsW");
      assertEquals(3, floors.size(), "Four floors per group");
      double demand = block.required("heatPumpW").doubleValue();
      demand += block.required("chargingW").doubleValue();
      for (var floor : floors) {
        demand += floor.doubleValue();
      }
      double net = block.required("connectionW").doubleValue();
      // Each component and the net reading are rounded independently to integer watts.
      assertEquals(demand - block.required("pvW").doubleValue(), net, 3.5, "Block balance");
      double loading = Math.abs(net) / (1000 * WorldDistrict.BLOCK_LIMIT_KW);
      assertEquals(loading, block.required("connectionRatio").doubleValue(), 0.000052, "Loading");
    }
  }
}
