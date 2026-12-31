// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.rival.internal;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.kilovista.DisposableDatabase;
import com.kilovista.KilovistaApplication;
import com.kilovista.engine.RivalMatch.Game;
import com.kilovista.engine.RivalMatch.Plan;
import com.kilovista.engine.RivalMatch.Work;
import io.kilovista.messaging.RivalMessages;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import java.time.Duration;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import javax.sql.DataSource;
import org.apache.kafka.clients.admin.Admin;
import org.apache.kafka.clients.admin.NewTopic;
import org.apache.kafka.clients.admin.OffsetSpec;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.apache.kafka.clients.producer.RecordMetadata;
import org.apache.kafka.common.TopicPartition;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.kafka.core.KafkaTemplate;
import org.testcontainers.kafka.KafkaContainer;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/** Exercise the actual listener while the disposable data source has no spare connections. */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class RivalDeliveryTest {
  private final PostgreSQLContainer postgres = DisposableDatabase.postgres();

  private ConfigurableApplicationContext app;

  private final KafkaContainer broker =
      new KafkaContainer(
              DockerImageName.parse(
                      "apache/kafka:4.2.2@sha256:"
                          + "1213eb3943d551e5ed1fca7a4e109001cee35770b66a02a0c37a8964efe09b69")
                  .asCompatibleSubstituteFor("apache/kafka"))
          .withEnv("KAFKA_HEAP_OPTS", "-Xms128m -Xmx256m")
          .withStartupAttempts(3);

  @BeforeAll
  void prepare() throws Exception {
    postgres.start();
    broker.start();
    try (var admin = admin()) {
      admin
          .createTopics(
              List.of(
                      RivalMessages.WORK,
                      RivalMessages.RESULTS,
                      RivalMessages.FAILED,
                      RivalMessages.QUARANTINE)
                  .stream()
                  .map(t -> new NewTopic(t, 4, (short) 1))
                  .toList())
          .all()
          .get(15, TimeUnit.SECONDS);
    }
    app =
        new SpringApplicationBuilder(KilovistaApplication.class)
            .run(
                "--server.port=0",
                "--spring.datasource.hikari.maximum-pool-size=2",
                "--spring.datasource.hikari.connection-timeout=300",
                "--server.address=127.0.0.1",
                "--spring.datasource.url=" + postgres.getJdbcUrl(),
                "--spring.datasource.username=" + postgres.getUsername(),
                "--spring.datasource.password=" + postgres.getPassword(),
                "--spring.kafka.bootstrap-servers=" + broker.getBootstrapServers());
  }

  @AfterAll
  void close() {
    try {
      if (app != null) {
        app.close();
      }
    } finally {
      broker.stop();
      postgres.stop();
    }
  }

  private Admin admin() {
    return Admin.create(Map.of("bootstrap.servers", broker.getBootstrapServers()));
  }

  @Test
  @SuppressWarnings({"unchecked", "PMD.UnitTestContainsTooManyAsserts"})
  void databaseFailureCannotAcknowledgeAResultOrDeadLetter() throws Exception {
    var runs = app.getBean(RivalCoordinator.class);
    var plan = new Plan(List.of(), "half", "sync");
    var id = runs.submit("interruption", new Game(Collections.nCopies(4, plan), plan, 1));
    var work =
        app.getBean(JdbcTemplate.class)
            .query(
                "SELECT task FROM rival_work WHERE run_id=? ORDER BY portion",
                (row, index) -> RivalRepository.JSON.readValue(row.getString("task"), Work.class),
                id);
    KafkaTemplate<String, String> kafka = app.getBean(KafkaTemplate.class);
    try (var group = admin()) {
      var workSent = app.getBean(JdbcTemplate.class);
      long deadline = System.nanoTime() + Duration.ofSeconds(25).toNanos();
      while (!Integer.valueOf(0)
          .equals(
              workSent.queryForObject("SELECT count(*) FROM event_publication", Integer.class))) {
        assertTrue(System.nanoTime() < deadline, "Initial work published before interruption");
        Thread.sleep(100);
      }
      var score = RivalRepository.JSON.writeValueAsString(work.getFirst().run());
      interrupt(group, kafka, RivalMessages.RESULTS, score);
      assertEquals(1, runs.get(id).done(), "The first delivery commits once after recovery");
      var copy = kafka.send(RivalMessages.RESULTS, 0, null, score).get(5, TimeUnit.SECONDS);
      awaitCommit(group, copy.getRecordMetadata());
      assertEquals(1, runs.get(id).done(), "Duplicate after recovery");
      interrupt(
          group, kafka, RivalMessages.FAILED, RivalRepository.JSON.writeValueAsString(work.get(1)));
      assertEquals("failed", runs.get(id).status(), "A pending dead letter is still decisive");
    }
  }

  @Test
  @SuppressWarnings({"unchecked", "PMD.UnitTestContainsTooManyAsserts"})
  void poisonIsQuarantinedAndTheNextMessageStillRuns() throws Exception {
    var runs = app.getBean(RivalCoordinator.class);
    var plan = new Plan(List.of(), "half", "sync");
    var id = runs.submit("poison-follower", new Game(Collections.nCopies(4, plan), plan, 1));
    KafkaTemplate<String, String> kafka = app.getBean(KafkaTemplate.class);
    try (var group = admin()) {
      long before = quarantined(group);
      var poison = kafka.send(RivalMessages.RESULTS, 1, null, "bad").get(5, TimeUnit.SECONDS);
      awaitCommit(group, poison.getRecordMetadata());
      assertEquals(before + 1, quarantined(group), "Durable handoff before the offset advances");
      var work = assignment(id);
      var next =
          kafka
              .send(
                  RivalMessages.RESULTS,
                  1,
                  null,
                  RivalRepository.JSON.writeValueAsString(work.run()))
              .get(5, TimeUnit.SECONDS);
      awaitCommit(group, next.getRecordMetadata());
      assertEquals(1, runs.get(id).done(), "Valid message on the same partition");
    } finally {
      runs.cancel(id);
    }
  }

  private Work assignment(UUID id) {
    return app.getBean(JdbcTemplate.class)
        .query(
            "SELECT task FROM rival_work WHERE run_id=? ORDER BY portion LIMIT 1",
            (row, index) -> RivalRepository.JSON.readValue(row.getString("task"), Work.class),
            id)
        .getFirst();
  }

  private static long quarantined(Admin group) throws Exception {
    var topics = new HashMap<TopicPartition, OffsetSpec>();
    for (int i = 0; i < 4; i++) {
      topics.put(new TopicPartition(RivalMessages.QUARANTINE, i), OffsetSpec.latest());
    }
    return group.listOffsets(topics).all().get(5, TimeUnit.SECONDS).values().stream()
        .mapToLong(offset -> offset.offset())
        .sum();
  }

  @Test
  @SuppressWarnings({"unchecked", "PMD.UnitTestContainsTooManyAsserts"})
  void aDelayedFailureCannotCancelAReissuedAssignment() throws Exception {
    var runs = app.getBean(RivalCoordinator.class);
    var jdbc = app.getBean(JdbcTemplate.class);
    var plan = new Plan(List.of(), "half", "sync");
    var id = runs.submit("retry-attempt", new Game(Collections.nCopies(4, plan), plan, 1));
    var work = assignment(id);
    long deadline = System.nanoTime() + Duration.ofSeconds(25).toNanos();
    while (jdbc.update(
            """
        UPDATE rival_run SET touched=now()-interval '3 minutes'
        WHERE run_id=? AND dispatched_at IS NOT NULL
        """,
            id)
        == 0) {
      assertTrue(System.nanoTime() < deadline, "First attempt reached Kafka");
      Thread.sleep(100);
    }
    runs.recover();
    runs.recover();
    assertEquals(
        1,
        jdbc.queryForObject("SELECT attempt FROM rival_run WHERE run_id=?", Integer.class, id),
        "Concurrent sweeps share the same lease");
    KafkaTemplate<String, String> kafka = app.getBean(KafkaTemplate.class);
    var body = RivalRepository.JSON.writeValueAsString(work);
    try (var group = admin()) {
      var stale = kafka.send(RivalMessages.FAILED, 2, null, body).get(5, TimeUnit.SECONDS);
      awaitCommit(group, stale.getRecordMetadata());
      assertEquals(
          "queued", runs.get(id).status(), "A failure from the first attempt arrived late");
      var original = RivalMessages.portion(id, work.round(), work.portion(), 1, body, null, 4);
      var current =
          kafka
              .send(
                  new ProducerRecord<>(
                      RivalMessages.FAILED, 2, null, null, body, original.headers()))
              .get(5, TimeUnit.SECONDS);
      awaitCommit(group, current.getRecordMetadata());
      assertEquals("failed", runs.get(id).status(), "Current failure settles the game");
    }
  }

  private void interrupt(
      Admin group, KafkaTemplate<String, String> kafka, String topic, String message)
      throws Exception {
    var pool = app.getBean(DataSource.class);
    var timeouts = app.getBean(MeterRegistry.class).get("hikaricp.connections.timeout").counter();
    double before = timeouts.count();
    RecordMetadata record;
    try (var _ = pool.getConnection();
        var _ = pool.getConnection()) {
      record = kafka.send(topic, 0, null, message).get(5, TimeUnit.SECONDS).getRecordMetadata();
      awaitTimeouts(timeouts, before);
      // The old policy exhausted ten 300 ms timeouts here and committed without a write.
      Thread.sleep(Duration.ofSeconds(6));
      assertTrue(position(group, record) <= record.offset(), "Unpersisted " + topic);
    }
    awaitCommit(group, record);
  }

  private static void awaitTimeouts(Counter counter, double before) throws InterruptedException {
    long deadline = System.nanoTime() + Duration.ofSeconds(25).toNanos();
    while (counter.count() < before + 2) {
      assertTrue(System.nanoTime() < deadline, "Observe an actual pool timeout and retry");
      Thread.sleep(100);
    }
  }

  private static long position(Admin group, RecordMetadata record) throws Exception {
    var offsets =
        group
            .listConsumerGroupOffsets("rival-server")
            .partitionsToOffsetAndMetadata()
            .toCompletionStage()
            .toCompletableFuture()
            .get(5, TimeUnit.SECONDS);
    var committed = offsets.get(new TopicPartition(record.topic(), record.partition()));
    return committed == null ? -1 : committed.offset();
  }

  private static void awaitCommit(Admin group, RecordMetadata record) throws Exception {
    long deadline = System.nanoTime() + Duration.ofSeconds(20).toNanos();
    while (position(group, record) <= record.offset()) {
      assertTrue(System.nanoTime() < deadline, "Delivery stalled on " + record.topic());
      Thread.sleep(100);
    }
  }
}
