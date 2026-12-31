// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.simulation.internal;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;

import java.nio.file.Path;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.context.request.ServletWebRequest;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

class CampaignContractTest {
  private static ServletWebRequest request() {
    return new ServletWebRequest(new MockHttpServletRequest("GET", "/"));
  }

  private static final JsonMapper JSON = JsonMapper.builder().build();

  private static final JsonNode SCHEMAS =
      JSON.readTree(Path.of(System.getProperty("campaign.openapi")).toFile())
          .required("components")
          .required("schemas");

  private final CampaignController controller = new CampaignController();

  @Test
  void planAndReplayIncludeNullableReasons() {
    String kit = "half-sync-CA-CB-BA-BB-BS";
    assertAll(
        () -> plan("WINTER-half-sync-CA-BA-BB", true),
        () -> plan("AUTUMN-half-sync", false),
        () -> replay(kit, "2", true),
        () -> replay(kit, "1", false));
  }

  @Test
  void reasonEnumsMatchEquipmentLosses() {
    var keys = new HashSet<String>();
    var sites = new HashSet<String>();
    for (String kit :
        List.of(
            "AUTUMN-half-sync-CA-CB",
            "AUTUMN-half-sync-CB-IA",
            "WINTER-half-sync-CA-BA-BB",
            "WINTER-half-sync-BS-TA-TB",
            "SPRING-half-sync-CA",
            "SUMMER-half-sync-BA-BB")) {
      var reason = plan(kit, true).required("reason");
      keys.add(reason.required("key").asString());
      sites.add(reason.required("site").asString());
    }
    var properties = SCHEMAS.required("CampaignReason").required("properties");
    assertAll(
        () -> assertEquals(strings(properties.required("key").required("enum")), keys, "Keys"),
        () -> assertEquals(strings(properties.required("site").required("enum")), sites, "Sites"));
  }

  private JsonNode plan(String kit, boolean explained) {
    return response(controller.plan(kit, request()), explained);
  }

  private void replay(String kit, String number, boolean explained) {
    response(controller.finaleDay(kit, number, 1, request()), explained);
  }

  private static JsonNode response(ResponseEntity<byte[]> response, boolean explained) {
    var body = JSON.readTree(Objects.requireNonNull(response.getBody()));
    assertEquals(!explained, body.required("reason").isNull(), "Expected equipment loss");
    return body;
  }

  private static Set<String> strings(JsonNode array) {
    return array.valueStream().map(JsonNode::asString).collect(Collectors.toSet());
  }
}
