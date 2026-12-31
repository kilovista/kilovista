// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.rival.internal;

import io.kilovista.messaging.RivalMessages;
import io.micrometer.core.instrument.MeterRegistry;
import java.sql.SQLException;
import java.sql.SQLRecoverableException;
import java.sql.SQLTransientException;
import org.apache.kafka.common.KafkaException;
import org.apache.kafka.common.TopicPartition;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.aop.interceptor.AsyncUncaughtExceptionHandler;
import org.springframework.aop.interceptor.SimpleAsyncUncaughtExceptionHandler;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.RecoverableDataAccessException;
import org.springframework.dao.TransientDataAccessException;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.listener.DeadLetterPublishingRecoverer;
import org.springframework.kafka.listener.DefaultErrorHandler;
import org.springframework.scheduling.annotation.AsyncConfigurer;
import org.springframework.transaction.CannotCreateTransactionException;
import org.springframework.transaction.TransactionTimedOutException;
import org.springframework.util.backoff.BackOff;
import org.springframework.util.backoff.ExponentialBackOff;
import org.springframework.util.backoff.FixedBackOff;

/** Acknowledge an outcome only after a database commit or an acknowledged quarantine write. */
@Configuration(proxyBeanMethods = false)
class RivalFailures {
  private static final Logger LOGGER = LoggerFactory.getLogger(RivalFailures.class);

  static final class InvalidOutcome extends RuntimeException {
    private static final long serialVersionUID = 1L;

    InvalidOutcome() {
      super("Invalid rival outcome");
    }
  }

  @Bean
  AsyncConfigurer rivalPublicationErrors() {
    return new AsyncConfigurer() {
      @Override
      public AsyncUncaughtExceptionHandler getAsyncUncaughtExceptionHandler() {
        return publicationErrors();
      }
    };
  }

  private static AsyncUncaughtExceptionHandler publicationErrors() {
    var fallback = new SimpleAsyncUncaughtExceptionHandler();
    return (error, method, args) -> {
      // The registry has already recorded the failure. An offline broker is a supported mode.
      if (method.getDeclaringClass() == RivalPublisher.class
          && (error instanceof KafkaException || error.getCause() instanceof KafkaException)) {
        LOGGER.info("Rival publication retained for retry while Kafka is unavailable");
      } else {
        fallback.handleUncaughtException(error, method, args);
      }
    };
  }

  @Bean
  DefaultErrorHandler outcomeFailures(KafkaTemplate<String, String> kafka, MeterRegistry metrics) {
    var quarantine =
        new DeadLetterPublishingRecoverer(
            kafka, (record, error) -> new TopicPartition(RivalMessages.QUARANTINE, -1));
    quarantine.setFailIfSendResultIsError(true);
    var handler =
        new DefaultErrorHandler(
            (record, error) -> {
              quarantine.accept(record, error);
              metrics.counter("rival.outcome.quarantined", "topic", record.topic()).increment();
            });
    handler.addNotRetryableExceptions(InvalidOutcome.class);
    handler.setBackOffFunction((record, error) -> retry(error));
    handler.setRetryListeners(
        (record, error, attempt) -> {
          metrics.counter("rival.outcome.failures", "topic", record.topic()).increment();
          if ((attempt == 1 || attempt % 10 == 0) && LOGGER.isWarnEnabled()) {
            LOGGER.warn(
                "Rival outcome {}-{} at {} failed on attempt {} ({})",
                record.topic(),
                record.partition(),
                record.offset(),
                attempt,
                error == null ? "unknown" : error.getClass().getSimpleName());
          }
        });
    return handler;
  }

  static BackOff retry(Throwable failure) {
    for (Throwable cause = failure; cause != null; cause = cause.getCause()) {
      if (cause instanceof CannotCreateTransactionException
          || cause instanceof TransactionTimedOutException
          || cause instanceof TransientDataAccessException
          || cause instanceof DataAccessResourceFailureException
          || cause instanceof RecoverableDataAccessException
          || (cause instanceof SQLException sql && unavailable(sql))) {
        var backoff = new ExponentialBackOff(250, 2);
        backoff.setMaxInterval(5000);
        return backoff;
      }
    }
    return new FixedBackOff(500, 2);
  }

  // The PostgreSQL driver can report connection loss during commit as a plain SQLException.
  private static boolean unavailable(SQLException sql) {
    if (sql instanceof SQLTransientException || sql instanceof SQLRecoverableException) {
      return true;
    }
    return switch (sql.getSQLState()) {
      case null -> false;
      case "57P01", "57P02", "57P03" -> true; // shutdown, crash, restart
      default -> sql.getSQLState().startsWith("08");
    };
  }
}
