// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.result.internal;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

@ConfigurationProperties("kilovista.result.retention")
public record ResultRetentionProperties(
    @DefaultValue("true") boolean enabled,
    @DefaultValue("P7D") Duration maxAge,
    @DefaultValue("500") int maxRuns,
    @DefaultValue("PT1H") Duration minAge) {
  public ResultRetentionProperties {
    if (maxAge.isNegative() || minAge.isNegative()) {
      throw new IllegalArgumentException("Retention ages cannot be negative");
    }
    if (maxRuns < 0) {
      throw new IllegalArgumentException("Retained run count cannot be negative");
    }
  }
}
