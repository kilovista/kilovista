// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.result.internal;

import io.micrometer.core.instrument.MeterRegistry;
import java.util.concurrent.atomic.AtomicLong;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.Ordered;
import org.springframework.scheduling.annotation.Scheduled;

/** Applies run retention every interval after the startup pass; a failure waits for the next. */
final class RunRetentionScheduler implements ApplicationRunner, Ordered {
  private static final Logger LOGGER = LoggerFactory.getLogger(RunRetentionScheduler.class);

  private final RunRetentionService retention;

  private final MeterRegistry metrics;
  private final AtomicLong lastSuccess = new AtomicLong();

  RunRetentionScheduler(RunRetentionService retention, MeterRegistry metrics) {
    this.retention = retention;
    this.metrics = metrics;
    metrics.gauge("run.retention.last.success.seconds", lastSuccess);
  }

  @Override
  public int getOrder() {
    return Ordered.HIGHEST_PRECEDENCE;
  }

  @Override
  public void run(ApplicationArguments arguments) {
    apply();
  }

  @Scheduled(
      fixedDelayString = "${kilovista.result.retention.interval:PT1H}",
      initialDelayString = "${kilovista.result.retention.interval:PT1H}")
  @SuppressWarnings("PMD.AvoidCatchingGenericException")
  void apply() {
    try {
      int deleted = retention.removeExpired();
      metrics.counter("run.retention.deleted").increment(deleted);
      lastSuccess.set(metrics.config().clock().wallTime() / 1000);
    } catch (RuntimeException exception) {
      metrics.counter("run.retention.failures").increment();
      if (LOGGER.isErrorEnabled()) {
        LOGGER.error("Run retention failed", exception);
      }
    }
  }
}
