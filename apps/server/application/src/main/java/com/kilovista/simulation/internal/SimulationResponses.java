// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.simulation.internal;

import com.kilovista.engine.RivalMatch;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.SequencedMap;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Semaphore;
import java.util.function.Supplier;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.context.request.WebRequest;
import tools.jackson.databind.json.JsonMapper;

/** Coalesce equal requests while allowing independent calculations and immediate warm reads. */
final class SimulationResponses {
  // Bump when a representation changes without a change to the scoring rules.
  private static final String VERSION = "simulation-2-rules-" + RivalMatch.VERSION;

  private static final JsonMapper JSON = JsonMapper.builder().build();

  private final int entries;
  private final int byteLimit;
  private int bytes;
  private final Semaphore slots;
  private final SequencedMap<String, ResponseEntity<byte[]>> cache;
  private final Map<String, CompletableFuture<ResponseEntity<byte[]>>> pending =
      new LinkedHashMap<>();

  SimulationResponses(int entries, int byteLimit, int parallelism) {
    this.entries = entries;
    this.byteLimit = byteLimit;
    slots = new Semaphore(parallelism, true);
    cache = new LinkedHashMap<>(entries, 1, true);
  }

  /** The key must contain only validated inputs and identify the complete representation. */
  ResponseEntity<byte[]> get(WebRequest request, String key, Supplier<?> calculate) {
    String tag = "W/\"" + VERSION + "-" + key + "\"";
    if (request.checkNotModified(tag)) {
      return ResponseEntity.status(304).eTag(tag).cacheControl(CacheControl.noCache()).build();
    }
    CompletableFuture<ResponseEntity<byte[]>> future;
    boolean owner;
    synchronized (cache) {
      var ready = cache.get(key);
      if (ready != null) {
        return ready;
      }
      future = pending.get(key);
      if (future == null) {
        owner = true;
        future = new CompletableFuture<>();
        pending.put(key, future);
      } else {
        owner = false;
      }
    }
    if (owner) {
      // Execute on this request thread. The future propagates failures to all waiters.
      slots.acquireUninterruptibly();
      try {
        future.completeAsync(() -> load(key, tag, calculate), Runnable::run);
      } finally {
        synchronized (cache) {
          pending.remove(key);
        }
        slots.release();
      }
    }
    return future.join();
  }

  private ResponseEntity<byte[]> load(String key, String tag, Supplier<?> calculate) {
    var body = JSON.writeValueAsBytes(calculate.get());
    var response =
        ResponseEntity.ok()
            .cacheControl(CacheControl.noCache())
            .eTag(tag)
            .contentType(MediaType.APPLICATION_JSON)
            .body(body);
    synchronized (cache) {
      remember(key, response, body.length);
    }
    return response;
  }

  private void remember(String key, ResponseEntity<byte[]> response, int size) {
    if (size > byteLimit) {
      return;
    }
    while (cache.size() >= entries || bytes + size > byteLimit) {
      var removed = Objects.requireNonNull(cache.pollFirstEntry());
      bytes -= Objects.requireNonNull(removed.getValue().getBody()).length;
    }
    cache.put(key, response);
    bytes += size;
  }
}
