// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.rival.internal;

import com.kilovista.result.api.JobProgress;
import java.util.UUID;
import java.util.regex.Pattern;
import org.jspecify.annotations.Nullable;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

/** Run-scoped SSE replay of committed progress snapshots. */
final class ProgressResponse {
  private static final long MAX_EVENT_ID = 9_007_199_254_740_991L;

  private static final Pattern DIGITS = Pattern.compile("[0-9]+");

  static final class BadCursor extends IllegalArgumentException {
    private static final long serialVersionUID = 1L;

    BadCursor(IllegalArgumentException cause) {
      super(cause);
    }
  }

  private ProgressResponse() {}

  static ResponseEntity<StreamingResponseBody> response(
      JobProgress streams, UUID id, @Nullable String lastEventId) {
    Cursor cursor;
    try {
      cursor = cursor(id, lastEventId);
    } catch (IllegalArgumentException malformed) {
      throw new BadCursor(malformed);
    }
    return ResponseEntity.ok()
        .contentType(MediaType.TEXT_EVENT_STREAM)
        .header("Cache-Control", "no-cache")
        .header("X-Accel-Buffering", "no")
        .body(output -> streams.write(id, cursor.after(), cursor.resetReason(), output));
  }

  private static Cursor cursor(UUID runId, @Nullable String header) {
    if (header == null || header.isEmpty()) {
      return new Cursor(0, null);
    }
    int separator = header.lastIndexOf(':');
    if (separator < 0) {
      throw new IllegalArgumentException("Progress cursor is malformed");
    }
    String value = header.substring(0, separator);
    UUID cursorRunId = UUID.fromString(value);
    if (cursorRunId.version() != 7 || !cursorRunId.toString().equals(value)) {
      throw new IllegalArgumentException("Progress cursor requires a lowercase UUIDv7");
    }
    long eventId = parseEventId(header.substring(separator + 1));
    if (!cursorRunId.equals(runId)) {
      return new Cursor(0, "CURSOR_RUN_MISMATCH");
    }
    return new Cursor(eventId, null);
  }

  private static long parseEventId(String number) {
    if (!DIGITS.matcher(number).matches()) {
      throw new IllegalArgumentException("Progress cursor is malformed");
    }
    try {
      long value = Long.parseLong(number);
      if (value > MAX_EVENT_ID) {
        throw new IllegalArgumentException("Progress cursor exceeds the maximum event ID");
      }
      return value;
    } catch (NumberFormatException exception) {
      throw new IllegalArgumentException("Progress cursor is malformed", exception);
    }
  }

  private record Cursor(long after, @Nullable String resetReason) {}
}
