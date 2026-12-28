// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.rival.internal;

import static org.junit.jupiter.api.Assertions.assertFalse;

import java.io.IOException;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.boot.kafka.autoconfigure.KafkaProperties;

@Timeout(10)
class RivalBrokerTest {
  private static RivalBroker at(int port) {
    var properties = new KafkaProperties();
    properties.setBootstrapServers(List.of("127.0.0.1:" + port));
    return new RivalBroker(properties);
  }

  @Test
  void reportsStoppedBrokerQuickly() throws IOException {
    int port;
    try (var socket = new ServerSocket(0, 1, InetAddress.getLoopbackAddress())) {
      port = socket.getLocalPort();
    }
    assertFalse(at(port).available(), "Stopped broker");
  }

  @Test
  void reportsSilentBrokerQuickly() throws IOException {
    try (var socket = new ServerSocket(0, 50, InetAddress.getLoopbackAddress())) {
      assertFalse(at(socket.getLocalPort()).available(), "Silent broker");
    }
  }
}
