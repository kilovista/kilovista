// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.rival.internal;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.kilovista.result.api.JobProgress;
import com.kilovista.result.api.RunStatus;
import java.util.UUID;
import java.util.function.Function;
import org.jspecify.annotations.Nullable;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

public final class RivalProgressFixture {
  private RivalProgressFixture() {}

  public static MockMvc create(JobProgress results, Function<UUID, @Nullable RunStatus> status) {
    RivalCoordinator coordinator = mock(RivalCoordinator.class);
    when(coordinator.get(any()))
        .thenAnswer(
            call -> {
              if (status.apply(call.getArgument(0)) == null) {
                throw new RivalCoordinator.Missing();
              }
              return mock(RivalRepository.State.class);
            });
    return MockMvcBuilders.standaloneSetup(new RivalController(coordinator, results)).build();
  }
}
