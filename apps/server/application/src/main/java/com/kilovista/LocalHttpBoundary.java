// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Collections;
import java.util.Enumeration;
import java.util.Locale;
import java.util.Set;
import org.jspecify.annotations.Nullable;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/** Apply the local trust boundary to direct API access before HTTP tracing runs. */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
final class LocalHttpBoundary extends OncePerRequestFilter {
  private final Set<String> hosts;

  LocalHttpBoundary(@Value("${kilovista.http.allowed-hosts}") String hosts) {
    this.hosts = Set.of(hosts.toLowerCase(Locale.ROOT).split("\\s*,\\s*"));
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "no-referrer");
    if (!hosts.contains(request.getServerName().toLowerCase(Locale.ROOT))) {
      response.setStatus(421);
      return;
    }
    chain.doFilter(new LocalTrace(request), response);
  }

  private static final class LocalTrace extends HttpServletRequestWrapper {
    private static final Set<String> CONTEXT = Set.of("traceparent", "tracestate", "baggage", "b3");

    LocalTrace(HttpServletRequest request) {
      super(request);
    }

    private static boolean external(String header) {
      var name = header.toLowerCase(Locale.ROOT);
      return CONTEXT.contains(name) || name.startsWith("x-b3-");
    }

    @Override
    public @Nullable String getHeader(String name) {
      return external(name) ? null : super.getHeader(name);
    }

    @Override
    public Enumeration<String> getHeaders(String name) {
      return external(name) ? Collections.emptyEnumeration() : super.getHeaders(name);
    }

    @Override
    public Enumeration<String> getHeaderNames() {
      var names = Collections.list(super.getHeaderNames());
      names.removeIf(LocalTrace::external);
      return Collections.enumeration(names);
    }
  }
}
