// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package io.kilovista.worker;

import com.kilovista.engine.RivalMatch.Work;
import io.micrometer.observation.Observation;
import io.micrometer.observation.ObservationRegistry;
import java.time.Duration;
import java.util.Objects;
import org.apache.kafka.clients.ClientDnsLookup;
import org.apache.kafka.clients.ClientUtils;
import org.apache.kafka.common.config.ConfigException;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.kafka.autoconfigure.KafkaProperties;
import org.springframework.context.Lifecycle;
import org.springframework.context.annotation.Bean;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.config.KafkaListenerEndpointRegistry;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.listener.DefaultErrorHandler;
import org.springframework.kafka.support.KafkaHeaders;
import org.springframework.kafka.support.micrometer.KafkaListenerObservation;
import org.springframework.kafka.support.micrometer.KafkaRecordReceiverContext;
import org.springframework.messaging.handler.annotation.Header;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.util.backoff.FixedBackOff;
import tools.jackson.databind.json.JsonMapper;

@SpringBootApplication(proxyBeanMethods = false)
@EnableScheduling
public record RivalWorker(
    KafkaTemplate<String, String> kafka,
    KafkaProperties properties,
    KafkaListenerEndpointRegistry listeners,
    ObservationRegistry observations) {
  private static final JsonMapper JSON = new JsonMapper();

  @Scheduled(fixedDelay = 10000)
  void connect() {
    try {
      ClientUtils.parseAndValidateAddresses(
          properties.getBootstrapServers(), ClientDnsLookup.USE_ALL_DNS_IPS);
    } catch (ConfigException unresolved) {
      // Compose may start the broker later. Retry on the next sweep.
      return;
    }
    listeners.getListenerContainers().forEach(Lifecycle::start);
  }

  public static void main(String[] args) {
    SpringApplication.run(RivalWorker.class, args);
  }

  @KafkaListener(topics = "rival.portions", groupId = "rival-workers", concurrency = "4")
  public void compute(String message, @Header(KafkaHeaders.RECEIVED_TIMESTAMP) long timestamp) {
    // Match the server's two-minute reissue interval in RivalRepository.recover().
    long waited = System.currentTimeMillis() - timestamp;
    if (waited > Duration.ofMinutes(2).toMillis()) {
      return;
    }
    var work = JSON.readValue(message, Work.class);
    Objects.requireNonNullElse(observations.getCurrentObservation(), Observation.NOOP)
        .contextualName("compute round " + work.round())
        .highCardinalityKeyValue("rival.round", Integer.toString(work.round()))
        .highCardinalityKeyValue("rival.portion", Integer.toString(work.portion()))
        .highCardinalityKeyValue("rival.waited.ms", Long.toString(waited));
    kafka.send("rival.results", JSON.writeValueAsString(work.run())).join();
  }

  // Micrometer asks Kafka for the name again at stop, after compute has named the span.
  @Bean
  static KafkaListenerObservation.DefaultKafkaListenerObservationConvention portionNames() {
    return new KafkaListenerObservation.DefaultKafkaListenerObservationConvention() {
      @Override
      public String getContextualName(KafkaRecordReceiverContext context) {
        return Objects.requireNonNullElse(
            context.getContextualName(), super.getContextualName(context));
      }
    };
  }

  @Bean
  DefaultErrorHandler retries() {
    var handler =
        new DefaultErrorHandler(
            (record, error) -> kafka.send("rival.portions.dlt", (String) record.value()).join(),
            new FixedBackOff(250, 2));
    handler.defaultFalse(true);
    handler.addRetryableExceptions(Exception.class);
    return handler;
  }
}
