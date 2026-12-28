// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;
import java.util.Objects;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

public final class PvWattsStageReferenceCases {
  private static final String REFERENCE_SHA256 =
      "70ca9dbcb772c629461e345964fce355706ec2062538afb47b7456e5c858160d";

  private static final Path DIRECTORY = Path.of("../../../validation/cases/pv/1.0.0");

  private static final String REFERENCE_FILE = "pvwatts-v5-reference.json";

  private static final JsonMapper JSON = JsonMapper.builder().build();

  private PvWattsStageReferenceCases() {}

  static JsonNode reference() {
    try {
      byte[] bytes = Files.readAllBytes(DIRECTORY.resolve(REFERENCE_FILE));
      requireIdentity(REFERENCE_SHA256, sha256(bytes));
      return JSON.readTree(bytes);
    } catch (IOException exception) {
      throw new UncheckedIOException("PVWatts evidence is unavailable", exception);
    }
  }

  public static Cases read() {
    var reference = reference();
    var stages = reference.required("matchedStages");
    return new Cases(
        reference.required("dcCases").valueStream().map(PvWattsStageReferenceCases::dc).toList(),
        reference
            .required("inverterCases")
            .valueStream()
            .map(PvWattsStageReferenceCases::inverter)
            .toList(),
        tolerance(stages.required("dc")),
        tolerance(stages.required("inverter")));
  }

  private static DcCase dc(JsonNode source) {
    JsonNode parameters = source.required("parameters");
    return new DcCase(
        source.required("id").stringValue(),
        parameters.required("effective_irradiance").doubleValue(),
        parameters.required("temp_cell").doubleValue(),
        parameters.required("pdc0").doubleValue(),
        parameters.required("gamma_pdc").doubleValue(),
        source.required("expectedDcPowerW").doubleValue());
  }

  private static InverterCase inverter(JsonNode source) {
    JsonNode parameters = source.required("parameters");
    return new InverterCase(
        source.required("id").stringValue(),
        parameters.required("pdc").doubleValue(),
        parameters.required("pdc0").doubleValue(),
        parameters.required("eta_inv_nom").doubleValue(),
        parameters.required("eta_inv_ref").doubleValue(),
        source.required("expectedAcPowerW").doubleValue());
  }

  private static Tolerance tolerance(JsonNode source) {
    return new Tolerance(
        source.required("absolute").doubleValue(), source.required("relative").doubleValue());
  }

  private static void requireIdentity(String expected, String actual) {
    if (!expected.equals(actual)) {
      throw new IllegalArgumentException("PVWatts evidence identity changed");
    }
  }

  private static String sha256(byte[] bytes) {
    try {
      return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
    } catch (NoSuchAlgorithmException exception) {
      throw new IllegalStateException("Required SHA-256 algorithm is unavailable", exception);
    }
  }

  public record Cases(
      List<DcCase> dcCases,
      List<InverterCase> inverterCases,
      Tolerance dcTolerance,
      Tolerance inverterTolerance) {
    public Cases {
      dcCases = List.copyOf(dcCases);
      inverterCases = List.copyOf(inverterCases);
      Objects.requireNonNull(dcTolerance, "dcTolerance");
      Objects.requireNonNull(inverterTolerance, "inverterTolerance");
    }
  }

  public record DcCase(
      String id,
      double irradianceWPerM2,
      double cellTemperatureCelsius,
      double dcRatingW,
      double gammaPerCelsius,
      double expectedPowerW) {
    public DcCase {
      Objects.requireNonNull(id, "id");
    }
  }

  public record InverterCase(
      String id,
      double dcPowerW,
      double dcReferenceW,
      double nominalEfficiency,
      double referenceEfficiency,
      double expectedPowerW) {
    public InverterCase {
      Objects.requireNonNull(id, "id");
    }
  }

  public record Tolerance(double absolutePowerW, double relative) {
    public double limit(double referencePowerW) {
      return absolutePowerW + relative * StrictMath.abs(referencePowerW);
    }
  }
}
