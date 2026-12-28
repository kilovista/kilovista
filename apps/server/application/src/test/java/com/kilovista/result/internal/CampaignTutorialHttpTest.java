// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.result.internal;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

class CampaignTutorialHttpTest {
  @Test
  void servesPlansAndRulesWithoutStorage() throws Exception {
    var mvc = MockMvcBuilders.standaloneSetup(new CampaignController()).build();
    var rules =
        mvc.perform(get(CampaignController.ROOT + "/rules"))
            .andExpect(status().isOk())
            .andExpect(header().exists(org.springframework.http.HttpHeaders.ETAG))
            .andReturn()
            .getResponse();
    assertEquals(
        "no-cache",
        rules.getHeader(org.springframework.http.HttpHeaders.CACHE_CONTROL),
        "Rules must revalidate");
    mvc.perform(get(CampaignController.ROOT + "/plans/AUTUMN-half-spread-CA-BB"))
        .andExpect(status().isOk())
        .andExpect(header().exists(org.springframework.http.HttpHeaders.ETAG));
    mvc.perform(get(CampaignController.ROOT + "/plans/AUTUMN-half-sync-BA"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.days.length()").value(4))
        .andExpect(jsonPath("$.hardDay.weather").value("sunny-long-trips"))
        .andExpect(jsonPath("$.hardDay.risk").value("EDGE"))
        .andExpect(jsonPath("$.hardDay.site").value("B"))
        .andExpect(jsonPath("$.hardDay.step").value(40))
        .andExpect(jsonPath("$.hardDay.late").value(true))
        .andExpect(jsonPath("$.hardDay.sites.length()").value(4))
        .andExpect(jsonPath("$.hardDay.sites.B.readings.length()").value(96))
        .andExpect(jsonPath("$.hardDay.sites.B.peak").isNumber())
        .andExpect(jsonPath("$.hardDay.sites.B.step").value(40))
        .andExpect(jsonPath("$.hardDay.sites.B.risk").value("EDGE"));
    mvc.perform(get(CampaignController.ROOT + "/plans/invalid"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("campaign-plan-invalid"));
  }

  @Test
  void servesAllStartsWithoutStorageAndRevalidatesTheNight() throws Exception {
    var mvc = MockMvcBuilders.standaloneSetup(new CampaignController()).build();
    var path = CampaignController.ROOT + "/tutorial";
    var result =
        mvc.perform(get(path))
            .andExpect(status().isOk())
            .andExpect(header().string("Cache-Control", "no-cache"))
            .andExpect(header().exists(org.springframework.http.HttpHeaders.ETAG))
            .andExpect(jsonPath("$.houseIndex").value(22))
            .andExpect(jsonPath("$.choices.length()").value(11))
            .andExpect(jsonPath("$.choices[0].houseW.length()").value(96))
            .andExpect(jsonPath("$.choices[0].carW.length()").value(96))
            .andExpect(jsonPath("$.choices[0].carEnergyWh.length()").value(96))
            .andExpect(jsonPath("$.choices[3].limitStar").value(false))
            .andExpect(jsonPath("$.choices[3].billStar").value(true))
            .andExpect(jsonPath("$.choices[4].billStar").value(true))
            .andExpect(jsonPath("$.choices[9].billStar").value(false))
            .andExpect(jsonPath("$.choices[5].billStar").value(true))
            .andExpect(jsonPath("$.choices[10].carStar").value(false))
            .andReturn();
    var tag =
        java.util.Objects.requireNonNull(
            result.getResponse().getHeader(org.springframework.http.HttpHeaders.ETAG));
    var cached = mvc.perform(get(path).header("If-None-Match", tag)).andReturn().getResponse();
    assertEquals(304, cached.getStatus(), "Matching ETag revalidates the night");
  }
}
