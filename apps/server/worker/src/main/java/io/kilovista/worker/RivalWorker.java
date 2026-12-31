// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package io.kilovista.worker;

import com.kilovista.engine.RivalMatch.Work;
import io.kilovista.messaging.RivalMessages;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import io.micrometer.observation.Observation;
import io.micrometer.observation.ObservationRegistry;
import java.util.Objects;
import java.util.concurrent.TimeUnit;
import org.apache.kafka.common.TopicPartition;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.kafka.autoconfigure.KafkaProperties;
import org.springframework.context.Lifecycle;
import org.springframework.context.annotation.Bean;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.config.KafkaListenerEndpointRegistry;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.listener.DeadLetterPublishingRecoverer;
import org.springframework.kafka.listener.DefaultErrorHandler;
import org.springframework.kafka.support.KafkaHeaders;
import org.springframework.kafka.support.micrometer.KafkaListenerObservation;
import org.springframework.kafka.support.micrometer.KafkaRecordReceiverContext;
import org.springframework.messaging.handler.annotation.Header;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.util.backoff.FixedBackOff;
import tools.jackson.core.JacksonException;

@SpringBootApplication(proxyBeanMethods = false)
@EnableScheduling
public final class RivalWorker {
  private final KafkaTemplate<String, String> kafka;
  private final KafkaProperties properties;
  private final KafkaListenerEndpointRegistry listeners;
  private final ObservationRegistry observations;
  private final Timer queueDelay;

  RivalWorker(
      KafkaTemplate<String, String> kafka,
      KafkaProperties properties,
      KafkaListenerEndpointRegistry listeners,
      ObservationRegistry observations,
      MeterRegistry metrics) {
    this.kafka = kafka;
    this.properties = properties;
    this.listeners = listeners;
    this.observations = observations;
    this.queueDelay = metrics.timer("rival.queue.delay");
  }

  @Scheduled(fixedDelay = 10000)
  void connect() {
    if (RivalMessages.resolved(properties.getBootstrapServers())) {
      listeners.getListenerContainers().forEach(Lifecycle::start);
    }
  }

  public static void main(String[] args) {
    SpringApplication.run(RivalWorker.class, args);
  }

  @KafkaListener(
      topics = RivalMessages.WORK,
      groupId = "rival-workers",
      concurrency = "${kilovista.worker.concurrency:4}")
  public void compute(String message, @Header(KafkaHeaders.RECEIVED_TIMESTAMP) long timestamp) {
    // Broker timestamps measure queue delay. The coordinator decides which attempts are current.
    long waited = timestamp < 0 ? 0 : Math.max(0, System.currentTimeMillis() - timestamp);
    queueDelay.record(waited, TimeUnit.MILLISECONDS);
    var work = RivalMessages.JSON.readValue(message, Work.class);
    Objects.requireNonNullElse(observations.getCurrentObservation(), Observation.NOOP)
        .contextualName("compute round " + work.round())
        .highCardinalityKeyValue("rival.round", Integer.toString(work.round()))
        .highCardinalityKeyValue("rival.portion", Integer.toString(work.portion()))
        .highCardinalityKeyValue("rival.waited.ms", Long.toString(waited));
    kafka
        .send(RivalMessages.RESULTS, RivalMessages.JSON.writeValueAsString(work.run()))
        .orTimeout(25, TimeUnit.SECONDS)
        .join();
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
    var dead =
        new DeadLetterPublishingRecoverer(
            kafka, (record, error) -> new TopicPartition(RivalMessages.FAILED, -1));
    dead.setFailIfSendResultIsError(true);
    var handler = new DefaultErrorHandler(dead, new FixedBackOff(250, 2));
    handler.addNotRetryableExceptions(JacksonException.class, IllegalArgumentException.class);
    return handler;
  }
}
