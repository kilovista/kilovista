// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.rival.internal;

import com.kilovista.engine.RivalMatch;
import com.kilovista.engine.RivalMatch.Game;
import com.kilovista.engine.RivalMatch.Result;
import com.kilovista.engine.RivalMatch.Step;
import com.kilovista.engine.RivalMatch.Work;
import com.kilovista.result.api.JobResults.Snapshot;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.MapperFeature;
import tools.jackson.databind.json.JsonMapper;

@Component
record RivalRepository(JdbcTemplate jdbc) {
  static final JsonMapper JSON =
      JsonMapper.builder()
          .disable(DeserializationFeature.ACCEPT_FLOAT_AS_INT)
          .disable(MapperFeature.ALLOW_COERCION_OF_SCALARS)
          .enable(
              DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES,
              DeserializationFeature.FAIL_ON_MISSING_CREATOR_PROPERTIES,
              DeserializationFeature.FAIL_ON_NULL_CREATOR_PROPERTIES)
          .build();

  private static final String PENDING =
      """
      SELECT task FROM rival_work JOIN rival_run USING(run_id,round)
      LEFT JOIN rival_result USING(run_id,round,portion)
      WHERE run_id=? AND result IS NULL
      """;

  record State(
      UUID id,
      String status,
      int round,
      int plansStart,
      int plansLeft,
      int bestSafe,
      int bestDays,
      int done,
      int total,
      String version,
      @Nullable JsonNode answer,
      @Nullable String failure) {
    Snapshot snapshot() {
      return new Snapshot(round, plansStart, plansLeft, bestSafe, bestDays);
    }
  }

  @Nullable String traceparent(UUID id) {
    // A delayed publication may outlive its run.
    return jdbc.queryForObject(
        "SELECT max(traceparent) FROM rival_run WHERE run_id=?", String.class, id);
  }

  @Nullable UUID lockRequest(String key) {
    // Serialize first use of a key even before its row exists. Always compare the full key.
    jdbc.queryForObject(
        "SELECT pg_advisory_xact_lock(hashtextextended(?, 31928761))", Object.class, key);
    return jdbc
        .queryForList(
            "SELECT run_id FROM rival_run WHERE request_key=? FOR UPDATE", UUID.class, key)
        .stream()
        .findFirst()
        .orElse(null);
  }

  void insert(UUID id, String key, Game game, @Nullable String traceparent) {
    jdbc.update(
        "INSERT INTO rival_run(run_id,request_key,game,version,traceparent) VALUES (?,?,?,?,?)",
        id,
        key,
        JSON.writeValueAsString(game),
        RivalMatch.VERSION,
        traceparent);
  }

  Game game(UUID id) {
    return JSON.readValue(
        Objects.requireNonNull(
            jdbc.queryForObject("SELECT game FROM rival_run WHERE run_id=?", String.class, id)),
        Game.class);
  }

  Optional<State> find(UUID id) {
    return jdbc
        .query(
            """
            SELECT * FROM rival_run JOIN run_state USING(run_id) WHERE run_id=?
            """,
            (row, i) -> {
              String answer = row.getString("answer");
              return new State(
                  id,
                  row.getString("status"),
                  row.getInt("round"),
                  row.getInt("plans_start"),
                  row.getInt("plans_left"),
                  row.getInt("best_safe"),
                  row.getInt("best_days"),
                  row.getInt("done"),
                  row.getInt("total"),
                  row.getString("version"),
                  answer == null ? null : JSON.readTree(answer),
                  row.getString("failure"));
            },
            id)
        .stream()
        .findFirst();
  }

  void finish(UUID id, @Nullable String answer, @Nullable String failure) {
    jdbc.update("UPDATE rival_run SET answer=?,failure=? WHERE run_id=?", answer, failure, id);
    jdbc.update("DELETE FROM rival_work WHERE run_id=?", id);
  }

  // This and the recovery sweep use the same definition of an outstanding assignment.
  @Nullable String pending(UUID id, int round, int portion) {
    return jdbc
        .queryForList(PENDING + " AND round=? AND portion=?", String.class, id, round, portion)
        .stream()
        .findFirst()
        .orElse(null);
  }

  boolean store(Result result) {
    int inserted =
        jdbc.update(
            "INSERT INTO rival_result VALUES (?,?,?,?) ON CONFLICT DO NOTHING",
            result.id(),
            result.round(),
            result.portion(),
            JSON.writeValueAsString(result));
    if (inserted == 0) {
      return false;
    }
    jdbc.update("UPDATE rival_run SET touched=now(),done=done+1 WHERE run_id=?", result.id());
    return true;
  }

  List<List<Result>> rounds(UUID id, int count) {
    var rounds = new ArrayList<List<Result>>();
    for (int round = 1; round <= count; round++) {
      rounds.add(
          jdbc.query(
              "SELECT result FROM rival_result WHERE run_id=? AND round=?",
              (row, i) -> JSON.readValue(row.getString(1), Result.class),
              id,
              round));
    }
    return rounds;
  }

  void updateScore(UUID id, Step step) {
    jdbc.update(
        "UPDATE rival_run SET plans_start=?,plans_left=?,best_safe=?,best_days=? WHERE run_id=?",
        step.start(),
        step.left(),
        step.bestSafe(),
        step.days(),
        id);
  }

  void startRound(UUID id, List<Work> work) {
    jdbc.update(
        "UPDATE rival_run SET round=round+1,done=0,total=?,touched=now() WHERE run_id=?",
        work.size(),
        id);
    jdbc.batchUpdate(
        "INSERT INTO rival_work VALUES (?,?,?,?)",
        work.stream()
            .map(w -> new Object[] {id, w.round(), w.portion(), JSON.writeValueAsString(w)})
            .toList());
  }

  List<UUID> stalled() {
    return jdbc.query(
        """
        SELECT run_id FROM rival_run JOIN run_state USING(run_id)
        WHERE terminal_at IS NULL AND touched<=now()-interval '2 minutes'
        """,
        (row, index) -> row.getObject(1, UUID.class));
  }

  List<Work> claimRetry(UUID id) {
    int claimed =
        jdbc.update(
            """
        UPDATE rival_run SET touched=now() WHERE run_id=? AND touched<=now()-interval '2 minutes'
        """,
            id);
    if (claimed == 0) {
      return List.of();
    }
    return jdbc.query(PENDING, (row, i) -> JSON.readValue(row.getString(1), Work.class), id);
  }
}
