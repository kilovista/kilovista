// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.rival.internal;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.kilovista.engine.RivalMatch;
import com.kilovista.engine.world.Campaign;
import com.kilovista.engine.world.Season;
import java.util.Collections;
import java.util.List;
import java.util.Objects;
import java.util.concurrent.Semaphore;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.FilterType;
import org.springframework.test.context.junit.jupiter.web.SpringJUnitWebConfig;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;

@SpringJUnitWebConfig(AdviceHttpTest.Reads.class)
class AdviceHttpTest {
  @Configuration(proxyBeanMethods = false)
  @EnableWebMvc
  @ComponentScan(
      basePackages = "com.kilovista",
      useDefaultFilters = false,
      includeFilters =
          @ComponentScan.Filter(
              type = FilterType.REGEX,
              pattern = ".*(CampaignController|RivalController[$]AdviceController)"))
  static class Reads {}

  private static final String PLAN = "{\"items\":[],\"night\":\"half\",\"timers\":\"sync\"}";

  static final String BODY =
      "{\"seed\":7,\"seasons\":["
          + String.join(",", Collections.nCopies(4, PLAN))
          + "],\"finale\":"
          + PLAN
          + "}";

  private static final String ROOT = "/api/v1/campaign/";

  private static final String WEATHER = ROOT + "weather?seed=7";

  private MockMvc mvc;

  @BeforeEach
  void setup(@Autowired WebApplicationContext context) {
    mvc = MockMvcBuilders.webAppContextSetup(context).build();
  }

  private ResultActions advice(String body) throws Exception {
    return mvc.perform(post(ROOT + "rivals/advice").contentType("application/json").content(body));
  }

  @Test
  void withoutBrokerOrStorage() throws Exception {
    mvc.perform(get(ROOT + "rules")).andExpect(jsonPath("$.version").value(RivalMatch.VERSION));
    var response =
        advice(BODY)
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.version").value(RivalMatch.VERSION))
            .andExpect(jsonPath("$.change.changes[0].when").value("FINALE"))
            .andReturn()
            .getResponse();
    assertEquals(
        198,
        RivalRepository.JSON.readTree(response.getContentAsString()).path("best").asInt(),
        "Best single change");
  }

  static String perfectFinale() {
    var finale =
        PLAN.replace("[]", "[\"CA\",\"CB\",\"BA\",\"BB\",\"TA\",\"TB\",\"WA\",\"WB\"]")
            .replace("half", "full");
    return BODY.replace(":7", ":45").replace("\"finale\":" + PLAN, "\"finale\":" + finale);
  }

  @Test
  void noSuggestionIsExplicitNull() throws Exception {
    var result =
        advice(perfectFinale())
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.best").value(0))
            .andReturn()
            .getResponse();
    Assertions.assertTrue(
        RivalRepository.JSON.readTree(result.getContentAsString()).path("change").isNull(),
        "Explicit null for a perfect finale");
  }

  @Test
  void invalid() throws Exception {
    for (var body :
        List.of(
            BODY.replace("\"seed\"", "\"extra\":1,\"seed\""),
            BODY.replace("[]", "[null]"),
            BODY.replace("[]", "[\"TA\",\"TB\"]"),
            BODY.replace(":7", ":0"))) {
      advice(body)
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.code").value("campaign-rival-invalid"));
    }
    var badSeed =
        mvc.perform(get(ROOT + "weather?seed=0"))
            .andExpect(status().isBadRequest())
            .andReturn()
            .getResponse();
    assertEquals(
        "campaign-plan-invalid",
        RivalRepository.JSON.readTree(badSeed.getContentAsString()).path("code").asString(),
        "Same error as finale");
  }

  @Test
  void busy(@Autowired RivalController.AdviceController controller) throws Exception {
    var slot =
        (Semaphore) Objects.requireNonNull(ReflectionTestUtils.getField(controller, "adviceSlot"));
    slot.acquire();
    try {
      advice(BODY.replace("half", "other"))
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.season").value("AUTUMN"));
      advice(BODY)
          .andExpect(status().isServiceUnavailable())
          .andExpect(header().string("Retry-After", "1"))
          .andExpect(jsonPath("$.code").value("campaign-advice-busy"));
      mvc.perform(get(WEATHER)).andExpect(status().isOk());
      var finale = mvc.perform(get(ROOT + "finales/half-sync?seed=7")).andReturn().getResponse();
      assertEquals(200, finale.getStatus(), "Finale still available");
    } finally {
      slot.release();
    }
  }

  @Test
  void matchesTrialOrder() throws Exception {
    var response =
        mvc.perform(get(WEATHER))
            .andExpect(status().isOk())
            .andExpect(header().string("Cache-Control", "no-cache"))
            .andExpect(header().exists("ETag"))
            .andExpect(jsonPath("$.version").value(RivalMatch.VERSION))
            .andExpect(jsonPath("$.temperatureC.length()").value(1000))
            .andExpect(jsonPath("$.sun.length()").value(1000))
            .andReturn()
            .getResponse();
    var weather = RivalRepository.JSON.readTree(response.getContentAsString());
    var means = List.of(6, -4, 14, 27);
    for (int i = 0; i < 1000; i++) {
      var day = List.of(Season.values()).get(i % 4).trial(7, i / 4 + 1, Campaign.RIVERSIDE);
      assertEquals(
          List.of(
              StrictMath.round((means.get(i % 4) + day.offsetK()) * 10) / 10.0,
              StrictMath.round(day.sun() * 100) / 100.0),
          List.of(
              weather.path("temperatureC").path(i).asDouble(),
              weather.path("sun").path(i).asDouble()),
          "Weather at index " + i);
    }
  }
}
