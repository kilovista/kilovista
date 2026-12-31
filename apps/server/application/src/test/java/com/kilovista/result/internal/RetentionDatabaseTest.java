// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.result.internal;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

import com.kilovista.DisposableDatabase;
import com.kilovista.result.api.JobResults.Snapshot;
import com.kilovista.result.api.RunStatus;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Objects;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.support.JdbcTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

@Testcontainers
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class RetentionDatabaseTest {
  @Container static final PostgreSQLContainer POSTGRES = DisposableDatabase.postgres();
  private JdbcTemplate jdbc;
  private RunProgressRepository events;

  @BeforeAll
  void prepare() {
    var source =
        new DriverManagerDataSource(
            POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
    Flyway.configure().dataSource(source).load().migrate();
    jdbc = new JdbcTemplate(source);
    events = new RunProgressRepository(jdbc);
  }

  private UUID run(int hours) {
    return Objects.requireNonNull(
        jdbc.queryForObject(
            """
        INSERT INTO run_record (status, submitted_at, terminal_at)
        VALUES ('cancelled', date_trunc('second',now())-interval '10 days',
            date_trunc('second',now())-make_interval(hours => ?)) RETURNING run_id
        """,
            UUID.class,
            hours));
  }

  @Test
  void idleCleanupDoesNotNeedAnAppendAndKeepsNewerHistory() {
    var old = run(25);
    var recent = run(23);
    var snapshot = new Snapshot(1, 2, 3, 4, 5);
    events.append(old, snapshot, 0, 1);
    events.append(recent, snapshot, 0, 1);
    assertAll(
        () ->
            assertEquals(1, events.pruneExpiredTerminalEvents(), "Only the scheduled pass prunes"),
        () -> assertTrue(events.findAfter(old, 0, 1).isEmpty(), "Expired snapshot gone"),
        () ->
            assertEquals(
                snapshot,
                events.findAfter(recent, 0, 1).getFirst().parameters(),
                "Recent terminal history remains replayable"),
        () ->
            assertEquals(RunStatus.CANCELLED, events.status(old), "The run outlives its progress"));
  }

  @Test
  void retentionLimitsEachStatementAndCountsOnlyDeletedRows() {
    var repository = new RunRetentionRepository(jdbc);
    var first = run(180);
    var second = run(181);
    var kept = Instant.now().minus(7, ChronoUnit.DAYS);
    var settled = Instant.now().minus(1, ChronoUnit.HOURS);
    int deleted = repository.deleteExpired(kept, settled, 500, 1);
    RunStatus remaining = events.status(first);
    int next = repository.deleteExpired(kept, settled, 500, 200);
    assertAll(
        () -> assertEquals(1, deleted, "Limit"),
        () -> assertEquals(RunStatus.CANCELLED, remaining, "Oldest deleted first"),
        () -> assertEquals(1, next, "Second batch"),
        () ->
            assertTrue(
                events.status(second) == null && events.status(first) == null,
                "Both expired runs removed"));
  }

  @Test
  void notificationsFollowCommitAndNeverEscapeARollback() {
    var streams = mock(RunProgressStreamService.class);
    var writer = new StoredJobResults(jdbc, events, streams);
    var tx =
        new TransactionTemplate(
            new JdbcTransactionManager(Objects.requireNonNull(jdbc.getDataSource())));
    var id = writer.enqueue();
    tx.executeWithoutResult(
        status -> {
          writer.progress(id, ContractProgress.PARAMETERS, 1, 2);
          status.setRollbackOnly();
        });
    writeBeforeCommit(tx, id, writer, streams);
    assertAll(
        () -> verify(streams).committed(id),
        () ->
            assertEquals(
                1, events.findAfter(id, 0, 2).size(), "Only the committed event is visible"));
  }

  private static void writeBeforeCommit(
      TransactionTemplate tx, UUID id, StoredJobResults writer, RunProgressStreamService streams) {
    verify(streams, never()).committed(id);
    tx.executeWithoutResult(
        ignored -> {
          writer.progress(id, ContractProgress.PARAMETERS, 2, 2);
          verify(streams, never()).committed(id);
        });
  }

  @Test
  void upgradePreservesCursorAndEachFieldAndRunDeletionCascades() {
    var source =
        new DriverManagerDataSource(
            POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
    Flyway.configure().dataSource(source).schemas("history").target("3").load().migrate();
    source.setSchema("history");
    var legacy = new JdbcTemplate(source);
    var id =
        Objects.requireNonNull(
            legacy.queryForObject(
                "INSERT INTO run_record (status, progress_last_event_id)"
                    + " VALUES ('running', 42) RETURNING run_id",
                UUID.class));
    legacy.update(
        """
        INSERT INTO run_progress_event
        VALUES (?,42,'running',5,9,ARRAY[2,345,67,812,999])
        """,
        id);
    Flyway.configure().dataSource(source).schemas("history").load().migrate();
    var repository = new RunProgressRepository(legacy);
    var event = repository.findAfter(id, 41, 1).getFirst();
    var state =
        legacy.queryForObject("SELECT status FROM run_state WHERE run_id=?", String.class, id);
    legacy.update("DELETE FROM run_record WHERE run_id=?", id);
    assertAll(
        () -> assertEquals("running", state, "Read view exposes the current state"),
        () -> assertEquals(42, event.eventId(), "Original cursor"),
        () -> assertEquals(new Snapshot(2, 345, 67, 812, 999), event.parameters(), "Legacy order"),
        () -> assertTrue(repository.findAfter(id, 0, 1).isEmpty(), "Deleted with the run"));
  }

  @Test
  void activeHistoryRetainsExactlyTheMostRecentThousandEvents() {
    var id =
        Objects.requireNonNull(
            jdbc.queryForObject(
                "INSERT INTO run_record(status) VALUES ('running') RETURNING run_id", UUID.class));
    jdbc.update(
        """
        INSERT INTO run_progress_event
        SELECT ?,n,'running',n,1001,1,2,3,4,5 FROM generate_series(1,1000) n
        """,
        id);
    events.append(id, new Snapshot(1, 2, 3, 4, 5), 1001, 1001);
    var history = events.findAfter(id, 0, 1001);
    assertAll(
        () -> assertEquals(1000, history.size(), "Bounded active history"),
        () -> assertEquals(2, history.getFirst().eventId(), "Oldest expired"),
        () -> assertEquals(1001, history.getLast().eventId(), "Latest retained"));
  }
}
