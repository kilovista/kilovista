// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.rival.internal;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import com.kilovista.DisposableDatabase;
import com.kilovista.KilovistaApplication;
import com.kilovista.engine.RivalMatch;
import com.kilovista.engine.RivalMatch.Game;
import com.kilovista.engine.RivalMatch.Plan;
import com.kilovista.engine.RivalMatch.Work;
import com.kilovista.engine.world.district.Finale;
import com.kilovista.engine.world.district.Rival;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.NavigableMap;
import java.util.Objects;
import java.util.TreeMap;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.BooleanSupplier;
import org.apache.kafka.clients.admin.Admin;
import org.apache.kafka.clients.consumer.KafkaConsumer;
import org.apache.kafka.clients.producer.ProducerInterceptor;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.apache.kafka.common.TopicPartition;
import org.apache.kafka.common.serialization.StringDeserializer;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.junit.jupiter.api.TestMethodOrder;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.ArgumentMatchers;
import org.mockito.Mockito;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.web.server.context.WebServerApplicationContext;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.kafka.KafkaContainer;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
@SuppressWarnings({
  "PMD.UnitTestContainsTooManyAsserts",
  "PMD.UnitTestAssertionsShouldIncludeMessage"
})
class RivalIntegrationTest {
  private static final Logger LOGGER = LoggerFactory.getLogger(RivalIntegrationTest.class);

  private static final JsonMapper JSON = new JsonMapper();

  private static final String FAILED = "failed";

  private static final int PARTITIONS = 4;

  private static final String PORTIONS = "rival.portions";

  private static final String RESULTS = "rival.results";

  private static final String PLAN = "{\"items\":[],\"night\":\"half\",\"timers\":\"sync\"}";

  private static final String BODY =
      "{\"seed\":1,\"seasons\":["
          + String.join(",", Collections.nCopies(4, PLAN))
          + "],\"finale\":"
          + PLAN
          + "}";

  private final PostgreSQLContainer postgres = DisposableDatabase.postgres();

  /** Testcontainers can run the broker's start script before it has finished copying it. */
  private final KafkaContainer broker =
      new KafkaContainer(
              DockerImageName.parse(
                      "apache/kafka:4.2.2@sha256:"
                          + "1213eb3943d551e5ed1fca7a4e109001cee35770b66a02a0c37a8964efe09b69")
                  .asCompatibleSubstituteFor("apache/kafka"))
          .withEnv("KAFKA_HEAP_OPTS", "-Xms128m -Xmx256m")
          .withEnv("KAFKA_NUM_PARTITIONS", Integer.toString(PARTITIONS))
          .withStartupAttempts(3);

  private final List<Process> workers = new ArrayList<>();

  private final HttpClient http = HttpClient.newHttpClient();

  @TempDir private static Path root;

  private ConfigurableApplicationContext app;

  private RivalCoordinator runs;

  private JdbcTemplate jdbc;

  private CompletableFuture<JsonNode> expected;

  private RivalTelemetry receiver;

  private String otlp;

  private String profile = "";

