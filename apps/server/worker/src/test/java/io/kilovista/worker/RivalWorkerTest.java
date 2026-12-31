// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package io.kilovista.worker;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import io.micrometer.observation.ObservationRegistry;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.boot.kafka.autoconfigure.KafkaProperties;
import org.springframework.kafka.config.KafkaListenerEndpointRegistry;
import org.springframework.kafka.core.DefaultKafkaProducerFactory;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.listener.MessageListenerContainer;
import org.springframework.kafka.support.SendResult;
import tools.jackson.core.JacksonException;

class RivalWorkerTest {
  private final SimpleMeterRegistry metrics = new SimpleMeterRegistry();

  @Test
  void roundNamesKeepTheListenerMetric() {
    assertEquals("spring.kafka.listener", RivalWorker.portionNames().getName(), "Listener timer");
  }

  @Test
  void runtimeExcludesWebAndJdbc() {
    for (var type :
        List.of(
            "org.springframework.web.client.RestClient",
            "jakarta.servlet.Servlet",
            "org.springframework.jdbc.core.JdbcTemplate",
            "org.postgresql.Driver")) {
      assertThrows(ClassNotFoundException.class, () -> Class.forName(type), type);
    }
  }

  @Test
  void startsListenersOnlyAfterBootstrapAddressesBecomeAvailable() {
    var properties = new KafkaProperties();
    var probes = new ArrayList<List<String>>();
    var listeners =
        new KafkaListenerEndpointRegistry() {
          @Override
          public Collection<MessageListenerContainer> getListenerContainers() {
            probes.add(properties.getBootstrapServers());
            return List.of();
          }
        };
    var kafka = new KafkaTemplate<String, String>(new DefaultKafkaProducerFactory<>(Map.of()));
    var worker = new RivalWorker(kafka, properties, listeners, ObservationRegistry.NOOP, metrics);
    properties.setBootstrapServers(List.of());
    worker.connect();
    var local = List.of("127.0.0.1:9092");
    properties.setBootstrapServers(local);
    worker.connect();
    assertEquals(List.of(local), probes, "Only the second probe can start listeners");
  }

  @Test
  void startsWithoutWebOrDatabase() {
    Assertions.assertDoesNotThrow(
        () ->
            RivalWorker.main(
                new String[] {
                  "--spring.kafka.bootstrap-servers=missing.invalid:9092",
                  "--spring.main.register-shutdown-hook=false"
                }));
  }

  @Test
  @SuppressWarnings("PMD.UnitTestContainsTooManyAsserts")
  void propagatesRejectedAcknowledgement() {
    var acknowledged = new AtomicBoolean();
    var kafka =
        new KafkaTemplate<String, String>(new DefaultKafkaProducerFactory<>(Map.of())) {
          @Override
          public CompletableFuture<SendResult<String, String>> send(
              String topic, @Nullable String payload) {
            assertEquals("rival.results", topic, "Result destination");
            if (acknowledged.get()) {
              return CompletableFuture.completedFuture(null);
            }
            return CompletableFuture.failedFuture(new IllegalStateException("unavailable"));
          }
        };
    var worker =
        new RivalWorker(
            kafka,
            new KafkaProperties(),
            new KafkaListenerEndpointRegistry(),
            ObservationRegistry.NOOP,
            metrics);
    worker.connect();
    assertThrows(JacksonException.class, () -> worker.compute("bad", -1));
    assertNotNull(worker.retries(), "A failed send must be retried");
    String message =
        """
        {"version":"1","id":"018f7e2a-4b1c-7abc-8def-0123456789ab","round":1,"portion":0,
         "task":{"seed":1,"firstDay":1,"lastDay":1,"plans":[]}}
        """;
    assertThrows(
        CompletionException.class, () -> worker.compute(message, System.currentTimeMillis()));
    acknowledged.set(true);
    worker.compute(message, System.currentTimeMillis() - 180000);
    Assertions.assertTrue(
        metrics.get("rival.queue.delay").timer().max(TimeUnit.SECONDS) >= 180,
        "Time in the queue is measured without discarding delayed work");
  }
}
