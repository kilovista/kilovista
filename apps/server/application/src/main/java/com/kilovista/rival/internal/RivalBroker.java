// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.rival.internal;

import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.apache.kafka.clients.ClientDnsLookup;
import org.apache.kafka.clients.ClientUtils;
import org.apache.kafka.clients.admin.Admin;
import org.apache.kafka.clients.admin.AdminClientConfig;
import org.apache.kafka.common.KafkaException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.kafka.autoconfigure.KafkaProperties;
import org.springframework.stereotype.Component;

@Component
final class RivalBroker {
  private static final Logger LOGGER = LoggerFactory.getLogger(RivalBroker.class);

  private static final String GROUP = "rival-workers";

  private static final int TIMEOUT_MS = 1000;

  private static final Duration RECHECK = Duration.ofSeconds(10);

  private final KafkaProperties properties;

  // Every caller shares the last answer, so requests do not each ask the broker.
  private boolean live;

  private Instant recheckAt = Instant.MIN;

  private boolean offline;

  RivalBroker(KafkaProperties properties) {
    this.properties = properties;
  }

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
      LOGGER.info("Rival broker unavailable, work remains queued");
      return false;
    }
  }

  synchronized boolean available() {
    if (Instant.now().isAfter(recheckAt)) {
      live = lookup();
      recheckAt = Instant.now().plus(RECHECK);
    }
    return live;
  }

  private boolean lookup() {
    // Closing the client waits for its open calls, a minute each unless they are limited here.
    var settings = new HashMap<>(properties.buildAdminProperties());
    settings.put(AdminClientConfig.REQUEST_TIMEOUT_MS_CONFIG, TIMEOUT_MS);
    settings.put(AdminClientConfig.DEFAULT_API_TIMEOUT_MS_CONFIG, TIMEOUT_MS);
    try (var admin = Admin.create(settings)) {
      var group =
          admin
              .describeConsumerGroups(List.of(GROUP))
              .all()
              .get(TIMEOUT_MS, TimeUnit.MILLISECONDS)
              .get(GROUP);
      return group != null && !group.members().isEmpty();

    } catch (InterruptedException interrupted) {
      Thread.currentThread().interrupt();
      return false;
    } catch (KafkaException | ExecutionException | TimeoutException unavailable) {
      return false;
    }
  }
}
