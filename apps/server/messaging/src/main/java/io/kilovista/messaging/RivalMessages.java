// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package io.kilovista.messaging;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import org.apache.kafka.clients.ClientDnsLookup;
import org.apache.kafka.clients.ClientUtils;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.apache.kafka.common.KafkaException;
import org.apache.kafka.common.header.Headers;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.MapperFeature;
import tools.jackson.databind.json.JsonMapper;

/** Wire policy shared by the server and worker. The engine does not depend on this module. */
public final class RivalMessages {
  public static final String WORK = "rival.portions";
  public static final String RESULTS = "rival.results";
  public static final String FAILED = "rival.portions.dlt";
  public static final String QUARANTINE = "rival.quarantine";
  public static final String TRACE = "traceparent";
  private static final String ATTEMPT_HEADER = "rival-attempt";

  public static final JsonMapper JSON =
      JsonMapper.builder()
          .disable(DeserializationFeature.ACCEPT_FLOAT_AS_INT)
          .disable(MapperFeature.ALLOW_COERCION_OF_SCALARS)
          .enable(
              DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES,
              DeserializationFeature.FAIL_ON_MISSING_CREATOR_PROPERTIES,
              DeserializationFeature.FAIL_ON_NULL_CREATOR_PROPERTIES,
              DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
          .build();

  private RivalMessages() {}

  public static boolean resolved(List<String> servers) {
    try {
      ClientUtils.parseAndValidateAddresses(servers, ClientDnsLookup.USE_ALL_DNS_IPS);
      return true;
    } catch (KafkaException unavailable) {
      return false;
    }
  }

  public static ProducerRecord<String, String> portion(
      UUID id,
      int round,
      int portion,
      int attempt,
      String task,
      @Nullable String parent,
      int partitions) {
    int partition = Math.floorMod(id.hashCode() + (long) portion, partitions);
    var message = new ProducerRecord<>(WORK, partition, id + ":" + round + ":" + portion, task);
    message
        .headers()
        .add(ATTEMPT_HEADER, ByteBuffer.allocate(Integer.BYTES).putInt(attempt).array());
    if (parent != null) {
      message.headers().add(TRACE, parent.getBytes(StandardCharsets.UTF_8));
    }
    return message;
  }

  /** Untagged messages predate attempt tracking and belong only to the initial delivery. */
  public static int attempt(Headers headers) {
    var header = headers.lastHeader(ATTEMPT_HEADER);
    if (header == null) {
      return 0;
    }
    var value = header.value();
    return value == null || value.length != Integer.BYTES ? -1 : ByteBuffer.wrap(value).getInt();
  }
}
