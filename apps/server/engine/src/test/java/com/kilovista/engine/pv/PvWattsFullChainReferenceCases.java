// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import tools.jackson.databind.JsonNode;

public final class PvWattsFullChainReferenceCases {

  private static final List<String> IDS =
      List.of(
          "daylight-open-rack",
          "night",
          "low-load-daylight",
          "clipping",
          "oblique-mixed",
          "oblique-diffuse-only",
          "thermal-cloud-ambient-wind-transient",
          "warsaw-local-summer-day");

  private static final String POA = "poa";

  private static final String TCELL = "tcell";

  public static final List<String> METRICS =
      List.of(POA, TCELL, "dc", "ac", "dcIntervalWh", "acIntervalWh");

  private PvWattsFullChainReferenceCases() {}

  public static List<Case> read() {
    var reference = PvWattsStageReferenceCases.reference();
    var cases = reference.required("fullChainCases");
    require(cases.size() == IDS.size());
    var result = new ArrayList<Case>();
    for (int index = 0; index < IDS.size(); index++) {
      result.add(parse(cases.get(index), reference));
      require(IDS.get(index).equals(result.getLast().id()));
    }
    require(result.stream().mapToInt(value -> value.samples().size()).sum() == 1640);
    verifyLocalDay(cases.get(IDS.size() - 1), result.getLast());
    return List.copyOf(result);
  }

  private static Case parse(JsonNode reference, JsonNode fixture) {
    String id = reference.required("id").stringValue();
    JsonNode parameters = reference.required("parameters");
    JsonNode profile = fixture.required("profile");
    var samples = samples(reference.required("samples"), profile);
    double rating = number(parameters, "system_capacity") * 1000;
    var equipment =
        new PvEquipment(
            rating,
            rating / number(parameters, "dc_ac_ratio"),
            number(parameters, "tilt"),
            number(parameters, "azimuth"),
            profile(profile));
    var aggregate = new TreeMap<String, Double>();
    for (String metric : List.of("dcEnergyWh", "acEnergyWh")) {
      aggregate.put(metric, number(reference.required("energyWh"), metric));
    }
    JsonNode allowances = fixture.required("numericalAllowances");
    var narrow = new TreeMap<String, Double>();
    for (String metric : List.of(POA, TCELL, "dc", "ac")) {
      // Keep the published fixture intact while enforcing tighter cross-library agreement.
      double limit =
          switch (metric) {
            case POA -> 1e-7;
            case TCELL -> 1e-8;
            default -> 1e-6;
          };
      narrow.put(metric, Math.min(limit, number(allowances, metric)));
    }
    return new Case(
        id,
        new PvSite(
            number(parameters, "lat"), number(parameters, "lon"), number(parameters, "elevation")),
        equipment,
        samples,
        aggregate,
        narrow);
  }

  private static List<Sample> samples(JsonNode reference, JsonNode profile) {
    JsonNode mapping = profile.required("windMapping");
    double factor =
        StrictMath.pow(
            number(mapping, "targetHeightM") / number(mapping, "sourceHeightM"),
            number(mapping, "exponent"));
    var result = new ArrayList<Sample>();
    for (int index = 0; index < reference.size(); index++) {
      JsonNode source = reference.get(index);
      JsonNode weather = source.required("weather");
      Instant start = Instant.parse(source.required("startUtc").stringValue());
      long seconds = source.required("durationSeconds").longValue();
      require(seconds == 60);
      double speed = number(weather, "wspd") * factor;
      result.add(
          new Sample(
              start,
              start.plusSeconds(seconds),
              new PvWeatherSample(
                  start,
                  number(weather, "beam"),
                  number(weather, "diffuse"),
                  number(weather, "gh"),
                  number(weather, "tamb"),
                  speed),
              values(source.required("expected"))));
    }
    return List.copyOf(result);
  }

  private static PvResolvedProfile profile(JsonNode source) {
    require(number(source, "lossesFraction") == 0 && number(source, "standbyPowerW") == 0);
    PvParameter delta = parameter(PvParameterKind.DELTA_T_SECONDS, number(source, "deltaTSeconds"));
    return new PvResolvedProfile(
        parameter(PvParameterKind.GROUND_ALBEDO, number(source, "albedo")),
        parameter(PvParameterKind.TEMPERATURE_COEFFICIENT, number(source, "gammaPerC")),
        parameter(PvParameterKind.HEAT_LOSS_COEFFICIENT, number(source, "u0")),
        parameter(PvParameterKind.WIND_LOSS_COEFFICIENT, number(source, "u1")),
        parameter(PvParameterKind.NOMINAL_INVERTER_EFFICIENCY, number(source, "etaNom")),
        parameter(PvParameterKind.STANDBY_POWER, 0),
        parameter(PvParameterKind.OTHER_DC_LOSS, 0),
        parameter(PvParameterKind.SOILING_LOSS, 0),
        parameter(PvParameterKind.SHADING_LOSS, 0),
        parameter(PvParameterKind.SNOW_LOSS, 0),
        new PvDeltaT.Fixed(delta));
  }

  private static PvParameter parameter(PvParameterKind kind, double value) {
    return new PvParameter(kind, value);
  }

  private static Values values(JsonNode source) {
    return new Values(
        number(source, POA), number(source, TCELL), number(source, "dc"), number(source, "ac"));
  }

  private static double number(JsonNode source, String key) {
    return source.required(key).doubleValue();
  }

  private static void verifyLocalDay(JsonNode source, Case value) {
    JsonNode day = source.required("localDay");
    ZoneId zone = ZoneId.of(day.required("zone").stringValue());
    LocalDate date = LocalDate.parse(day.required("date").stringValue());
    require(zone.equals(ZoneId.of("Europe/Warsaw")) && date.equals(LocalDate.of(2026, 6, 21)));
    require(
        value.start().equals(date.atStartOfDay(zone).toInstant())
            && value.end().equals(date.plusDays(1).atStartOfDay(zone).toInstant())
            && value.samples().size() == 1440);
    require(
        value.start().equals(Instant.parse(day.required("startUtc").stringValue()))
            && value.end().equals(Instant.parse(day.required("endUtc").stringValue()))
            && day.required("durationSeconds").longValue() == 86400);
  }

  private static void require(boolean condition) {
    if (!condition) {
      throw new IllegalArgumentException("PVWatts full-chain evidence changed");
    }
  }

  public record Values(double poa, double tcell, double dc, double ac) {
    public double metric(String name) {
      return switch (name) {
        case POA -> poa;
        case TCELL -> tcell;
        case "dc" -> dc;
        case "ac" -> ac;
        default -> throw new IllegalArgumentException("Unknown power/thermal metric " + name);
      };
    }
  }

  public record Sample(Instant start, Instant end, PvWeatherSample weather, Values expected) {}

  public record Case(
      String id,
      PvSite site,
      PvEquipment equipment,
      List<Sample> samples,
      Map<String, Double> energies,
      Map<String, Double> allowances) {
    public Case {
      samples = List.copyOf(samples);

      energies = Map.copyOf(energies);
      allowances = Map.copyOf(allowances);
    }

    @Override
    public String toString() {
      return id;
    }

    public Instant start() {
      return samples.getFirst().start();
    }

    public Instant end() {
      return samples.getLast().end();
    }
  }
}