  @BeforeAll
  void prepare() throws Exception {
    receiver = new RivalTelemetry();
    otlp = receiver.endpoint();
    expected = CompletableFuture.supplyAsync(RivalIntegrationTest::reference);
    try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
      var database = pool.submit(postgres::start);
      long start = System.nanoTime();
      broker.start();
      Files.writeString(
          root.resolve("metrics"), "broker start ms " + (System.nanoTime() - start) / 1000000);
      database.get();
    }
    start("rival-missing.invalid:9092");
  }

  private static JsonNode reference() {
    var empty = new Finale(0, false, false);
    var game = new Rival.Game(Collections.nCopies(4, empty), empty);
    return JSON.valueToTree(
        new Rival().play(game, 1, work -> work.parallelStream().map(Finale.Portion::run).toList()));
  }

  private void start(String bootstrap) {
    app =
        new SpringApplicationBuilder(KilovistaApplication.class)
            .run(
                "--server.port=0",
                "--spring.datasource.url=" + postgres.getJdbcUrl(),
                "--spring.datasource.username=" + postgres.getUsername(),
                "--spring.datasource.password=" + postgres.getPassword(),
                "--kilovista.result.retention.interval=PT1S",
                "--spring.profiles.active=" + profile,
                "--management.opentelemetry.tracing.export.otlp.endpoint=" + otlp + "/v1/traces",
                "--management.otlp.metrics.export.url=" + otlp + "/v1/metrics",
                "--spring.kafka.bootstrap-servers=" + bootstrap);
    jdbc = app.getBean(JdbcTemplate.class);
    runs = app.getBean(RivalCoordinator.class);
  }

  private Process worker() throws Exception {
    var jar = System.getProperty("rival.worker.jar");
    var log = root.resolve("worker-" + workers.size());
    var process =
        new ProcessBuilder(
                "java",
                "-Xmx256m",
                "-jar",
                jar,
                "--spring.profiles.active=" + profile,
                "--management.opentelemetry.tracing.export.otlp.endpoint=" + otlp + "/v1/traces",
                "--management.otlp.metrics.export.url=" + otlp + "/v1/metrics",
                "--spring.kafka.bootstrap-servers=" + broker.getBootstrapServers())
            .redirectErrorStream(true)
            .redirectOutput(log.toFile())
            .start();
    workers.add(process);
    for (int i = 0; i < 300 && process.isAlive(); i++) {
      if (Files.readString(log).contains("partitions assigned: [rival.portions")) {
        return process;
      }
      Thread.sleep(100);
    }
    throw new AssertionError(Files.readString(log));
  }

  @AfterAll
  void close() {
    for (var process : workers) {
      process.destroyForcibly();
    }
    if (app != null) {
      app.close();
    }
    receiver.stop();
    http.close();
    broker.stop();
    postgres.stop();
  }

  private URI endpoint(String path) {
    int port = Objects.requireNonNull(((WebServerApplicationContext) app).getWebServer()).getPort();
    return URI.create("http://localhost:" + port + path);
  }

  private UUID submit(String key) throws Exception {
    var request =
        HttpRequest.newBuilder(endpoint(RivalController.ROOT))
            .header("Content-Type", "application/json")
            .header("Idempotency-Key", key)
            .POST(HttpRequest.BodyPublishers.ofString(BODY))
            .build();
    var response = http.send(request, HttpResponse.BodyHandlers.ofString());
    assertEquals(202, response.statusCode(), response.body());
    return UUID.fromString(JSON.readTree(response.body()).path("id").asString());
  }

  private static void await(BooleanSupplier done) throws InterruptedException {
    long limit = System.nanoTime() + Duration.ofSeconds(150).toNanos();
    while (!done.getAsBoolean()) {
      assertTrue(System.nanoTime() < limit, "Timed out waiting for rival");
      Thread.sleep(50);
    }
  }

  private void check(UUID id) throws InterruptedException {
    await(() -> List.of("completed", FAILED).contains(runs.get(id).status()));
    assertEquals(expected.join(), runs.get(id).answer(), runs.get(id).toString());
  }

  // The unresolved broker lets these tests control delivery order under the real run lock.
  private List<Work> firstRound(UUID id) {
    return jdbc.query(
        "SELECT task FROM rival_work WHERE run_id=? AND round=1 ORDER BY portion",
        (row, index) -> JSON.readValue(row.getString(1), Work.class),
        id);
  }

  private static ObjectNode envelope(Work work) {
    return JSON.createObjectNode()
        .put("id", work.id().toString())
        .put("version", work.version())
        .put("round", work.round())
        .put("portion", work.portion());
  }

  @Test
  @Order(-4)
  void admissionOfAnotherKeyDoesNotWaitForAnOpenRequest() {
    var manager = app.getBean(PlatformTransactionManager.class);
    var other = new TransactionTemplate(manager);
    other.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    var repository = app.getBean(RivalRepository.class);
    var existing =
        new TransactionTemplate(manager)
            .execute(
                outer -> {
                  repository.lockRequest("held");
                  return other.execute(
                      inner -> {
                        jdbc.execute("SET LOCAL lock_timeout = '1s'");
                        return repository.lockRequest("independent");
                      });
                });
    Assertions.assertNull(existing, "Another new key is available while the first lock is held");
  }

  @Test
  @Order(-3)
  void onlyPendingWorkCanFailTheRun() throws Exception {
    var id = submit("late-failure");
    var work = firstRound(id);
    var first = work.getFirst();
    var result = JSON.writeValueAsString(first.run());
    runs.receive(result, false);
    runs.receive(result, false);
    runs.receive(JSON.writeValueAsString(first), true);
    assertEquals("running", runs.get(id).status());
    assertEquals(1, runs.get(id).done());
    var failure = envelope(first).put("version", "other");
    runs.receive(failure.toString(), false);
    for (int portion : List.of(-1, first.portion(), work.size())) {
      runs.receive(failure.put("portion", portion).toString(), true);
    }
    runs.receive(envelope(first).put("round", 2).toString(), true);
    assertEquals("running", runs.get(id).status());
    for (var next : work.subList(1, work.size())) {
      runs.receive(JSON.writeValueAsString(next.run()), false);
    }
    var second = runs.get(id);
    assertEquals(2, second.round());
    runs.receive(JSON.writeValueAsString(first), true);
    assertEquals(second, runs.get(id), "Old failure must not discard the next round");
    runs.cancel(id);
    String stream = progress(id, id + ":1");
    var last = JSON.readTree(stream.substring(stream.lastIndexOf("data: ") + "data: ".length()));
    assertEquals(
        JSON.valueToTree(second.snapshot()),
        last.required("progress").required("parameters"),
        "The stored second-round snapshot matches the status response");
  }

  @Test
  @Order(-2)
  void incompleteResultsLeaveTheAssignmentOpenForCorrection() throws Exception {
    var id = submit("incomplete");
    var work = firstRound(id);
    var first = work.getFirst();
    var task = first.task();
    var shortTask =
        new Finale.Portion(task.seed(), task.firstDay(), task.lastDay() - 1, task.plans());
    var incomplete =
        new RivalMatch.Result(first.version(), id, first.round(), first.portion(), shortTask.run());
    var initial = runs.get(id);
    runs.receive(JSON.writeValueAsString(incomplete), false);
    assertEquals(initial, runs.get(id));
    var malformed = envelope(first);
    malformed.putArray("slices").addNull();
    runs.receive(malformed.toString(), false);
    assertFalse(runs.receive(envelope(first).put("id", "invalid").toString(), true));
    assertFalse(runs.receive(envelope(first).put("id", "1-1-1-1-1").toString(), true));
    runs.receive(envelope(first).putNull("portion").toString(), true);
    runs.receive("{", false);
    assertEquals(initial, runs.get(id));
    for (var next : work) {
      runs.receive(JSON.writeValueAsString(next.run()), false);
    }
    assertEquals(2, runs.get(id).round(), "The corrected result allowed the round to advance");
    runs.cancel(id);
  }

  private String progress(UUID id, String cursor) throws Exception {
    var request =
        HttpRequest.newBuilder(endpoint(RivalController.ROOT + "/" + id + "/progress"))
            .header("Last-Event-ID", cursor)
            .timeout(Duration.ofSeconds(10))
            .build();
    var response = http.send(request, HttpResponse.BodyHandlers.ofString());
    assertEquals(200, response.statusCode(), response.body());
    return response.body();
  }

  private static List<String> cursors(String stream) {
    return stream
        .lines()
        .filter(line -> line.startsWith("id: "))
        .map(line -> line.substring("id: ".length()))
        .toList();
  }

  @Test
  @Order(-1)
  void futureCursorResetsToAStoredSnapshotAndAllowsCancellation() throws Exception {
    var id = submit("future-cursor");
    String reset = progress(id, id + ":9007199254740990");
    assertTrue(reset.contains("SERVER_RESTARTED"), reset);
    String cursor = cursors(reset).getFirst();
    assertEquals(id + ":1", cursor);
    assertEquals(
        1L,
        jdbc.queryForObject(
            "SELECT progress_last_event_id FROM run_record WHERE run_id=?", Long.class, id));
    runs.cancel(id);
    var replay = progress(id, cursor);
    assertEquals(List.of(id + ":2"), cursors(replay));
    assertTrue(replay.contains("event: snapshot"), replay);
    assertTrue(replay.contains("\"status\":\"cancelled\""), replay);
    assertEquals("", progress(id, id + ":2"));
  }

  @Test
  @Order(-1)
  void legacyResetAtTheSequenceLimitDoesNotBlockTheNextSnapshot() throws Exception {
    var id = submit("legacy-cursor");
    // Older releases could reserve the maximum ID for a reset without saving a snapshot.
    jdbc.update("UPDATE run_record SET progress_last_event_id=9007199254740991 WHERE run_id=?", id);
    String reset = progress(id, id + ":9007199254740991");
    assertTrue(reset.contains("CURSOR_MISSING"), reset);
    assertEquals(List.of(id + ":1"), cursors(reset));
    runs.receive(JSON.writeValueAsString(firstRound(id).getFirst().run()), false);
    runs.cancel(id);
    var replay = progress(id, id + ":1");
    assertEquals(List.of(id + ":2", id + ":3", id + ":4"), cursors(replay));
  }

  @Test
  @Order(0)
  void unresolvedBootstrap() throws Exception {
    for (var path : List.of("/actuator/health/readiness", "/api/v1/campaign/rules")) {
      var request = HttpRequest.newBuilder(endpoint(path)).GET().build();
      assertEquals(200, http.send(request, HttpResponse.BodyHandlers.discarding()).statusCode());
    }
    var id = submit("missing-host");
    assertEquals("queued", runs.get(id).status());
    assertEquals(
        1,
        jdbc.queryForObject(
            "SELECT count(*) FROM event_publication WHERE serialized_event::json->>'id'=?",
            Integer.class,
            id.toString()),
        "Unresolved DNS must retain the round dispatch");
    jdbc.update("UPDATE rival_run SET touched=now()-interval '3 minutes' WHERE run_id=?", id);
    runs.recover();
    assertEquals(
        0,
        jdbc.queryForObject("SELECT attempt FROM rival_run WHERE run_id=?", Integer.class, id),
        "Do not reissue an unacknowledged publication");
    runs.cancel(id);
    app.getBean(RivalMessaging.class).resend();
    app.close();
  }

  @Test
  @Order(1)
  void offlineAdmission() throws Exception {
    broker.getDockerClient().pauseContainerCmd(broker.getContainerId()).exec();
    UUID id;
    try {
      start(broker.getBootstrapServers());
      id = submit("offline");
      assertEquals("queued", runs.get(id).status());
      assertEquals(
          1,
          jdbc.queryForObject(
              "SELECT count(*) FROM event_publication WHERE serialized_event::json->>'id'=?",
              Integer.class,
              id.toString()));
    } finally {
      broker.getDockerClient().unpauseContainerCmd(broker.getContainerId()).exec();
    }
    Assertions.assertFalse(runs.available());
    worker();
    check(id);
    await(runs::available);
    assertEquals(1000, runs.get(id).bestDays());
    assertEquals(
        0,
        jdbc.queryForObject("SELECT count(*) FROM rival_work WHERE run_id=?", Integer.class, id));
    var memory = broker.execInContainer("cat", "/sys/fs/cgroup/memory.current").getStdout();
    var heap =
        new ProcessBuilder("jcmd", Long.toString(workers.getFirst().pid()), "GC.heap_info").start();
    var metrics =
        Files.readString(root.resolve("metrics"))
            + " broker bytes "
            + memory
            + " worker heap "
            + new String(heap.getInputStream().readAllBytes(), StandardCharsets.UTF_8)
            + Files.readAllLines(root.resolve("worker-0")).stream()
                .filter(l -> l.contains("Started RivalWorker"))
                .toList();
    LOGGER.warn("Resources {}", metrics);
  }

  @Test
  @Order(2)
  @SuppressWarnings("unchecked")
  void delayedPortionStillProducesAResult() throws Exception {
    var config = Map.<String, Object>of("bootstrap.servers", broker.getBootstrapServers());
    try (var admin = Admin.create(config);
        var probe =
            new KafkaConsumer<String, String>(
                config, new StringDeserializer(), new StringDeserializer())) {
      var partitions =
          probe.partitionsFor(RESULTS).stream()
              .map(p -> new TopicPartition(p.topic(), p.partition()))
              .toList();
      var before = probe.endOffsets(partitions);
      KafkaTemplate<String, String> kafka = app.getBean(KafkaTemplate.class);
      var portion = new Finale.Portion(1, 1, 1, List.of(new Finale(0, false, false)));
      var task =
          JSON.writeValueAsString(new Work(RivalMatch.VERSION, UUID.randomUUID(), 1, 0, portion));
      long stale = System.currentTimeMillis() - Duration.ofMinutes(3).toMillis();
      var offset = kafka.send(PORTIONS, 0, stale, "stale", task).join().getRecordMetadata();
      var partition = new TopicPartition(offset.topic(), offset.partition());
      await(
          () -> {
            var committed =
                admin
                    .listConsumerGroupOffsets("rival-workers")
                    .partitionsToOffsetAndMetadata()
                    .toCompletionStage()
                    .toCompletableFuture()
                    .join()
                    .get(partition);
            return committed != null && committed.offset() > offset.offset();
          });
      Assertions.assertNotEquals(
          before, probe.endOffsets(partitions), "A delayed portion is still valid");
    }
  }

  @Test
  @Order(3)
  void oneAndTwoWorkers() throws Exception {
    check(submit("one"));
    worker();
    check(submit("two"));
  }

  @Test
  @Order(4)
  void crashInsidePortion() throws Exception {
    var id = submit("crash");
    var process = workers.getFirst();
    await(() -> runs.get(id).done() > 0);
    boolean computing = false;
    for (int i = 0; i < 20 && !computing; i++) {
      var dump = new ProcessBuilder("jcmd", Long.toString(process.pid()), "Thread.print").start();
      computing =
          new String(dump.getInputStream().readAllBytes(), StandardCharsets.UTF_8)
              .contains("Finale$Portion.run");
    }
    assertTrue(computing);
    process.destroyForcibly().waitFor();
    check(id);
  }

  @Test
  @Order(5)
  void restartAtRoundBoundary() throws Exception {
    var id = submit("restart");
    await(() -> runs.get(id).round() == 2);
    app.close();
    start(broker.getBootstrapServers());
    assertTrue(runs.get(id).round() >= 2);
    check(id);
    assertEquals(
        1,
        jdbc.queryForObject(
            """
        SELECT count(*) FROM run_progress_event WHERE run_id=? AND status='queued'
        """,
            Integer.class,
            id));
  }

  @Test
  @Order(6)
  @SuppressWarnings("unchecked")
  void poisonThenHealthy() throws Exception {
    if (workers.isEmpty()) {
      app.close();
      start(broker.getBootstrapServers());
      worker();
    }
    KafkaTemplate<String, String> kafka = app.getBean(KafkaTemplate.class);
    ProducerInterceptor<String, String> poison = Mockito.mock(ProducerInterceptor.class);
    var first = new AtomicBoolean(true);
    Mockito.when(poison.onSend(ArgumentMatchers.any()))
        .thenAnswer(
            call -> {
              ProducerRecord<String, String> record = call.getArgument(0);
              if (!first.getAndSet(false)) {
                return record;
              }
              var task = JSON.readTree(record.value());
              ((ObjectNode) task.path("task")).put("firstDay", 0);
              return new ProducerRecord<>(record.topic(), record.key(), task.toString());
            });
    kafka.setProducerInterceptor(poison);
    var id = submit("poison");
    await(() -> FAILED.equals(runs.get(id).status()));
    assertEquals("Portion processing failed", runs.get(id).failure());
    var healthy = submit("healthy");
    check(healthy);
    terminalResponses(id, healthy);
  }

  private void terminalResponses(UUID failed, UUID healthy) throws Exception {
    var winner = runs.submit("winner", winningGame());
    await(() -> runs.get(winner).answer() != null);
    var mvc = MockMvcBuilders.standaloneSetup(app.getBean(RivalController.class)).build();
    var contract = new ContractResponses(mvc);
    var failure = status(contract, failed);
    assertEquals(FAILED, failure.required("status").asString());
    assertEquals("Portion processing failed", failure.required("failure").asString());
    for (var id : List.of(healthy, winner)) {
      var result = status(contract, id);
      assertEquals("completed", result.required("status").asString());
      var answer = result.required("answer");
      assertEquals(id.equals(winner), answer.required("playerWins").asBoolean());
      assertEquals(id.equals(winner), answer.required("reason").isNull());
      assertEquals(id.equals(winner), answer.required("changes").isEmpty());
    }
    contract.verifyResponses(root);
  }

  private static JsonNode status(ContractResponses contract, UUID id) throws Exception {
    var response = contract.capture(get(RivalController.ROOT + "/" + id));
    assertEquals(200, response.getStatus(), id.toString());
    return JSON.readTree(response.getContentAsString());
  }

  // Seed 1 leader returned by following the engine's recommendations from the empty game.
  private static Game winningGame() {
    var autumn = new Plan(List.of("BA", "TB"), "half", "sync");
    var winter = new Plan(List.of("CA", "BA", "TB"), "full", "spread");
    var spring = new Plan(List.of("CA", "BA", "TA", "TB"), "half", "sync");
    var summer = new Plan(List.of("CA", "BA", "BS", "TA", "TB"), "half", "sync");
    var finale =
        new Plan(List.of("CA", "BA", "BB", "BS", "TA", "TB", "WA", "WB"), "full", "spread");
    return new Game(List.of(autumn, winter, spring, summer), finale, 1);
  }

  @Test
  @Order(7)
  void cancellation() throws Exception {
    var id = submit("cancel");
    await(() -> runs.get(id).done() > 0);
    assertEquals("cancelled", runs.cancel(id).status());
    assertEquals(1, runs.get(id).round());
  }

  @Test
  @Order(8)
  void simultaneousKeys() throws Exception {
    try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
      var first = pool.submit(() -> submit("same"));
      var second = pool.submit(() -> submit("same"));
      assertEquals(first.get(), second.get());
      runs.cancel(first.get());
    }
    var last = workers.getLast();
    last.destroy();
    last.waitFor();
    assertEquals(1, runs.get(submit("cancel")).round());
  }

  @SuppressWarnings("unchecked")
  private void send(String topic, String value) {
    KafkaTemplate<String, String> kafka = app.getBean(KafkaTemplate.class);
    kafka.send(topic, 0, "test", value).join();
  }

  @Test
  @Order(9)
  void duplicateAndReverse() throws Exception {
    try (var consumer =
        new KafkaConsumer<String, String>(
            Map.of(
                "bootstrap.servers",
                broker.getBootstrapServers(),
                "group.id",
                "reverse",
                "auto.offset.reset",
                "earliest",
                "key.deserializer",
                "org.apache.kafka.common.serialization.StringDeserializer",
                "value.deserializer",
                "org.apache.kafka.common.serialization.StringDeserializer"))) {
      consumer.subscribe(List.of(PORTIONS));
      verifyRecovery(consumer);
      var id = submit("reverse");
      assertEquals(7, id.version(), "PostgreSQL run ID");
      while (runs.get(id).answer() == null) {
        var state = runs.get(id);
        var tasks = collect(consumer, state, null).tasks();
        for (var work : tasks.descendingMap().values()) {
          for (int copy = 0; copy < 2; copy++) {
            send(RESULTS, JSON.writeValueAsString(work.run()));
          }
        }
        await(() -> runs.get(id).answer() != null || runs.get(id).round() > state.round());
      }
      check(id);
      jdbc.update(
          """
          UPDATE run_record SET terminal_at=terminal_at-interval '8 days' WHERE run_id=?
          """,
          id);
      await(
          () ->
              jdbc.queryForList("SELECT run_id FROM run_record WHERE run_id=?", UUID.class, id)
                  .isEmpty());
      assertEquals(
          0,
          jdbc.queryForObject("SELECT count(*) FROM rival_work WHERE run_id=?", Integer.class, id));
    }
  }

  private void verifyRecovery(KafkaConsumer<String, String> consumer) throws Exception {
    var id = submit("missing");
    var round = collect(consumer, runs.get(id), null);
    var tasks = round.tasks();
    int partitions = PARTITIONS;
    assertTrue(tasks.size() >= partitions, "At least one portion per partition");
    for (int i = 0; i < partitions; i++) {
      int count = Collections.frequency(round.partitions().values(), i);
      assertTrue(Math.abs(count - (double) tasks.size() / partitions) < 1, "Partition " + i);
    }
    var first = Objects.requireNonNull(tasks.pollFirstEntry()).getValue();
    var incomplete = envelope(tasks.firstEntry().getValue());
    incomplete.putArray("slices");
    // Both results go to partition zero. Seeing the valid one means the invalid one was read.
    send(RESULTS, incomplete.toString());
    send(RESULTS, JSON.writeValueAsString(first.run()));
    await(() -> runs.get(id).done() == 1);
    jdbc.update("UPDATE rival_run SET touched=now()-interval '3 minutes' WHERE run_id=?", id);
    runs.recover();
    var pending = new HashSet<>(tasks.keySet());
    await(
        () -> {
          for (var record : consumer.poll(Duration.ofMillis(200))) {
            var task = JSON.readValue(record.value(), Work.class);
            if (id.equals(task.id())) {
              assertTrue(pending.remove(task.portion()), "Only missing work is reissued");
            }
          }
          return pending.isEmpty();
        });
    var incompatible = envelope(tasks.firstEntry().getValue()).put("version", "other");
    send(RESULTS, incompatible.toString());
    await(() -> FAILED.equals(runs.get(id).status()));
    assertEquals("Incompatible rival rules", runs.get(id).failure(), "Rules mismatch");
  }

  private record Round(NavigableMap<Integer, Work> tasks, Map<Integer, Integer> partitions) {}

  private static Round collect(
      KafkaConsumer<String, String> consumer, RivalRepository.State state, @Nullable String parent)
      throws InterruptedException {
    var id = state.id();
    var tasks = new TreeMap<Integer, Work>();
    var partitions = new HashMap<Integer, Integer>();
    await(
        () -> {
          for (var record : consumer.poll(Duration.ofMillis(200))) {
            var node = JSON.readTree(record.value());
            if (id.toString().equals(node.path("id").asString())
                && state.round() == node.path("round").asInt()) {
              if (parent != null) {
                var header =
                    Objects.requireNonNull(record.headers().lastHeader(RivalCoordinator.TRACE));
                assertEquals(parent, new String(header.value(), StandardCharsets.UTF_8));
              }
              var work = JSON.treeToValue(node, Work.class);
              tasks.put(work.portion(), work);
              partitions.putIfAbsent(work.portion(), record.partition());
            }
          }
          return tasks.size() == state.total();
        });
    return new Round(tasks, partitions);
  }

  @Test
  @Order(10)
  void telemetryAcrossRecoveryAndRestart() throws Exception {
    assertEquals(0, jdbc.queryForObject("SELECT count(traceparent) FROM rival_run", Integer.class));
    app.close();
    assertEquals(0, receiver.requests());
    profile = "telemetry";
    start(broker.getBootstrapServers());
    UUID id;
    String parent;
    try (var probe =
        new KafkaConsumer<String, String>(
            Map.of(
                "bootstrap.servers",
                broker.getBootstrapServers(),
                "group.id",
                "rival-workers",
                "enable.auto.commit",
                false),
            new StringDeserializer(),
            new StringDeserializer())) {
      await(() -> !probe.partitionsFor(PORTIONS).isEmpty());
      var partitions =
          probe.partitionsFor(PORTIONS).stream()
              .map(p -> new TopicPartition(p.topic(), p.partition()))
              .toList();
      probe.assign(partitions);
      probe.seekToBeginning(partitions);
      var ends = probe.endOffsets(partitions);
      await(
          () -> {
            for (var record : probe.poll(Duration.ofMillis(200))) {
              Assertions.assertNull(record.headers().lastHeader(RivalCoordinator.TRACE));
            }
            return ends.entrySet().stream()
                .allMatch(e -> probe.position(e.getKey()) == e.getValue());
          });
      // Skip the earlier tests' unconsumed work when restarting the real worker.
      probe.commitSync();
      id = submit("traced");
      parent = Objects.requireNonNull(app.getBean(RivalRepository.class).traceparent(id));
      assertTrue(parent.matches("00-[0-9a-f]{32}-[0-9a-f]{16}-[0-9a-f]{2}"), parent);
      var state = runs.get(id);
      collect(probe, state, parent);
      jdbc.update("UPDATE rival_run SET touched=now()-interval '3 minutes' WHERE run_id=?", id);
      probe.endOffsets(partitions).forEach(probe::seek);
      runs.recover();
      collect(probe, state, parent);
    }
    var process = worker();
    await(() -> runs.get(id).round() == 2);
    app.close();
    start(broker.getBootstrapServers());
    check(id);
    app.close();
    process.destroy();
    process.waitFor();
    receiver.verify(parent);
  }

  @Test
  @Order(11)
  void unreachableTelemetry() throws Exception {
    profile = "telemetry";
    app.close();
    receiver.stop();
    start(broker.getBootstrapServers());
    worker();
    check(submit("absent"));
    Assertions.assertTimeout(Duration.ofSeconds(15), app::close);
  }
}
