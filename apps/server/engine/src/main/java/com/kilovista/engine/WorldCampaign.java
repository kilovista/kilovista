// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine;

import com.kilovista.engine.world.CampaignTutorial;
import com.kilovista.engine.world.Season;
import com.kilovista.engine.world.district.CampaignPlanner;
import com.kilovista.engine.world.district.Finale;
import java.util.List;
import java.util.Map;
import java.util.function.IntFunction;
import org.jspecify.annotations.Nullable;

/** Entry point for read-only Riverside calculations. */
public final class WorldCampaign {
  private final CampaignPlanner planner = new CampaignPlanner();

  public static Tutorial tutorial() {
    return CampaignTutorial.simulate();
  }

  public record Tutorial(
      int houseIndex,
      String start,
      String timeZone,
      int stepMinutes,
      int arrivalStep,
      int departureStep,
      double arrivalWh,
      double needWh,
      double limitW,
      int nightStartStep,
      int dayStartStep,
      double nightPerKwh,
      double dayPerKwh,
      int heaterStartStep,
      int heaterEndStep,
      double heaterW,
      List<Choice> choices) {}

  public record Choice(
      int startStep,
      List<Double> houseW,
      List<Double> carW,
      List<Double> carEnergyWh,
      double bill,
      double departureWh,
      double peakW,
      int peakStep,
      boolean limitStar,
      boolean carStar,
      boolean billStar) {}

  public static Rules rules() {
    return CampaignPlanner.rules();
  }

  public Plan plan(String season, List<String> items, boolean full, boolean spread) {
    return planner.plan(Season.valueOf(season), items, full, spread);
  }

  public record Settings(String season, List<String> items, boolean full, boolean spread) {
    public static Settings parse(String plan) {
      var parts = List.of(plan.split("-", -1));
      if (parts.size() < 3
          || !List.of("half", "full").contains(parts.get(1))
          || !List.of("sync", "spread").contains(parts.get(2))) {
        throw new IllegalArgumentException("Invalid campaign settings");
      }
      return new Settings(
          parts.getFirst(),
          parts.subList(3, parts.size()),
          "full".equals(parts.get(1)),
          "spread".equals(parts.get(2)));
    }

    public int fee() {
      return CampaignPlanner.fee(items, spread);
    }

    public IntFunction<Day> draws() {
      return new CampaignPlanner().draws(Season.valueOf(season), items, full, spread);
    }
  }

  public record Round(
      String season, int income, String start, double cars, double pumps, double panels) {}

  public record Rules(
      String version,
      Map<String, Integer> prices,
      int reserve,
      int spreadFee,
      double reverseLimit,
      List<Double> nightShares,
      String timeZone,
      int stepMinutes,
      List<String> draws,
      List<Round> seasons,
      Finale.Rules finale) {}

  public record Weather(String version, List<Double> temperatureC, List<Double> sun) {}

  public static Weather weather(int seed) {
    return Finale.weather(seed);
  }

  public record Reason(String key, String site, int step) {}

  public record FinaleReading(
      String season, String start, boolean safe, String code, Day day, @Nullable Reason reason) {}

  public record FinaleCause(String code, int count) {}

  public record FinaleForecast(String season, Map<String, Double> sites) {}

  public record FinaleSummary(
      List<String> owned,
      boolean full,
      boolean spread,
      int safe,
      int stars,
      String days,
      List<FinaleCause> causes,
      List<FinaleForecast> forecast) {}

  public static FinaleSummary finale(String key, int seed) {
    return parseFinale(key).summary(seed);
  }

  public static FinaleReading finaleDay(String key, int number, int seed) {
    return parseFinale(key).replay(number, seed);
  }

  private static Finale parseFinale(String key) {
    var settings = Settings.parse("finale-" + key);
    return Finale.from(settings);
  }

  public enum Risk {
    SAFE,
    EDGE,
    OVER
  }

  public record HardSite(List<Double> readings, double peak, int step, Risk risk) {}

  public record HardDay(
      String weather,
      Risk risk,
      String site,
      int step,
      boolean late,
      Map<String, HardSite> sites,
      Map<String, List<Integer>> charge) {}

  public record Plan(
      String season,
      List<String> owned,
      boolean full,
      boolean spread,
      int fee,
      List<Day> days,
      HardDay hardDay,
      double forecast,
      double worstDraw,
      boolean gridStar,
      boolean carsStar,
      double bill,
      @Nullable Reason reason) {}

  public record Bill(
      double energy, double batteryEnergy, double network, double lostSolar, double total) {}

  public record Day(
      Map<String, List<Double>> sites,
      long carsReady,
      int carsTotal,
      String worstSite,
      int worstStep,
      double worstRelativeLoading,
      Bill bill,
      double curtailedKwh,
      Map<String, List<Integer>> charge) {}
}
