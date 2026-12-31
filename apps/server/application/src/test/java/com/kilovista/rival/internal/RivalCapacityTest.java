// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.rival.internal;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.kilovista.DisposableDatabase;
import com.kilovista.engine.RivalMatch.Game;
import com.kilovista.engine.RivalMatch.Plan;
import com.kilovista.rival.internal.RivalCapacity.Full;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.time.Duration;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

@DirtiesContext
@Testcontainers
@SpringBootTest(
    properties = {
      "kilovista.rival.max-active=2",
      "kilovista.rival.max-idle=1h",
      "spring.kafka.bootstrap-servers=offline.invalid:9092"
    })
class RivalCapacityTest {
  @Container static final PostgreSQLContainer POSTGRES = DisposableDatabase.postgres();

  @DynamicPropertySource
  static void database(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
    registry.add("spring.datasource.username", POSTGRES::getUsername);
    registry.add("spring.datasource.password", POSTGRES::getPassword);
  }

  @Autowired private JdbcTemplate jdbc;
  @Autowired private RivalCoordinator runs;
  @Autowired private RivalCapacity capacity;
  @Autowired private MeterRegistry metrics;

  private static Game game(int seed) {
    var plan = new Plan(List.of(), "half", "sync");
    return new Game(Collections.nCopies(4, plan), plan, seed);
  }

  @AfterEach
  void release() {
    jdbc.queryForList("SELECT run_id FROM rival_slot WHERE run_id IS NOT NULL", UUID.class)
        .forEach(runs::cancel);
  }

  @Test
  void independentKeysCannotOverbookWhileOffline() throws Exception {
    var start = new CountDownLatch(1);
    try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
      var pending =
          IntStream.range(0, 12)
              .mapToObj(
                  index ->
                      pool.submit(
                          () -> {
                            start.await();
                            try {
                              runs.submit("concurrent-" + index, game(1));
                              return 1;
                            } catch (Full busy) {
                              return 0;
                            }
                          }))
              .toList();
      start.countDown();
      int admitted = 0;
      for (var entry : pending) {
        admitted += entry.get(10, TimeUnit.SECONDS);
      }
      int count = admitted;
      assertAll(
          () -> assertEquals(2, count, "Exactly two distinct slots"),
          () ->
              assertEquals(
                  2,
                  jdbc.queryForObject(
                      "SELECT count(*) FROM rival_run WHERE request_key LIKE 'concurrent-%'",
                      Integer.class),
                  "Rejected requests leave no key or job behind"));
    }
  }

  @Test
  void replayAndConflictPrecedeAdmission() {
    var first = runs.submit("first", game(1));
    runs.submit("second", game(1));
    assertAll(
        () -> assertEquals(first, runs.submit("first", game(1)), "Replay when full"),
        () ->
            assertThrows(
                RivalCoordinator.Conflict.class, () -> runs.submit("first", game(2)), "Conflict"),
        () -> assertThrows(Full.class, () -> runs.submit("third", game(1)), "Full queue"));
  }

  @Test
  void sweepReportsActiveCountAndTimeWithoutProgress() {
    var id = runs.submit("metrics", game(1));
    jdbc.update("UPDATE rival_run SET progress_at=now()-interval '10 minutes' WHERE run_id=?", id);
    capacity.expired();
    var count = metrics.get("rival.active").gauge();
    var oldest = metrics.get("rival.oldest.idle.seconds").gauge();
    double waiting = count.value();
    double age = oldest.value();
    runs.cancel(id);
    capacity.expired();
    assertAll(
        () -> assertEquals(1, waiting, "One active run"),
        () -> assertTrue(age >= 600, "At least ten minutes"),
        () -> assertEquals(0, count.value(), "Empty queue"),
        () -> assertEquals(0, oldest.value(), "No remaining delay"));
  }

  @Test
  void cancellationReturnsCapacity() {
    var first = runs.submit("cancel", game(1));
    runs.submit("other", game(1));
    runs.cancel(first);
    var third = runs.submit("after-cancel", game(1));
    assertEquals("queued", runs.get(third).status(), "Capacity returned");
  }

  @Test
  void dispatchAndRetriesCannotKeepAStalledGameAlive() {
    var idle = runs.submit("idle", game(1));
    var active = runs.submit("recent", game(1));
    jdbc.update(
        "UPDATE rival_run SET progress_at=now()-interval '2 hours', touched=now() WHERE run_id=?",
        idle);
    runs.expire();
    assertAll(
        () -> assertFalse(capacity.stillExpired(active), "Recently submitted"),
        () -> assertEquals("failed", runs.get(idle).status(), "No worker progress"),
        () -> assertEquals("queued", runs.get(active).status(), "Recent game preserved"),
        () -> assertEquals(idle, runs.submit("idle", game(1)), "Retention still owns its key"));
    runs.submit("replacement", game(1));
  }

  @Test
  void upgradeRetainsOutstandingWorkAndAccountsForSlotsAboveALoweredLimit() {
    var source =
        new DriverManagerDataSource(
            POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
    Flyway.configure().dataSource(source).schemas("upgrade").target("1").load().migrate();
    var old = new JdbcTemplate(source);
    old.execute(
        """
       WITH submitted AS (
          INSERT INTO upgrade.run_record(status) SELECT 'queued' FROM generate_series(1,19)
          RETURNING run_id
       )
       INSERT INTO upgrade.rival_run(run_id,request_key,version,game,round)
       SELECT run_id,run_id::text,'legacy','{}',1 FROM submitted
       """);
    old.execute("INSERT INTO upgrade.rival_work SELECT run_id,1,1,'{}' FROM upgrade.rival_run");
    Flyway.configure().dataSource(source).schemas("upgrade").load().migrate();
    source.setSchema("upgrade");
    var smaller = new RivalCapacity(old, new SimpleMeterRegistry(), 2, Duration.ofHours(1));
    var repository = new RivalRepository(old);
    var first = repository.stalled();
    first.forEach(repository::claimRetry);
    old.update("UPDATE rival_slot SET run_id=NULL WHERE slot NOT IN (2,3)");
    assertAll(
        () -> assertEquals(16, first.size(), "At most sixteen recoveries per sweep"),
        () ->
            assertEquals(
                3, repository.stalled().size(), "The next sweep sees the remaining legacy work"),
        () -> assertThrows(Full.class, smaller::claim, "Two active games including slot three"),
        () -> {
          old.update("UPDATE rival_slot SET run_id=NULL WHERE slot=2");
          assertEquals(1, smaller.claim(), "Free space after shrinking");
        });
  }

  @ParameterizedTest
  @CsvSource({"0,60", "10001,60", "1,0"})
  void invalidLimitsCannotDisableAdmissionControl(int slots, int seconds) {
    assertThrows(
        IllegalArgumentException.class,
        () -> new RivalCapacity(jdbc, metrics, slots, Duration.ofSeconds(seconds)),
        "Invalid limit");
  }
}
