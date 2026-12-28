// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.kilovista.engine.WorldCampaign;
import com.kilovista.engine.WorldCampaign.Choice;
import java.util.Collections;
import java.util.List;
import org.junit.jupiter.api.Test;

class CampaignTutorialTest {
  private final WorldCampaign.Tutorial night = WorldCampaign.tutorial();

  @Test
  void distinguishesCheapChargingFromWinningStarts() {
    var choices = night.choices();
    var first = choices.getFirst();
    var cheap = choices.get(3);
    var last = choices.getLast();
    var bills = choices.stream().filter(Choice::billStar).map(Choice::startStep).toList();
    var winners =
        choices.stream()
            .filter(c -> c.limitStar() && c.carStar() && c.billStar())
            .map(Choice::startStep)
            .toList();
    assertAll(
        () -> assertEquals(night, WorldCampaign.tutorial(), "Repeatable night"),
        () ->
            assertEquals(
                List.of(28, 32, 36, 40, 44, 48, 52, 56, 60, 64, 68),
                choices.stream().map(Choice::startStep).toList(),
                "19:00 through 05:00"),
        () -> assertTrue(first.carStar() && first.limitStar(), "Arrival is feasible"),
        () ->
            assertTrue(
                choices.stream().skip(1).allMatch(c -> c.bill() < first.bill()),
                "Arrival costs the most"),
        () -> assertFalse(cheap.limitStar(), "22:00 overlaps water heating"),
        () -> assertEquals(List.of(40, 44, 48, 52, 56), bills, "Five low bills with a ready car"),
        () -> assertEquals(40, cheap.peakStep(), "Peak at heater start"),
        () -> assertFalse(last.carStar(), "05:00 leaves a shortfall"),
        () -> assertEquals(List.of(48, 52, 56), winners, "Three winning hours"));
  }

  @Test
  void acceptsExactlyTheLimit() {
    assertAll(
        () -> assertTrue(CampaignTutorial.withinLimit(night.limitW()), "Equal is safe"),
        () ->
            assertFalse(CampaignTutorial.withinLimit(Math.nextUp(night.limitW())), "Above trips"));
  }

  @Test
  void balancesAcEnergyLossesAndShortfallAndPricesEveryImport() {
    var base = WorldEstate.generate(2026, 80).houses().get(night.houseIndex()).baseW();
    double best =
        night.choices().stream()
            .filter(c -> c.limitStar() && c.carStar())
            .mapToDouble(Choice::bill)
            .min()
            .orElseThrow();
    assertAll(night.choices().stream().map(c -> () -> verifyChoice(c, base, best)));
  }

  private void verifyChoice(Choice c, List<Double> base, double best) {
    double shortfall = Math.max(0, night.needWh() - (76 - c.startStep()) * 1620);
    verifySeries(c, base, shortfall);
    assertEquals(night.arrivalWh() + night.needWh() - shortfall, c.departureWh(), "Departure");
    assertEquals(shortfall == 0, c.carStar(), "Ready");
    assertEquals(Collections.max(c.houseW()), c.peakW(), "Maximum import");
    assertEquals(c.houseW().indexOf(c.peakW()), c.peakStep(), "First maximum");
    assertEquals(c.peakW() <= night.limitW(), c.limitStar(), "Connection");
    assertEquals(c.carStar() && Math.abs(c.bill() - best) <= .005, c.billStar(), "Bill");
  }

  private void verifySeries(Choice c, List<Double> base, double shortfall) {
    double input = 0;
    double bill = 0;
    for (int i = 0; i < 96; i++) {
      double ac = c.carW().get(i);
      double net = c.houseW().get(i);
      input += ac / 4;
      bill += net / 4000 * (i >= 40 && i < 72 ? 0.60 : 1.20);
      assertEquals(base.get(i) + ac + (i >= 40 && i < 48 ? 3000 : 0), net, 1e-8, "House balance");
      assertEquals(night.arrivalWh() + input * .9, c.carEnergyWh().get(i), 1e-8, "Stored energy");
    }
    assertEquals(night.needWh() - shortfall, input - input * .1, 1e-8, "AC less losses");
    assertEquals(bill, c.bill(), 1e-8, "Daily bill");
  }
}
