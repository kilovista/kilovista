// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.simulation.internal;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.Objects;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

class CaseHttpTest {
  @Test
  void servesReplaysAndRevalidatesWithoutStorage() throws Exception {
    var mvc = MockMvcBuilders.standaloneSetup(new CaseController()).build();
    var root = "/api/v1/cases";
    mvc.perform(get(root))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.length()").value(5))
        .andExpect(jsonPath("$[0]").value("eight-cars"))
        .andExpect(header().exists("ETag"));
    var path = root + "/eight-cars";
    var response =
        mvc.perform(get(path))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.choices.length()").value(40))
            .andExpect(jsonPath("$.choices[24].scores[1].cause.subject").value(6))
            .andExpect(jsonPath("$.choices[24].series.loadW.length()").value(56))
            .andReturn()
            .getResponse();
    assertEquals("no-cache", response.getHeader("Cache-Control"), "Revalidate the replay");
    var tag = Objects.requireNonNull(response.getHeader("ETag"));
    mvc.perform(get(path).header("If-None-Match", tag)).andExpect(status().isNotModified());
    mvc.perform(get(root + "/unknown"))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.code").value("case-not-found"));
  }
}
