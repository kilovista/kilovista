// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.rival.internal;

import com.kilovista.engine.RivalMatch.Work;
import java.time.Duration;
import org.apache.kafka.clients.ClientDnsLookup;
import org.apache.kafka.clients.ClientUtils;
import org.apache.kafka.common.config.ConfigException;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.kafka.autoconfigure.KafkaProperties;
import org.springframework.context.Lifecycle;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.config.KafkaListenerEndpointRegistry;
import org.springframework.kafka.support.KafkaHeaders;
import org.springframework.messaging.handler.annotation.Header;
import org.springframework.messaging.support.MessageBuilder;
import org.springframework.modulith.events.EventExternalizationConfiguration;
import org.springframework.modulith.events.IncompleteEventPublications;
import org.springframework.modulith.events.RoutingTarget;
import org.springframework.scheduling.annotation.EnableAsync;
import org.springframework.scheduling.annotation.Scheduled;

@Configuration(proxyBeanMethods = false)
@EnableAsync
record RivalMessaging(
    RivalCoordinator coordinator,
    JdbcTemplate jdbc,
    IncompleteEventPublications publications,
    KafkaProperties properties,
    KafkaListenerEndpointRegistry listeners) {
  static final int PARTITIONS = 4;

  // Modulith creates its listener factory before constructor injection works. Resolve runs lazily.
  @Bean
  static EventExternalizationConfiguration externalization(ObjectProvider<RivalRepository> runs) {
    return EventExternalizationConfiguration.externalizing()
        .selectByType(Work.class)
        .mapping(
            Work.class,
            work ->
                MessageBuilder.withPayload(RivalRepository.JSON.writeValueAsString(work))
                    .setHeader(KafkaHeaders.PARTITION, work.portion() % PARTITIONS)
                    .setHeader(RivalCoordinator.TRACE, runs.getObject().traceparent(work.id()))
                    .build())
        .route(Work.class, work -> RoutingTarget.forTarget("rival.portions").withoutKey())
        .build();
  }

  @KafkaListener(
      topics = {"rival.results", "rival.portions.dlt"},
      groupId = "rival-server")
  void receive(String payload, @Header(KafkaHeaders.RECEIVED_TOPIC) String topic) {
    coordinator.receive(payload, topic.endsWith(".dlt"));
  }

  @Scheduled(fixedDelay = 30000)
  void resend() {
    // The durable work table replaces an expired publication on the two-minute sweep.
    jdbc.update(
        """
        DELETE FROM event_publication WHERE event_type=? AND
        (publication_date < now()-interval '2 minutes' OR NOT EXISTS (
          SELECT FROM run_state WHERE terminal_at IS NULL
          AND run_id::text=serialized_event::json->>'id'))
        """,
        Work.class.getName());
    try {
      ClientUtils.parseAndValidateAddresses(
          properties.getBootstrapServers(), ClientDnsLookup.USE_ALL_DNS_IPS);
    } catch (ConfigException unresolved) {
      // Compose may start the broker later. Retry on the next sweep.
      return;
    }
    listeners.getListenerContainers().forEach(Lifecycle::start);
    publications.resubmitIncompletePublicationsOlderThan(Duration.ofSeconds(15));
  }
}
