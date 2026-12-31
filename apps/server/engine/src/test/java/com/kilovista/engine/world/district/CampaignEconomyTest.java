// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.world.district;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.kilovista.engine.RivalMatch;
import com.kilovista.engine.WorldCampaign;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class CampaignEconomyTest {
  private record Example(List<String> plans, List<Integer> cash) {}

  private record Rejection(List<String> plans, RivalMatch.Field field) {}

  private record Economy(
      List<Integer> income,
      Map<String, Integer> prices,
      Finale.Prices extra,
      int reserve,
      int spreadFee,
      int grant,
      int finaleFee,
      List<Example> valid,
      List<Rejection> invalid) {}

  private static Economy examples() throws IOException {
    try (var stream =
        CampaignEconomyTest.class.getResourceAsStream("/campaign/1.0.0/economy.json")) {
      return JsonMapper.builder()
          .build()
          .readValue(Objects.requireNonNull(stream).readAllBytes(), Economy.class);
    }
  }

  @Test
  void publishedEconomyMatchesTheWebReplayInputs() throws IOException {
    var data = examples();
    var rules = WorldCampaign.rules();
    assertAll(
        () ->
            assertEquals(
                data.income(),
                rules.seasons().stream().map(WorldCampaign.Round::income).toList(),
                "Seasonal income"),
        () -> assertEquals(data.prices(), rules.prices(), "Annual equipment prices"),
        () -> assertEquals(data.extra(), rules.finale().prices(), "Finale upgrades"),
        () -> assertEquals(data.reserve(), rules.reserve(), "Credit reserve"),
        () -> assertEquals(data.spreadFee(), rules.spreadFee(), "Seasonal fee"),
        () -> assertEquals(data.grant(), rules.finale().grant(), "Finale grant"),
        () -> assertEquals(data.finaleFee(), rules.finale().spreadFee(), "Finale fee"));
  }

  @Test
  void validYearsCarryPurchasesAndFeesIntoTheFinale() throws IOException {
    var rival = new Rival();
    for (var example : examples().valid()) {
      var plans =
          example.plans().stream()
              .map(key -> WorldCampaign.Settings.parse("AUTUMN-half-" + key))
              .map(Finale::from)
              .toList();
      var finale = plans.getLast();
      var year = rival.year(new Rival.Game(plans.subList(0, 4), finale));
      var balances = new ArrayList<Integer>();
      int previous = 0;
      int cash = 0;
      for (var step : year.path()) {
        cash = step.balance(CampaignRules.PRICES, previous, cash);
        previous = step.owned();
        balances.add(cash);
      }
      balances.add(Rival.remaining(year, finale));
      assertEquals(example.cash(), balances, example.plans()::toString);
    }
  }

  @Test
  void rejectsInvalidYearsAtTheResponsibleRound() throws IOException {
    var match = new RivalMatch();
    for (var example : examples().invalid()) {
      var plans = example.plans().stream().map(CampaignEconomyTest::plan).toList();
      var game = new RivalMatch.Game(plans.subList(0, 4), plans.getLast(), 1);
      assertEquals(example.field(), rejectedField(match, game), example.plans()::toString);
    }
  }

  private static RivalMatch.Field rejectedField(RivalMatch match, RivalMatch.Game game) {
    return assertThrows(RivalMatch.InvalidGame.class, () -> match.validate(game), "Invalid year")
        .field();
  }

  private static RivalMatch.Plan plan(String key) {
    var parts = List.of(key.split("-"));
    return new RivalMatch.Plan(parts.subList(1, parts.size()), "half", parts.getFirst());
  }
}
