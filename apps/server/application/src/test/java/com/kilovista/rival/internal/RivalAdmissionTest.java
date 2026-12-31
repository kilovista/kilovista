// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.rival.internal;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.kilovista.result.api.JobProgress;
import com.kilovista.result.api.JobResults;
import io.micrometer.observation.ObservationRegistry;
import java.util.Collections;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.PlatformTransactionManager;

class RivalAdmissionTest {
  private static MockMvc mvc() {
    var results = mock(JobResults.class);
    var runs =
        new RivalCoordinator(
            new RivalRepository(mock(JdbcTemplate.class)),
            mock(RivalCapacity.class),
            mock(PlatformTransactionManager.class),
            results,
            mock(ApplicationEventPublisher.class),
            mock(RivalBroker.class),
            ObservationRegistry.NOOP);
    return MockMvcBuilders.standaloneSetup(
            new RivalController(runs, mock(JobProgress.class)),
            new RivalController.AdviceController())
        .build();
  }

  private static final String PLAN = "{\"items\":[],\"night\":\"half\",\"timers\":\"sync\"}";

  private static int submit(String key, String finale) throws Exception {
    var body =
        "{\"seed\":1,\"seasons\":["
            + String.join(",", Collections.nCopies(4, PLAN))
            + "],\"finale\":"
            + finale
            + "}";
    return mvc()
        .perform(
            MockMvcRequestBuilders.post(RivalController.ROOT)
                .contentType("application/json")
                .header("Idempotency-Key", key)
                .content(body))
        .andReturn()
        .getResponse()
        .getStatus();
  }

  @Test
  void rejectsMalformedFinaleFields() throws Exception {
    for (var invalid :
        List.of(
            "{}",
            PLAN.replace("[]", "1"),
            PLAN.replace("[]", "[null]"),
            PLAN.replace("\"half\"", "false"),
            PLAN.replace("\"sync\"", "null"),
            "{")) {
      assertEquals(400, submit("invalid", invalid), invalid);
    }
  }

  @Test
  void rejectsEmptyAndOversizedKeys() throws Exception {
    for (var invalid : List.of(" ", "x".repeat(129))) {
      assertEquals(400, submit(invalid, PLAN), "Key length " + invalid.length());
    }
  }

  @ParameterizedTest
  @ValueSource(strings = {"", "/advice"})
  void reportsTheSeedForInvalidValuesOnBothRoutes(String suffix) throws Exception {
    var server = mvc();
    for (String seed : List.of("0", "-1", "1.5", "null", "\"1\"", "2147483648")) {
      var response =
          server
              .perform(
                  MockMvcRequestBuilders.post(RivalController.ROOT + suffix)
                      .contentType("application/json")
                      .header("Idempotency-Key", "invalid-seed")
                      .content(AdviceHttpTest.BODY.replace(":7", ":" + seed)))
              .andExpect(status().isBadRequest())
              .andReturn()
              .getResponse();
      assertEquals(
          RivalRepository.JSON
              .createObjectNode()
              .put("code", "campaign-rival-invalid")
              .put("season", "SEED"),
          RivalRepository.JSON.readTree(response.getContentAsString()),
          seed);
    }
  }

  @Test
  void reportsUnaffordablePurchasesBeforeAdmission() throws Exception {
    var response =
        mvc()
            .perform(
                MockMvcRequestBuilders.post(RivalController.ROOT)
                    .contentType("application/json")
                    .header("Idempotency-Key", "invalid")
                    .content(
                        """
          {"seed":1,"seasons":[
            {"items":[],"night":"half","timers":"sync"},
            {"items":["TA","TB","BA","BB","CA","CB","BS","IA","IB"],"night":"half","timers":"sync"},
            {"items":[],"night":"half","timers":"sync"},
            {"items":[],"night":"half","timers":"sync"}],
            "finale":{"items":[],"night":"half","timers":"sync"}}
          """))
            .andReturn()
            .getResponse();
    assertAll(
        () -> assertEquals(400, response.getStatus(), "Invalid game"),
        () ->
            assertEquals(
                "WINTER",
                RivalRepository.JSON
                    .readTree(response.getContentAsString())
                    .path("season")
                    .asString(),
                "Season of overspending"));
  }
}
