// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.rival.internal;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicBoolean;
import org.apache.kafka.clients.ClientDnsLookup;
import org.apache.kafka.clients.ClientUtils;
import org.apache.kafka.clients.admin.Admin;
import org.apache.kafka.common.KafkaException;
import org.apache.kafka.common.errors.GroupIdNotFoundException;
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

  private boolean silent;

  private final AtomicBoolean unresolved = new AtomicBoolean();

  RivalBroker(KafkaProperties properties) {
    this.properties = properties;
  }

  // Takes no lock, so a run is never held up while another request waits for the broker.
  boolean resolved() {
    try {
      ClientUtils.parseAndValidateAddresses(
          properties.getBootstrapServers(), ClientDnsLookup.USE_ALL_DNS_IPS);
      unresolved.set(false);
      return true;
    } catch (KafkaException unavailable) {
      if (!unresolved.getAndSet(true)) {
        LOGGER.info("Rival broker unavailable, work remains queued");
      }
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
    try (var admin = Admin.create(properties.buildAdminProperties())) {
      var groups = admin.describeConsumerGroups(List.of(GROUP)).all();
      try {
        var group = groups.get(TIMEOUT_MS, TimeUnit.MILLISECONDS).get(GROUP);
        report(true);
        return group != null && !group.members().isEmpty();
      } catch (TimeoutException quiet) {
        // An ordinary close waits for the open call, which a silent broker may never finish.
        admin.close(Duration.ZERO);
        throw quiet;
      }
    } catch (InterruptedException interrupted) {
      Thread.currentThread().interrupt();
      return false;
    } catch (ExecutionException failed) {
      // A broker that has not met a worker yet answers that the group does not exist.
      report(failed.getCause() instanceof GroupIdNotFoundException);
      return false;
    } catch (KafkaException | TimeoutException unavailable) {
      report(false);
      return false;
    }
  }

  private void report(boolean answers) {
    if (!answers && !silent) {
      LOGGER.info("Rival broker does not answer, the rival is shown as unavailable");
    }
    silent = !answers;
  }
}
