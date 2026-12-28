// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.result.internal;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.asyncDispatch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.kilovista.result.api.RunStatus;
import java.time.Duration;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@SuppressWarnings({
  "PMD.UnitTestAssertionsShouldIncludeMessage",
  "PMD.UnitTestContainsTooManyAsserts",
  "PMD.UnitTestShouldIncludeAssert",
  "PMD.AvoidDuplicateLiterals"
})
class ProgressStreamTest {
  private static final String RUN_ID = "018f7e2a-4b1c-7abc-8def-0123456789ab";

  private static final UUID ID = UUID.fromString(RUN_ID);

  private RunProgressRepository repository;

  private MockMvc mvc;

  @BeforeEach
  void prepare() {
    repository = mock(RunProgressRepository.class);

    RunProgressStreamService streams =
        new RunProgressStreamService(repository, Duration.ZERO, Duration.ZERO);
    mvc =
        com.kilovista.rival.internal.RivalProgressFixture.create(
            new StoredJobResults(
                mock(org.springframework.jdbc.core.JdbcTemplate.class), repository, streams),
            repository::status);
  }

  @Test
  void replaysCommittedSnapshotsWithRunScopedIdsAndSchemaPayloads() throws Exception {
    when(repository.status(ID)).thenReturn(running());
    when(repository.findAfter(ID, 0, 100))
        .thenReturn(List.of(event(1, RunStatus.RUNNING), event(2, RunStatus.COMPLETED)));

    MvcResult pending =
        mvc.perform(get("/api/v1/campaign/rivals/{runId}/progress", RUN_ID))
            .andExpect(status().isOk())
            .andReturn();
    MvcResult complete = mvc.perform(asyncDispatch(pending)).andReturn();
    String[] frames = complete.getResponse().getContentAsString().split("\\n\\n", -1);

    assertEquals("text/event-stream", complete.getResponse().getContentType());
    assertEquals(3, frames.length);
    assertTrue(frames[0].startsWith("id: " + RUN_ID + ":1\nevent: snapshot\ndata: "));
    assertTrue(frames[1].startsWith("id: " + RUN_ID + ":2\nevent: snapshot\ndata: "));
    JsonNode first = payload(frames[0]);
    JsonNode last = payload(frames[1]);
    assertEquals(1, first.required("eventId").asInt());
    assertEquals(RUN_ID, first.required("runId").stringValue());
    assertEquals("running", first.required("status").stringValue());
    assertEquals("completed", last.required("status").stringValue());
    assertTrue(last.required("terminal").asBoolean());
  }

  @Test
  void reconnectReplaysOnlyEventsAfterCommittedCursor() throws Exception {
    long lastId = 43;
    long completedId = 44;
    when(repository.status(ID)).thenReturn(running());
    when(repository.cursorState(ID, lastId))
        .thenReturn(new RunProgressRepository.CursorState(completedId, lastId, true));
    when(repository.findAfter(ID, lastId, 100))
        .thenReturn(List.of(event(completedId, RunStatus.COMPLETED)));

    MvcResult pending =
        mvc.perform(
                get("/api/v1/campaign/rivals/{runId}/progress", RUN_ID)
                    .header("Last-Event-ID", RUN_ID + ":" + lastId))
            .andExpect(status().isOk())
            .andReturn();
    String body =
        mvc.perform(asyncDispatch(pending)).andReturn().getResponse().getContentAsString();

    assertTrue(body.startsWith("id: " + RUN_ID + ":" + completedId + "\n"));
    assertEquals(1, body.split("event: snapshot", -1).length - 1);
    assertEquals("completed", payload(body).required("status").stringValue());
  }

  @Test
  void expiredCursorResets() throws Exception {
    long cursor = 10;
    long oldest = 42;
    when(repository.status(ID)).thenReturn(running());
    when(repository.cursorState(ID, cursor))
        .thenReturn(new RunProgressRepository.CursorState(44, oldest, false));
    when(repository.reserveResetId(ID, cursor)).thenReturn(45L);

    MvcResult complete = streamAfter(RUN_ID + ":" + cursor);
    assertReset(complete, "CURSOR_EXPIRED", 45);
  }

  @Test
  void missingRetainedCursorResetsWithoutReplayingLaterEvents() throws Exception {
    when(repository.status(ID)).thenReturn(running());
    when(repository.cursorState(ID, 43))
        .thenReturn(new RunProgressRepository.CursorState(44, 42L, false));
    when(repository.reserveResetId(ID, 43)).thenReturn(45L);

    assertReset(streamAfter(RUN_ID + ":43"), "CURSOR_MISSING", 45);
  }

