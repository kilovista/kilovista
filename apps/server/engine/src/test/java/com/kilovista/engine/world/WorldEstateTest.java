// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Instant;
import java.time.LocalTime;
import java.util.Collections;
import java.util.List;
import org.junit.jupiter.api.Test;

class WorldEstateTest {
  private static final WorldEstate DEFAULT = WorldEstate.generate(2026, 80);

  @Test
  void defaultEstateUsesSeededHouseAssets() {
    assertAll(
        () -> assertEquals(80, DEFAULT.houses().size(), "House count"),
        () -> assertEquals(4, DEFAULT.feederCount(), "Feeder count"),
        () ->
            assertEquals(
                48,
                DEFAULT.houses().stream().filter(house -> house.car().isPresent()).count(),
                "Car count"),
        () ->
            assertEquals(
                32, DEFAULT.houses().stream().filter(WorldEstate.House::hasPv).count(), "PV count"),
        () -> {
          for (var house : DEFAULT.houses()) {
            assertProfile(house);
            house.car().ifPresent(WorldEstateTest::assertVisit);
          }
        });
  }

  @Test
  void differentSeedsChangeNightStartSelection() {
    var start = WorldRun.simulate(DEFAULT, 0.25);
    var changed = WorldRun.simulate(WorldEstate.generate(2027, 80), 0.25);
    assertNotEquals(
        WorldRunPropertyTest.nightIds(start),
        WorldRunPropertyTest.nightIds(changed),
        "The seed changes which addresses start at the night rate");
  }

  @Test
  void localWindowAndTariffBoundaries() {
    var rates = List.of(39, 40, 71, 72).stream().map(WorldTime::ratePerKwh).toList();
    assertAll(
        () -> assertEquals(Instant.parse("2026-11-07T11:00:00Z"), WorldTime.at(0), "Start"),
        () -> assertEquals(Instant.parse("2026-11-08T11:00:00Z"), WorldTime.at(96), "End"),
        () -> assertEquals(List.of(1.20, 0.60, 0.60, 1.20), rates, "Tariff changes"));
  }

  @Test
  void validatesGeneratorAndLeverInputs() {
    assertAll(
        () ->
            assertThrows(
                IllegalArgumentException.class, () -> WorldEstate.generate(2026, 0), "No houses"),
        () ->
            assertThrows(
                IllegalArgumentException.class,
                () -> WorldRun.simulate(DEFAULT, 0.3),
                "Bad share"));
  }

  private static void assertProfile(WorldEstate.House house) {
    double peakW = Collections.max(house.baseW());
    assertTrue(peakW >= 1500 && peakW <= 4000, "Base-load peak in the generated range");
    assertEquals(house.id() / 20, house.feeder(), "Feeder groups of twenty houses");
    assertEquals(0, house.x() % 20, "Plots use 20 m pitch");
    assertEquals(96, house.baseW().size(), "Base profile covers the day");
    assertEquals(96, house.pvW().size(), "PV profile covers the day");
    assertEquals(0.0, house.pvW().get(40), "Solar generation is zero at 22:00");
    assertEquals(house.hasPv(), house.pvW().getFirst() > 0, "PV-equipped homes produce at noon");
  }

  private static void assertVisit(WorldEstate.Car car) {
    LocalTime arrival = car.arrival(WorldTime.START).atZone(WorldTime.ZONE).toLocalTime();
    LocalTime departure = car.departure(WorldTime.START).atZone(WorldTime.ZONE).toLocalTime();
    assertTrue(
        !arrival.isBefore(LocalTime.of(16, 0)) && !arrival.isAfter(LocalTime.of(19, 30)),
        "Arrival between 16:00 and 19:30");
    assertTrue(
        !departure.isBefore(LocalTime.of(6, 0)) && !departure.isAfter(LocalTime.of(8, 0)),
        "Departure between 06:00 and 08:00");
    assertTrue(car.needWh() >= 6000 && car.needWh() <= 20000, "Battery energy need in Wh");
  }
}
