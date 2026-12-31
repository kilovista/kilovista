// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.result.internal;

import io.micrometer.core.instrument.MeterRegistry;
import java.time.Clock;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.EnableScheduling;

@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(ResultRetentionProperties.class)
@EnableScheduling
class RunRetentionConfiguration {
  @Bean
  RunRetentionService runRetentionService(JdbcTemplate jdbc, ResultRetentionProperties properties) {
    return new RunRetentionService(new RunRetentionRepository(jdbc), properties, Clock.systemUTC());
  }

  @Bean
  RunRetentionScheduler runRetentionScheduler(
      RunRetentionService retention, MeterRegistry metrics) {
    return new RunRetentionScheduler(retention, metrics);
  }
}