  @Test
  void cursorBeyondCommittedHistoryResetsAfterRestart() throws Exception {
    long cursor = 43;
    when(repository.status(ID)).thenReturn(running());
    when(repository.cursorState(ID, cursor))
        .thenReturn(new RunProgressRepository.CursorState(42, 42L, false));
    when(repository.reserveResetId(ID, cursor)).thenReturn(44L);

    MvcResult reset = streamAfter(RUN_ID + ":" + cursor);
    assertReset(reset, "SERVER_RESTARTED", 44);
    assertTrue(
        payload(reset.getResponse().getContentAsString()).required("eventId").longValue() > cursor);
  }

  @Test
  void otherRunCursorResetsForRequestedRun() throws Exception {
    String other = "018f7e2a-4b1c-7abc-8def-0123456789b0";
    long cursor = 44;
    when(repository.status(ID)).thenReturn(running());
    when(repository.reserveResetId(ID, 0)).thenReturn(45L);

    assertReset(streamAfter(other + ":" + cursor), "CURSOR_RUN_MISMATCH", 45);
    verify(repository).reserveResetId(ID, 0);
  }

  @Test
  void duplicateReplayKeepsTheSameRunAndEventIdentity() throws Exception {
    long eventId = 44;
    when(repository.status(ID)).thenReturn(running());
    when(repository.cursorState(ID, eventId - 1))
        .thenReturn(new RunProgressRepository.CursorState(eventId, eventId - 1, true));
    when(repository.findAfter(ID, eventId - 1, 100))
        .thenReturn(List.of(event(eventId, RunStatus.COMPLETED)));

    MvcResult first = streamAfter(RUN_ID + ":" + (eventId - 1));
    MvcResult second = streamAfter(RUN_ID + ":" + (eventId - 1));
    Set<String> applied = new HashSet<>();
    applied.add(frameId(first.getResponse().getContentAsString()));
    applied.add(frameId(second.getResponse().getContentAsString()));
    assertEquals(1, applied.size());
  }

  @Test
  void replayEventIdentifiersIncreaseWithinRun() throws Exception {
    when(repository.status(ID)).thenReturn(running());
    when(repository.findAfter(ID, 0, 100))
        .thenReturn(
            List.of(
                event(42, RunStatus.RUNNING),
                event(43, RunStatus.RUNNING),
                event(44, RunStatus.COMPLETED)));

    MvcResult pending =
        mvc.perform(get("/api/v1/campaign/rivals/{runId}/progress", RUN_ID)).andReturn();
    String body =
        mvc.perform(asyncDispatch(pending)).andReturn().getResponse().getContentAsString();
    List<Long> ids =
        List.of(body.split("\\n\\n", -1)).stream()
            .filter(frame -> frame.startsWith("id: "))
            .map(ProgressStreamTest::frameId)
            .map(value -> Long.parseLong(value.substring(value.lastIndexOf(':') + 1)))
            .toList();
    assertEquals(List.of(42L, 43L, 44L), ids);
  }

  @Test
  void retentionSettingsMatchReplayMinimums() {
    assertEquals(1000, RunProgressRepository.ACTIVE_RETENTION);
    assertEquals(24, RunProgressRepository.TERMINAL_RETENTION_HOURS);
  }

  @Test
  void pollsUntilAnotherCommittedSnapshotAppears() throws Exception {
    when(repository.status(ID)).thenReturn(running());
    when(repository.findAfter(ID, 0, 100))
        .thenReturn(List.of())
        .thenReturn(List.of(event(1, RunStatus.RUNNING)));
    when(repository.findAfter(ID, 1, 100)).thenReturn(List.of(event(2, RunStatus.COMPLETED)));

    MvcResult pending =
        mvc.perform(get("/api/v1/campaign/rivals/{runId}/progress", RUN_ID))
            .andExpect(status().isOk())
            .andReturn();
    String body =
        mvc.perform(asyncDispatch(pending)).andReturn().getResponse().getContentAsString();

    assertEquals(2, body.split("event: snapshot", -1).length - 1);
    assertTrue(body.contains(": keep-alive\n\n"));
  }

