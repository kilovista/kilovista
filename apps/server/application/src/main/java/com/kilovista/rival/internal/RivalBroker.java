// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.rival.internal;

import java.time.Instant;
import java.util.List;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.apache.kafka.clients.ClientDnsLookup;
import org.apache.kafka.clients.ClientUtils;
import org.apache.kafka.clients.admin.Admin;
import org.apache.kafka.common.KafkaException;
import org.springframework.boot.kafka.autoconfigure.KafkaProperties;
import org.springframework.stereotype.Component;

@Component
final class RivalBroker {
  private static final String GROUP = "rival-workers";

  private final KafkaProperties properties;

  private Instant expires = Instant.MIN;

  private boolean live;

  RivalBroker(KafkaProperties properties) {
    this.properties = properties;
  }

  private boolean offline;

  synchronized boolean resolved() {
    try {
      ClientUtils.parseAndValidateAddresses(
          properties.getBootstrapServers(), ClientDnsLookup.USE_ALL_DNS_IPS);
      offline = false;
      return true;
    } catch (KafkaException unavailable) {
      if (offline) {
        return false;
      }
      offline = true;
      org.slf4j.LoggerFactory.getLogger(RivalBroker.class)
          .info("Rival broker unavailable, work remains queued");
      return false;
    }
  }

  synchronized boolean available() {
    if (Instant.now().isAfter(expires)) {
      live = lookup();
      expires = Instant.now().plusSeconds(10);
    }
    return live;
  }

  private boolean lookup() {
    try (var admin = Admin.create(properties.buildAdminProperties())) {
      var group =
          admin.describeConsumerGroups(List.of(GROUP)).all().get(1, TimeUnit.SECONDS).get(GROUP);
      return group != null && !group.members().isEmpty();

    } catch (InterruptedException interrupted) {
      Thread.currentThread().interrupt();
      return false;
    } catch (KafkaException | ExecutionException | TimeoutException unavailable) {
      return false;
    }
  }
}
