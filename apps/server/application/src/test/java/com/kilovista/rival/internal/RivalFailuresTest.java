// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.rival.internal;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.sql.SQLException;
import java.sql.SQLRecoverableException;
import java.sql.SQLTransientConnectionException;
import java.util.concurrent.CompletionException;
import java.util.stream.LongStream;
import java.util.stream.Stream;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.dao.RecoverableDataAccessException;
import org.springframework.transaction.CannotCreateTransactionException;
import org.springframework.transaction.TransactionSystemException;
import org.springframework.transaction.TransactionTimedOutException;
import org.springframework.util.backoff.BackOffExecution;

class RivalFailuresTest {
  static Stream<Exception> transientCauses() {
    return Stream.of(
        new SQLRecoverableException(),
        new SQLTransientConnectionException(),
        new DataAccessResourceFailureException("db"),
        new RecoverableDataAccessException("recoverable"),
        new TransactionSystemException("Commit", new SQLException("Connection lost", "08006")),
        new SQLException("Shutdown", "57P01"),
        new SQLException("Crash", "57P02"),
        new SQLException("Restart", "57P03"),
        new QueryTimeoutException("query"),
        new CannotCreateTransactionException("db"),
        new TransactionTimedOutException("db"));
  }

  @ParameterizedTest
  @MethodSource("transientCauses")
  void wrappedStorageFailuresStayRetryableAtABoundedInterval(Exception cause) {
    var retry = RivalFailures.retry(new CompletionException(cause)).start();
    assertTrue(
        LongStream.generate(retry::nextBackOff)
            .limit(1000)
            .allMatch(delay -> delay >= 250 && delay <= 5000),
        "No recovery or busy wait");
  }

  static Stream<Exception> otherCauses() {
    return Stream.of(
        new IllegalStateException(),
        new SQLException(),
        new TransactionSystemException("Commit", new SQLException("Constraint", "23505")));
  }

  @ParameterizedTest
  @MethodSource("otherCauses")
  void unexpectedFailureHasAFiniteRetryBudgetBeforeQuarantine(Exception cause) {
    var retry = RivalFailures.retry(cause).start();
    retry.nextBackOff();
    retry.nextBackOff();
    assertEquals(BackOffExecution.STOP, retry.nextBackOff(), "Two retries");
  }
}
