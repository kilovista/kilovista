// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.rival.internal;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.asyncDispatch;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;
import org.jspecify.annotations.Nullable;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.RequestBuilder;
import org.springframework.web.servlet.HandlerMapping;

final class ContractResponses {
  private record Response(
      String route, int status, @Nullable String type, String body, Map<String, String> headers) {}

  private final List<Response> responses = new ArrayList<>();

  private final MockMvc mvc;

  ContractResponses(MockMvc mvc) {
    this.mvc = mvc;
  }

  void verifyCoverage(Path temp, List<String> routes) throws Exception {
    verify(temp, Map.of("routes", routes, "responses", responses));
  }

  void verifyResponses(Path temp) throws Exception {
    verify(temp, responses);
  }

  private static void verify(Path temp, Object input) throws Exception {
    var script = Path.of("../../../tools/openapi/check-responses.mjs");
    var batch = temp.resolve("responses.json").toFile();
    RivalRepository.JSON.writeValue(batch, input);
    var process =
        new ProcessBuilder("node", script.toString())
            .redirectInput(batch)
            .redirectErrorStream(true)
            .start();
    try (var output = process.inputReader()) {
      var message = output.lines().collect(Collectors.joining("\n"));
      assertEquals(0, process.waitFor(), message);
    }
  }

  MockHttpServletResponse capture(RequestBuilder request) throws Exception {
    var result = mvc.perform(request).andReturn();
    var http = result.getRequest();
    var route =
        http.getMethod() + " " + http.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE);
    if (http.isAsyncStarted()) {
      result = mvc.perform(asyncDispatch(result)).andReturn();
    }
    var response = result.getResponse();
    var headers =
        response.getHeaderNames().stream()
            .collect(
                Collectors.toMap(
                    name -> name, name -> Objects.requireNonNull(response.getHeader(name))));
    responses.add(
        new Response(
            route,
            response.getStatus(),
            response.getContentType(),
            response.getContentAsString(),
            headers));
    return response;
  }
}
