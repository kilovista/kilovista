// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.rival.internal;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.kilovista.engine.RivalMatch;
import com.kilovista.engine.WorldCases;
import com.kilovista.result.api.JobProgress;
import com.kilovista.result.internal.ContractProgress;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.Semaphore;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Controller;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.junit.jupiter.web.SpringJUnitWebConfig;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

@ActiveProfiles("contract")
@SpringJUnitWebConfig(OpenApiContractTest.Controllers.class)
class OpenApiContractTest {
  private static final UUID ID = UUID.fromString("018f7e2a-4b1c-7abc-8def-0123456789ab");

  private static final UUID UNKNOWN = UUID.fromString("018f7e2a-4b1c-7abc-8def-0123456789ac");

  private static final String ROOT = "/api/v1/campaign/";

  private static final String RIVALS = RivalController.ROOT;

  @Configuration(proxyBeanMethods = false)
  @Profile("contract")
  @EnableWebMvc
  @ComponentScan(
      basePackages = "com.kilovista",
      useDefaultFilters = false,
      includeFilters = @ComponentScan.Filter(Controller.class))
  static class Controllers {
    @Bean
    JobProgress results() {
      return ContractProgress.completed(ID);
    }

    @Bean
    RivalCoordinator runs() {
      var runs = mock(RivalCoordinator.class);
      when(runs.submit(eq("new"), any())).thenReturn(ID);
      when(runs.submit(eq("full"), any())).thenThrow(new RivalCapacity.Full());
      when(runs.submit(eq("used"), any())).thenThrow(new RivalCoordinator.Conflict());
      when(runs.get(UNKNOWN)).thenThrow(new RivalCoordinator.Missing());
      when(runs.cancel(UNKNOWN)).thenThrow(new RivalCoordinator.Missing());
      when(runs.get(ID)).thenReturn(state("running"));
      when(runs.cancel(ID)).thenReturn(state("cancelled"));
      return runs;
    }

    private static RivalRepository.State state(String status) {
      return new RivalRepository.State(
          ID, status, 1, 1, 1, 0, 0, 0, 1, RivalMatch.VERSION, null, null);
    }
  }

  private ContractResponses contract;

  @BeforeEach
  void setup(@Autowired WebApplicationContext context) {
    contract = new ContractResponses(MockMvcBuilders.webAppContextSetup(context).build());
  }

  @Test
  void everyRouteAndStatus(@Autowired WebApplicationContext context, @TempDir Path temp)
      throws Exception {
    reads();
    rivalResponses(context.getBean(RivalController.AdviceController.class));
    var routes = routes(context.getBean(RequestMappingHandlerMapping.class));
    contract.verifyCoverage(temp, routes);
  }

  private static List<String> routes(RequestMappingHandlerMapping handlers) {
    var routes = new ArrayList<String>();
    for (var mapping : handlers.getHandlerMethods().keySet()) {
      var methods = mapping.getMethodsCondition().getMethods();
      for (var path : mapping.getPatternValues()) {
        if (methods.isEmpty()) {
          routes.add("* " + path);
        }
        methods.forEach(method -> routes.add(method + " " + path));
      }
    }
    return routes;
  }

  private void reads() throws Exception {
    for (var id : WorldCases.IDS) {
      assertEquals(200, contract.capture(get("/api/v1/cases/" + id)).getStatus(), id);
    }
    contract.capture(get("/api/v1/cases/missing"));
    var finale = ROOT + "finales/half-sync-CA-CB-BA-BB-BS";
    for (var path :
        List.of(
            "/api/v1/cases",
            "/api/v1/cases/" + WorldCases.IDS.get(0),
            ROOT + "tutorial",
            ROOT + "rules",
            ROOT + "weather?seed=7",
            ROOT + "plans/WINTER-half-sync-CA-BA-BB",
            finale + "?seed=1",
            finale + "/forecast",
            finale + "/days/2?seed=1",
            "/api/v1/world/days/55-staggered-25")) {
      var tag = Objects.requireNonNull(contract.capture(get(path)).getHeader("ETag"));
      contract.capture(get(path).header("If-None-Match", tag));
    }
    contract.capture(get(ROOT + "plans/AUTUMN-half-sync"));
    contract.capture(get(finale + "/days/1?seed=1"));
    for (var path :
        List.of(
            ROOT + "weather",
            ROOT + "weather?seed=0",
            ROOT + "plans/bad",
            ROOT + "finales/bad/forecast",
            finale,
            finale + "?seed=0",
            finale + "/days/1",
            finale + "/days/bad?seed=1",
            "/api/v1/world/days/bad")) {
      contract.capture(get(path));
    }
  }

  private void rivalResponses(RivalController.AdviceController advice) throws Exception {
    var body = AdviceHttpTest.BODY;
    var json = "application/json";
    var path = RIVALS + "/advice";
    contract.capture(get(RIVALS + "/availability"));
    for (var game : List.of(body, AdviceHttpTest.perfectFinale())) {
      var response = contract.capture(post(path).contentType(json).content(game));
      assertEquals(200, response.getStatus(), "Advice");
      var change = RivalRepository.JSON.readTree(response.getContentAsString()).required("change");
      assertEquals(!game.equals(body), change.isNull(), "Advice for the perfect finale");
    }
    contract.capture(post(path).contentType(json).content("{}"));
    var slot =
        (Semaphore) Objects.requireNonNull(ReflectionTestUtils.getField(advice, "adviceSlot"));
    slot.acquire();
    try {
      contract.capture(post(path).contentType(json).content(body));
    } finally {
      slot.release();
    }
    for (var key : List.of("new", "used", "full")) {
      contract.capture(post(RIVALS).header("Idempotency-Key", key).contentType(json).content(body));
    }
    contract.capture(post(RIVALS).contentType(json).content("{}"));
    for (var id : List.of(ID.toString(), UNKNOWN.toString(), "bad", "1-1-1-1-1")) {
      var run = RIVALS + "/" + id;
      contract.capture(get(run));
      contract.capture(get(run + "/progress").accept("text/event-stream"));
      contract.capture(post(run + "/cancel"));
      contract.capture(delete(run));
    }
    var progress = RIVALS + "/" + ID + "/progress";
    var header = "Last-Event-ID";
    assertEquals(
        200, contract.capture(get(progress).header(header, UNKNOWN + ":1")).getStatus(), "Reset");
    for (var cursor :
        List.of(
            "bad",
            ID.toString().toUpperCase(Locale.ROOT) + ":1",
            "018f7e2a-4b1c-4abc-8def-0123456789ab:1")) {
      assertEquals(
          400,
          contract
              .capture(get(progress).accept("text/event-stream").header(header, cursor))
              .getStatus(),
          cursor);
    }
  }
}
