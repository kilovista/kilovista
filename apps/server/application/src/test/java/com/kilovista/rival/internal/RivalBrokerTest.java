// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.rival.internal;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.kafka.autoconfigure.KafkaProperties;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;

@Timeout(10)
@ExtendWith(OutputCaptureExtension.class)
class RivalBrokerTest {
  private static RivalBroker at(int port) {
    var properties = new KafkaProperties();
    properties.setBootstrapServers(List.of("127.0.0.1:" + port));
    return new RivalBroker(properties);
  }

  @Test
  void aDelayedProbeCannotKeepAvailabilityTrueIndefinitely() {
    var probe = new RivalBroker.Probe(true, 1);
    long boundary = 1 + Duration.ofSeconds(30).toNanos();
    assertAll(
        () -> assertTrue(probe.current(boundary - 1), "Last usable instant"),
        () -> assertFalse(probe.current(boundary), "A stale probe hides the rival"),
        () -> assertFalse(new RivalBroker.Probe(false, 1).current(1), "Recent offline probe"));
  }

  @Test
  void reportsStoppedBrokerQuickly() throws IOException {
    int port;
    try (var socket = new ServerSocket(0, 1, InetAddress.getLoopbackAddress())) {
      port = socket.getLocalPort();
    }
    try (var broker = at(port)) {
      broker.refresh();
      assertFalse(broker.available(), "Stopped broker");
    }
  }

  @Test
  void reportsSilentBrokerQuickly() throws IOException {
    try (var socket = new ServerSocket(0, 50, InetAddress.getLoopbackAddress());
        var broker = at(socket.getLocalPort())) {
      broker.refresh();
      assertFalse(broker.available(), "Silent broker");
    }
  }

  @Test
  void logsSilentBroker(CapturedOutput output) throws IOException {
    try (var socket = new ServerSocket(0, 50, InetAddress.getLoopbackAddress());
        var broker = at(socket.getLocalPort())) {
      broker.refresh();
    }
    assertTrue(output.getOut().contains("Rival broker does not answer"), "Logged silence");
  }

  @Test
  void readsAvailabilityWhileTheProbeWaitsForTheBroker() throws IOException {
    try (var socket = new ServerSocket(0, 50, InetAddress.getLoopbackAddress());
        var broker = at(socket.getLocalPort())) {
      var waiting = CompletableFuture.runAsync(broker::refresh);
      socket.accept().close();
      assertTrue(!broker.available() && !waiting.isDone(), "Availability did not wait");
      waiting.join();
    }
  }
}
