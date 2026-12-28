// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

import java.io.IOException;
import java.io.InputStream;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import tools.jackson.databind.JsonNode;

public final class PvSpaReferenceCases {
  private PvSpaReferenceCases() {}

  public static List<Case> cases() {
    JsonNode root = read("spa-geometric.json");
    double zenithTolerance =
        root.required("comparison").required("zenithAbsoluteDegrees").doubleValue();
    double azimuthTolerance =
        root.required("comparison").required("azimuthAbsoluteDegrees").doubleValue();
    List<Case> cases = new ArrayList<>();
    for (JsonNode row : root.required("cases")) {
      cases.add(
          new Case(
              row.required("id").stringValue(),
              new PvSite(
                  row.required("latitudeDegrees").doubleValue(),
                  row.required("longitudeDegrees").doubleValue(),
                  row.required("altitudeM").doubleValue()),
              Instant.parse(row.required("instant").stringValue()),
              row.required("deltaTSeconds").doubleValue(),
              new PvSolarPosition(
                  row.required("zenithDegrees").doubleValue(),
                  row.required("azimuthDegrees").doubleValue()),
              zenithTolerance,
              azimuthTolerance));
    }
    return List.copyOf(cases);
  }

  public static List<Double> heliocentricCoefficients(String prefix, int count) {
    JsonNode terms = read("spa-coefficients.json").required("terms");
    List<Double> result = new ArrayList<>();
    for (int index = 0; index < count; index++) {
      flatten(terms.required(prefix + index), result);
    }
    return List.copyOf(result);
  }

  public static List<Double> nutationCoefficients() {
    List<Double> values = new ArrayList<>();
    flatten(read("spa-coefficients.json").required("nutation"), values);
    return List.copyOf(values);
  }

  private static void flatten(JsonNode rows, List<Double> values) {
    for (JsonNode row : rows) {
      for (JsonNode value : row) {
        values.add(value.doubleValue());
      }
    }
  }

  private static JsonNode read(String file) {
    String path = "pv/1.0.0/" + file;
    try (InputStream stream =
        Thread.currentThread().getContextClassLoader().getResourceAsStream(path)) {
      if (stream == null) {
        throw new IllegalStateException("Missing SPA reference: " + path);
      }
      return tools.jackson.databind.json.JsonMapper.builder()
          .build()
          .readTree(stream.readAllBytes());
    } catch (IOException exception) {
      throw new IllegalStateException("Cannot read SPA reference", exception);
    }
  }

  public record Case(
      String id,
      PvSite site,
      Instant midpoint,
      double deltaTSeconds,
      PvSolarPosition expected,
      double zenithTolerance,
      double azimuthTolerance) {
    @Override
    public String toString() {
      return id;
    }
  }
}
