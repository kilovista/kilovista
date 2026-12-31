// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.rival.internal;

import com.kilovista.rival.internal.RivalRepository.Dispatch;
import io.kilovista.messaging.RivalMessages;
import java.time.Duration;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.springframework.boot.kafka.autoconfigure.KafkaProperties;
import org.springframework.context.Lifecycle;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.config.KafkaListenerEndpointRegistry;
import org.springframework.modulith.events.IncompleteEventPublications;
import org.springframework.modulith.events.ResubmissionOptions;
import org.springframework.scheduling.annotation.EnableAsync;
import org.springframework.scheduling.annotation.Scheduled;

@Configuration(proxyBeanMethods = false)
@EnableAsync
class RivalMessaging {
  private static final ResubmissionOptions REDELIVERY =
      ResubmissionOptions.defaults()
          .withBatchSize(16)
          .withMaxInFlight(4)
          .withMinAge(Duration.ofSeconds(30))
          .withFilter(publication -> publication.getEvent() instanceof Dispatch);

  private final RivalCoordinator coordinator;
  private final RivalRepository runs;
  private final IncompleteEventPublications publications;
  private final KafkaProperties properties;
  private final KafkaListenerEndpointRegistry listeners;

  RivalMessaging(
      RivalCoordinator coordinator,
      RivalRepository runs,
      IncompleteEventPublications publications,
      KafkaProperties properties,
      KafkaListenerEndpointRegistry listeners) {
    this.coordinator = coordinator;
    this.runs = runs;
    this.publications = publications;
    this.properties = properties;
    this.listeners = listeners;
  }

  @KafkaListener(
      topics = {RivalMessages.RESULTS, RivalMessages.FAILED},
      groupId = "rival-server")
  void receive(ConsumerRecord<String, String> record) {
    var payload = record.value();
    int attempt = RivalMessages.attempt(record.headers());
    if (payload == null
        || attempt < 0
        || !coordinator.receive(payload, RivalMessages.FAILED.equals(record.topic()), attempt)) {
      throw new RivalFailures.InvalidOutcome();
    }
  }

  @Scheduled(fixedDelay = 10000)
  void resend() {
    if (RivalMessages.resolved(properties.getBootstrapServers())) {
      listeners.getListenerContainers().forEach(Lifecycle::start);
      publications.resubmitIncompletePublications(REDELIVERY);
    } else {
      // Even during a long outage, let the registry retire cancelled or expired publications.
      var pending = runs.waiting();
      publications.resubmitIncompletePublications(
          REDELIVERY.withFilter(
              publication ->
                  publication.getEvent() instanceof Dispatch batch && !pending.contains(batch)));
    }
  }
}
