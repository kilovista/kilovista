// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.rival.internal;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.sun.net.httpserver.HttpServer;
import io.opentelemetry.proto.collector.trace.v1.ExportTraceServiceRequest;
import io.opentelemetry.proto.common.v1.KeyValue;
import io.opentelemetry.proto.trace.v1.Span;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.stream.IntStream;

final class RivalTelemetry {
  private static final String TRACES = "/v1/traces";

  private final Map<Span, String> spans = new LinkedHashMap<>();

  private int count;

  private final HttpServer server;

  RivalTelemetry() throws IOException {
    server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
    server.createContext(
        "/",
        exchange -> {
          try (exchange) {
            receive(exchange.getRequestURI().getPath(), exchange.getRequestBody().readAllBytes());
            exchange.getResponseHeaders().set("Content-Type", "application/x-protobuf");
            exchange.sendResponseHeaders(200, -1);
          }
        });
    server.start();
  }

  String endpoint() {
    return "http://localhost:" + server.getAddress().getPort();
  }

  void stop() {
    server.stop(0);
  }

  synchronized int requests() {
    return count;
  }

  private synchronized void receive(String path, byte[] body) throws IOException {
    count++;
    if (TRACES.equals(path)) {
      for (var resource : ExportTraceServiceRequest.parseFrom(body).getResourceSpansList()) {
        var service = value(resource.getResource().getAttributesList(), "service.name");
        for (var scope : resource.getScopeSpansList()) {
          for (var span : scope.getSpansList()) {
            spans.put(span, service);
          }
        }
      }
    }
  }

  private static String value(List<KeyValue> attributes, String name) {
    return attributes.stream()
        .filter(a -> name.equals(a.getKey()))
        .findFirst()
        .orElseThrow(() -> new AssertionError(name + " missing from " + attributes))
        .getValue()
        .getStringValue();
  }

  synchronized void verify(String parent) {
    var submit =
        spans.keySet().stream()
            .filter(s -> "rival.submit".equals(s.getName()))
            .findFirst()
            .orElseThrow();
    var post =
        spans.keySet().stream()
            .filter(s -> s.getSpanId().equals(submit.getParentSpanId()))
            .findFirst()
            .orElseThrow();
    assertTrue(post.getParentSpanId().isEmpty(), "POST starts the trace");
    assertEquals("POST", value(post.getAttributesList(), "method"), "HTTP parent");
    assertEquals(RivalController.ROOT, value(post.getAttributesList(), "uri"), "Rival endpoint");
    assertEquals("kilovista", spans.get(submit), "Submit service");
    assertEquals(post.getTraceId(), submit.getTraceId(), "POST trace");
    var hex = HexFormat.of();
    var fields = parent.split("-", -1);
    assertEquals(hex.formatHex(submit.getTraceId().toByteArray()), fields[1], "Stored trace");
    assertEquals(hex.formatHex(submit.getSpanId().toByteArray()), fields[2], "Stored parent");
    var choices = new TreeSet<Integer>();
    var portions = new TreeMap<Integer, Set<Integer>>();
    for (var span : spans.keySet()) {
      var attributes = span.getAttributesList();
      boolean choice = span.getName().startsWith("choose after round ");
      boolean worker = span.getKind() == Span.SpanKind.SPAN_KIND_CONSUMER;
      if (!choice && !worker) {
        continue;
      }
      assertEquals(submit.getTraceId(), span.getTraceId(), span.getName());
      assertEquals(submit.getSpanId(), span.getParentSpanId(), span.getName());
      int round = Integer.parseInt(value(attributes, "rival.round"));
      if (choice) {
        assertEquals("kilovista", spans.get(span), "Choice service");
        assertEquals("choose after round " + round, span.getName(), "Choice span");
        choices.add(round);
      } else {
        assertEquals("rival-worker", spans.get(span), "Worker service");
        assertEquals("compute round " + round, span.getName(), "Portion span");
        assertTrue(Long.parseLong(value(attributes, "rival.waited.ms")) >= 0, "Kafka wait");
        portions
            .computeIfAbsent(round, ignored -> new TreeSet<>())
            .add(Integer.valueOf(value(attributes, "rival.portion")));
      }
    }
    assertEquals(List.of(1, 2, 3), List.copyOf(choices), "Choice rounds");
    assertEquals(choices, portions.keySet(), "Worker rounds");
    for (int round : choices) {
      assertEquals(
          IntStream.range(0, round == 1 ? 28 : 56).boxed().toList(),
          List.copyOf(portions.get(round)),
          "Portions in round " + round);
    }
  }
}
