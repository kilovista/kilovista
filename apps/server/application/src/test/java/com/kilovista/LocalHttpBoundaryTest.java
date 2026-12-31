// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.springframework.http.HttpHeaders.ACCEPT;

import jakarta.servlet.http.HttpServletRequest;
import java.net.URI;
import java.util.Collections;
import java.util.List;
import java.util.Objects;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

@SpringJUnitConfig(LocalHttpBoundary.class)
@TestPropertySource("classpath:application.properties")
class LocalHttpBoundaryTest {
  @Autowired private LocalHttpBoundary boundary;

  @ParameterizedTest
  @ValueSource(
      strings = {
        "http://localhost",
        "http://LOCALHOST",
        "http://127.0.0.1:8080",
        "http://[::1]:8080"
      })
  void startsLocalTracesAndPreservesApplicationHeaders(String host) throws Exception {
    var request = new MockHttpServletRequest();
    request.setServerName(URI.create(host).getHost());
    request.addHeader("TraceParent", "external");
    request.addHeader("tracestate", "state");
    request.addHeader("X-B3-Sampled", "0");
    request.addHeader("baggage", "value");
    request.addHeader(ACCEPT, "application/json");
    var chain = new MockFilterChain();
    boundary.doFilter(request, new MockHttpServletResponse(), chain);
    var filtered = (HttpServletRequest) Objects.requireNonNull(chain.getRequest());
    assertAll(
        () ->
            assertEquals(
                List.of(ACCEPT), Collections.list(filtered.getHeaderNames()), "Context removed"),
        () -> assertNull(filtered.getHeader("traceparent"), "Local root"),
        () -> assertFalse(filtered.getHeaders("baggage").hasMoreElements(), "Baggage removed"),
        () -> assertEquals("application/json", filtered.getHeader(ACCEPT), "Content negotiation"),
        () ->
            assertEquals(
                "application/json", filtered.getHeaders(ACCEPT).nextElement(), "Header list"));
  }

  @ParameterizedTest
  @ValueSource(strings = {"unknown.invalid", "localhost.example", "127.0.0.1.example"})
  void rejectsUnrecognizedHostsOnTheDirectPort(String host) throws Exception {
    var request = new MockHttpServletRequest();
    request.setServerName(host);
    var response = new MockHttpServletResponse();
    var chain = new MockFilterChain();
    boundary.doFilter(request, response, chain);
    assertAll(
        () -> assertEquals(421, response.getStatus(), "Unrecognized host"),
        () -> assertNull(chain.getRequest(), "Request stopped before reaching the controller"));
  }
}
