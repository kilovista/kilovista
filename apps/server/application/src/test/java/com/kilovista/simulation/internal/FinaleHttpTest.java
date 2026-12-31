// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.simulation.internal;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.kilovista.engine.WorldCampaign;
import com.kilovista.engine.world.district.Finale;
import java.util.List;
import java.util.Objects;
import java.util.concurrent.ForkJoinPool;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpHeaders;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.request.ServletWebRequest;
import tools.jackson.databind.json.JsonMapper;

class FinaleHttpTest {
  private static ServletWebRequest request() {
    return new ServletWebRequest(new MockHttpServletRequest("GET", "/"));
  }

  private static final String SEED = "seed";

  private static final char SAFE = '.';

  private static final char DEPARTURE = 'Q';

  private static final String ROOT = CampaignController.ROOT + "/finales/";

  private static final String PLAN = "half-spread-CA-BB-TS-WA";

  private static final JsonMapper JSON = JsonMapper.builder().build();

  @Test
  void servesRulesAndRevalidatesBothReads() throws Exception {
    var mvc = MockMvcBuilders.standaloneSetup(new CampaignController()).build();
    mvc.perform(get(CampaignController.ROOT + "/rules"))
        .andExpect(jsonPath("$.finale.grant").value(140))
        .andExpect(jsonPath("$.finale.prices.TS").value(120))
        .andExpect(jsonPath("$.finale.prices.WA").value(60))
        .andExpect(jsonPath("$.finale.prices.WB").value(60))
        .andExpect(jsonPath("$.finale.spreadFee").value(8));
    for (var path : List.of(ROOT + PLAN, ROOT + PLAN + "/days/1000")) {
      var response =
          mvc.perform(get(path).param(SEED, "1"))
              .andExpect(status().isOk())
              .andExpect(header().string("Cache-Control", "no-cache"))
              .andExpect(header().exists(HttpHeaders.ETAG))
              .andReturn()
              .getResponse();
      var tag = Objects.requireNonNull(response.getHeader(HttpHeaders.ETAG));
      var cached =
          mvc.perform(get(path).param(SEED, "1").header(HttpHeaders.IF_NONE_MATCH, tag))
              .andReturn()
              .getResponse();
      assertEquals(304, cached.getStatus(), "Revalidated finale");
    }
  }

