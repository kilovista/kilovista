// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.rival.internal;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.kilovista.result.api.JobResults;
import java.util.UUID;
import java.util.function.Function;
import org.jspecify.annotations.Nullable;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.server.ResponseStatusException;

public final class RivalProgressFixture {
  private RivalProgressFixture() {}

  public static MockMvc create(JobResults results, Function<UUID, @Nullable String> status) {
    RivalCoordinator coordinator = mock(RivalCoordinator.class);
    when(coordinator.get(any()))
        .thenAnswer(
            call -> {
              if (status.apply(call.getArgument(0)) == null) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND);
              }
              return mock(RivalRepository.State.class);
            });
    return MockMvcBuilders.standaloneSetup(new RivalController(coordinator, results)).build();
  }
}
