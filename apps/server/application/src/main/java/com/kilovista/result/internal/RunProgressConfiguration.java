// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.result.internal;

import com.kilovista.result.api.JobResults;
import jakarta.annotation.PreDestroy;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.task.SimpleAsyncTaskExecutor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.servlet.config.annotation.AsyncSupportConfigurer;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/** Connects committed progress reads to the run-progress endpoint. */
@Configuration(proxyBeanMethods = false)
class RunProgressConfiguration implements WebMvcConfigurer {
  private final SimpleAsyncTaskExecutor writers = new SimpleAsyncTaskExecutor("progress-");

  @Override
  public void configureAsyncSupport(AsyncSupportConfigurer config) {
    writers.setVirtualThreads(true);
    writers.setConcurrencyLimit(128);
    writers.setRejectTasksWhenLimitReached(true);
    config.setTaskExecutor(writers).setDefaultTimeout(0);
  }

  @PreDestroy
  void close() {
    writers.close();
  }

  @Bean
  JobResults jobResults(
      JdbcTemplate jdbc, RunProgressRepository events, RunProgressStreamService streams) {
    return new StoredJobResults(jdbc, events, streams);
  }

  @Bean
  RunProgressRepository runProgressRepository(JdbcTemplate jdbc) {
    return new RunProgressRepository(jdbc);
  }

  @Bean
  RunProgressStreamService runProgressStreamService(RunProgressRepository repository) {
    return new RunProgressStreamService(repository);
  }
}
