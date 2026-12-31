// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.rival.internal;

import io.kilovista.messaging.RivalMessages;
import java.time.Duration;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.apache.kafka.clients.admin.Admin;
import org.apache.kafka.common.KafkaException;
import org.apache.kafka.common.errors.GroupIdNotFoundException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.kafka.autoconfigure.KafkaProperties;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
final class RivalBroker implements AutoCloseable {
  private static final Logger LOGGER = LoggerFactory.getLogger(RivalBroker.class);

  private static final String GROUP = "rival-workers";

  private static final int TIMEOUT_MS = 1000;

  private final KafkaProperties properties;

  record Probe(boolean live, long completed) {
    private static final long MAX_AGE = Duration.ofSeconds(30).toNanos();

    boolean current(long now) {
      return live && now - completed < MAX_AGE;
    }
  }

  private volatile Probe latest = new Probe(false, 0);
  private boolean silent;
  private Optional<Admin> client = Optional.empty();

  RivalBroker(KafkaProperties properties) {
    this.properties = properties;
  }

  boolean available() {
    return latest.current(System.nanoTime());
  }

  // The scheduler owns the client. HTTP readers only observe the last completed probe.
  @Scheduled(fixedDelay = 10000)
  synchronized void refresh() {
    boolean live = RivalMessages.resolved(properties.getBootstrapServers()) && lookup();
    latest = new Probe(live, System.nanoTime());
  }

  private boolean lookup() {
    try {
      if (client.isEmpty()) {
        client = Optional.of(Admin.create(properties.buildAdminProperties()));
      }
      var groups = client.orElseThrow().describeConsumerGroups(List.of(GROUP)).all();
      var group = groups.get(TIMEOUT_MS, TimeUnit.MILLISECONDS).get(GROUP);
      report(true);
      return group != null && !group.members().isEmpty();
    } catch (InterruptedException interrupted) {
      Thread.currentThread().interrupt();
      return false;
    } catch (ExecutionException failed) {
      // A broker that has not met a worker yet answers that the group does not exist.
      report(failed.getCause() instanceof GroupIdNotFoundException);
      return false;
    } catch (KafkaException | TimeoutException unavailable) {
      close();
      report(false);
      return false;
    }
  }

  @Override
  public synchronized void close() {
    client.ifPresent(admin -> admin.close(Duration.ZERO));
    client = Optional.empty();
    latest = new Probe(false, System.nanoTime());
  }

  private void report(boolean answers) {
    if (!answers && !silent) {
      LOGGER.info("Rival broker does not answer, the rival is shown as unavailable");
    }
    silent = !answers;
  }
}
