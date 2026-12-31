// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import org.junit.jupiter.api.Test;

class SnapshotOwnershipTest {
  @Test
  void admittedPlansAndSeasonsCannotChangeWithTheRequest() {
    var items = new ArrayList<>(List.of("BA"));
    var plan = new RivalMatch.Plan(items, "half", "sync");
    var seasons = new ArrayList<>(Collections.nCopies(4, plan));
    var game = new RivalMatch.Game(seasons, plan, 1);
    items.clear();
    seasons.clear();
    assertAll(
        () -> assertEquals(4, game.seasons().size(), "Seasons"),
        () -> assertEquals(List.of("BA"), game.finale().items(), "Equipment"),
        () ->
            assertThrows(
                UnsupportedOperationException.class,
                () -> game.seasons().clear(),
                "No list mutation"));
  }

  @Test
  void daysRetainSiteOrderAndIsolateNestedSeries() {
    var readings = new ArrayList<>(List.of(1.0));
    var sites = new LinkedHashMap<String, List<Double>>();
    sites.put("B", readings);
    sites.put("A", readings);
    var bill = new WorldCampaign.Bill(0, 0, 0, 0, 0);
    var day = new WorldCampaign.Day(sites, 0, 0, "B", 0, 1, bill, 0, Collections.emptyMap());
    sites.clear();
    readings.clear();
    assertAll(
        () -> assertEquals(List.of("B", "A"), List.copyOf(day.sites().keySet()), "Order"),
        () -> assertEquals(List.of(1.0), day.sites().get("B"), "Deep snapshot"),
        () ->
            assertThrows(
                UnsupportedOperationException.class, () -> day.sites().clear(), "Read-only map"));
  }
}
