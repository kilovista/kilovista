// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.rival.internal;

import com.kilovista.rival.internal.RivalRepository.Dispatch;
import io.kilovista.messaging.RivalMessages;
import io.micrometer.core.instrument.MeterRegistry;
import java.util.concurrent.CompletableFuture;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.modulith.events.ApplicationModuleListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;

/** One outbox publication per round attempt. Kafka waits never hold an application transaction. */
@Component
class RivalPublisher {
  private final RivalRepository runs;
  private final KafkaTemplate<String, String> kafka;
  private final MeterRegistry metrics;

  RivalPublisher(RivalRepository runs, KafkaTemplate<String, String> kafka, MeterRegistry metrics) {
    this.runs = runs;
    this.kafka = kafka;
    this.metrics = metrics;
  }

  @ApplicationModuleListener(id = "rival-work", propagation = Propagation.NOT_SUPPORTED)
  public void publish(Dispatch batch) {
    // Cancelled, superseded or already acknowledged publications can finish without a send.
    var pending = runs.deliveries(batch);
    if (pending.isEmpty()) {
      return;
    }
    int partitions = kafka.partitionsFor(RivalMessages.WORK).size();
    var sends =
        pending.stream()
            .map(
                delivery ->
                    kafka.send(
                        RivalMessages.portion(
                            batch.id(),
                            batch.round(),
                            delivery.portion(),
                            batch.attempt(),
                            delivery.task(),
                            delivery.traceparent(),
                            partitions)))
            .toArray(CompletableFuture<?>[]::new);
    CompletableFuture.allOf(sends).join();
    runs.dispatched(batch);
    metrics
        .counter(
            "rival.portions.published", "delivery", batch.attempt() == 0 ? "initial" : "reissued")
        .increment(pending.size());
  }
}