  @Test
  void forecastIsSeedIndependentAndRevalidatesEquivalentPlans() throws Exception {
    var mvc = MockMvcBuilders.standaloneSetup(new CampaignController()).build();
    var response =
        mvc.perform(get(ROOT + PLAN + "/forecast"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(4))
            .andReturn()
            .getResponse();
    var tag = Objects.requireNonNull(response.getHeader(HttpHeaders.ETAG));
    mvc.perform(
            get(ROOT + "half-spread-WA-CA-TS-BB/forecast").header(HttpHeaders.IF_NONE_MATCH, tag))
        .andExpect(status().isNotModified());
    mvc.perform(get(ROOT + "bad/forecast").header(HttpHeaders.IF_NONE_MATCH, "*"))
        .andExpect(status().isBadRequest());
    var forecast = JSON.readTree(response.getContentAsString());
    for (var seed : List.of("1", "2")) {
      var summary =
          mvc.perform(get(ROOT + PLAN).param(SEED, seed).header(HttpHeaders.IF_NONE_MATCH, tag))
              .andExpect(status().isOk())
              .andReturn()
              .getResponse();
      assertEquals(
          forecast,
          JSON.readTree(summary.getContentAsString()).required("forecast"),
          "Same peaks for seed " + seed);
    }
  }

  @Test
  void replayTagsDistinguishBothDayAndSeed() throws Exception {
    var controller = new CampaignController();
    var tags =
        Stream.of(
                controller.finaleDay(PLAN, "1", 1, request()),
                controller.finaleDay(PLAN, "2", 1, request()),
                controller.finaleDay(PLAN, "1", 2, request()))
            .map(response -> response.getHeaders().getETag())
            .distinct()
            .count();
    assertEquals(3L, tags, "Distinct reads");
  }

  @ParameterizedTest
  @ValueSource(strings = {"weather", "finales/half-sync", "finales/half-sync/days/1"})
  void missingOrInvalidSeedUsesTheCampaignError(String path) throws Exception {
    var mvc = MockMvcBuilders.standaloneSetup(new CampaignController()).build();
    var expected = JSON.createObjectNode().put("code", "campaign-plan-invalid");
    for (var query : List.of("", "?seed=", "?seed=0", "?seed=-1", "?seed=1.5", "?seed=bad")) {
      var response =
          mvc.perform(get(CampaignController.ROOT + "/" + path + query))
              .andExpect(status().isBadRequest())
              .andReturn()
              .getResponse();
      assertEquals(expected, JSON.readTree(response.getContentAsString()), path + query);
    }
  }

  @Test
  void rejectsBadPlansAndDayNumbers() throws Exception {
    var mvc = MockMvcBuilders.standaloneSetup(new CampaignController()).build();
    for (var key :
        List.of(
            "bad",
            "full-sync-X",
            "full-sync-TS-TS",
            "half-spread-CA-CB",
            "full-sync-",
            "bad/days/1",
            PLAN + "/days/0",
            PLAN + "/days/1001",
            PLAN + "/days/x")) {
      var error =
          mvc.perform(get(ROOT + key).param(SEED, "1"))
              .andExpect(jsonPath("$.code").value("campaign-plan-invalid"))
              .andReturn()
              .getResponse();
      assertEquals(400, error.getStatus(), key);
    }
  }

  @ParameterizedTest(name = "[{index}] {arguments}")
  @CsvSource({
    "0, false, false, 1",
    "4095, true, true, 1000",
    "1, true, true, 2",
    "2, false, true, 999",
    "1365, true, false, 500",
    "2730, false, false, 501"
  })
  void replayMatchesBatch(int mask, boolean full, boolean spread, int number) {
    var plan = new Finale(mask, full, spread && (mask & 3) != 3);
    var key = new StringBuilder(full ? "full" : "half").append(plan.spread() ? "-spread" : "-sync");
    var items = List.of("CA", "CB", "BA", "BB", "BS", "TA", "TB", "IA", "IB", "TS", "WA", "WB");
    for (int i = items.size() - 1; i >= 0; i--) {
      if ((mask & (1 << i)) != 0) {
        key.append('-').append(items.get(i));
      }
    }
    var controller = new CampaignController();
    var summary =
        JSON.readValue(
            Objects.requireNonNull(controller.finale(key.toString(), 1, request()).getBody()),
            WorldCampaign.FinaleSummary.class);
    var reading =
        JSON.readValue(
            Objects.requireNonNull(
                controller
                    .finaleDay(key.toString(), Integer.toString(number), 1, request())
                    .getBody()),
            WorldCampaign.FinaleReading.class);
    assertAll(
        () -> checkTotals(summary),
        () ->
            assertEquals(summary.days().substring(number - 1, number), reading.code(), "Day code"),
        () -> checkReplay(plan, number, summary, reading));
  }

  private static void checkReplay(
      Finale plan,
      int number,
      WorldCampaign.FinaleSummary summary,
      WorldCampaign.FinaleReading reading) {
    var day = reading.day();
    assertEquals(
        day.worstRelativeLoading() <= 1 && day.carsReady() == day.carsTotal(),
        reading.safe(),
        "Trace verdict");
    try (var pool = new ForkJoinPool(1)) {
      var scores = Objects.requireNonNull(Finale.evaluate(List.of(plan), 1, 1000, pool).get(plan));
      assertEquals(scores.safe(number), reading.safe(), "Replay verdict");
      for (int i = 1; i <= 1000; i++) {
        assertEquals(scores.cause(i), cause(summary.days().charAt(i - 1)), "Batch cause");
      }
    }
  }

  private static String cause(char code) {
    if (code == SAFE) {
      return "";
    }
    if (code == DEPARTURE) {
      return "departure";
    }
    int index = code - 'A';
    return List.of("A", "B", "BLOCK", "SUBSTATION").get(index / 4)
        + " "
        + List.of("solar export", "night peak", "evening peak", "day peak").get(index % 4);
  }

  private static void checkTotals(WorldCampaign.FinaleSummary summary) {
    assertEquals(1000, summary.days().length(), "Day count");
    assertEquals(
        summary.days().chars().filter(c -> c == SAFE).count(), summary.safe(), "Safe days");
    assertEquals(
        1000 - summary.safe(),
        summary.causes().stream().mapToInt(WorldCampaign.FinaleCause::count).sum(),
        "Unsafe days");
    int upperBound = 1000;
    for (var cause : summary.causes()) {
      assertTrue(upperBound >= cause.count(), "Descending counts");
      assertEquals(
          summary.days().chars().filter(c -> c == cause.code().charAt(0)).count(),
          cause.count(),
          "Cause count");
      upperBound = cause.count();
    }
    assertEquals(Finale.stars(summary.safe()), summary.stars(), "Stars");
  }
}