  @ParameterizedTest
  @EnumSource(
      value = RunStatus.class,
      names = {"COMPLETED", "FAILED", "CANCELLED"})
  void deliversTerminalSnapshotCommittedBetweenPageAndStatusReads(RunStatus status)
      throws Exception {
    var last = event(2, status);
    when(repository.status(ID)).thenReturn(status.databaseValue());
    when(repository.cursorState(ID, 1))
        .thenReturn(new RunProgressRepository.CursorState(1, 1L, true));
    when(repository.findAfter(ID, 1, 100)).thenReturn(List.of()).thenReturn(List.of(last));
    when(repository.findAfter(ID, 1, 1)).thenReturn(List.of(last));

    String body = streamAfter(RUN_ID + ":1").getResponse().getContentAsString();
    assertEquals(1, body.split("event: snapshot", -1).length - 1);
    JsonNode snapshot = payload(body);
    assertTrue(snapshot.required("terminal").asBoolean());
    assertEquals(status.databaseValue(), snapshot.required("status").stringValue());

    when(repository.cursorState(ID, 2))
        .thenReturn(new RunProgressRepository.CursorState(2, 1L, true));
    assertEquals("", streamAfter(RUN_ID + ":2").getResponse().getContentAsString());
  }

  @Test
  void rejectsUnknownRunAndMalformedCursorBeforeOpeningStream() throws Exception {
    mvc.perform(get("/api/v1/campaign/rivals/{runId}/progress", RUN_ID))
        .andExpect(status().isNotFound());
    when(repository.status(ID)).thenReturn(running());
    mvc.perform(
            get("/api/v1/campaign/rivals/{runId}/progress", RUN_ID)
                .header("Last-Event-ID", RUN_ID + ":not-a-number"))
        .andExpect(status().isBadRequest());
    mvc.perform(
            get("/api/v1/campaign/rivals/{runId}/progress", RUN_ID)
                .header("Last-Event-ID", RUN_ID + ":9007199254740991"))
        .andExpect(status().isBadRequest());
  }

  private static JsonNode payload(String frame) {
    return JsonMapper.builder().build().readTree(frame.substring(frame.indexOf("data: ") + 6));
  }

  private MvcResult streamAfter(String cursor) throws Exception {
    MvcResult pending =
        mvc.perform(
                get("/api/v1/campaign/rivals/{runId}/progress", RUN_ID)
                    .header("Last-Event-ID", cursor))
            .andExpect(status().isOk())
            .andReturn();
    return mvc.perform(asyncDispatch(pending)).andReturn();
  }

  private static void assertReset(MvcResult result, String reason, long eventId) throws Exception {
    String frame = result.getResponse().getContentAsString();
    JsonNode data = payload(frame);
    assertTrue(frame.startsWith("id: " + RUN_ID + ":" + eventId + "\nevent: reset\n"));
    assertEquals("reset", data.required("kind").stringValue());
    assertEquals(reason, data.required("resetReason").stringValue());
    assertTrue(data.required("progress").isNull());
    assertEquals(eventId, data.required("eventId").longValue());
    assertEquals(RUN_ID, data.required("runId").stringValue());
  }

  @Test
  void rejectsUnknownRunStatus() {
    assertThrows(IllegalArgumentException.class, () -> RunStatus.fromDatabase("unknown"));
  }

  private static String frameId(String frame) {
    return frame.substring(4, frame.indexOf('\n'));
  }

  private static RunProgressEvent event(long eventId, RunStatus status) {
    return new RunProgressEvent(
        ID, eventId, status, status == RunStatus.COMPLETED ? 1 : 0, 1, ContractProgress.PARAMETERS);
  }

  @Test
  void resetAfterAllEventsArePruned() throws Exception {
    when(repository.status(ID)).thenReturn("cancelled");
    when(repository.cursorState(ID, 42))
        .thenReturn(new RunProgressRepository.CursorState(42, null, false));
    when(repository.reserveResetId(ID, 42)).thenReturn(43L);
    assertReset(streamAfter(RUN_ID + ":42"), "CURSOR_EXPIRED", 43);
  }

  @Test
  void invalidProgressBoundsAreRejectedBeforeQuerying() {
    var events = new RunProgressRepository(mock(org.springframework.jdbc.core.JdbcTemplate.class));
    org.junit.jupiter.api.Assertions.assertThrows(
        IllegalArgumentException.class, () -> events.reserveResetId(ID, -1));
    org.junit.jupiter.api.Assertions.assertThrows(
        IllegalArgumentException.class, () -> events.findAfter(ID, -1, 1));
    org.junit.jupiter.api.Assertions.assertThrows(
        IllegalArgumentException.class, () -> events.findAfter(ID, 0, 0));
  }

  private static String running() {
    return "running";
  }
}
