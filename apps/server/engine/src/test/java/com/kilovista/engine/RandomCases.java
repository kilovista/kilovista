// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;
import java.lang.reflect.Parameter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Objects;
import java.util.SplittableRandom;
import java.util.function.Supplier;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import org.junit.jupiter.api.extension.ExtensionContext;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.ArgumentsProvider;
import org.junit.jupiter.params.provider.ArgumentsSource;
import org.junit.jupiter.params.support.ParameterDeclarations;

@Target(ElementType.METHOD)
@Retention(RetentionPolicy.RUNTIME)
@ParameterizedTest(name = "[{index}] {arguments}")
@ArgumentsSource(RandomCases.Provider.class)
public @interface RandomCases {
  int tries();

  long seed();

  @Target(ElementType.PARAMETER)
  @Retention(RetentionPolicy.RUNTIME)
  @interface IntRange {
    int min();

    int max() default Integer.MAX_VALUE;
  }

  @Target(ElementType.PARAMETER)
  @Retention(RetentionPolicy.RUNTIME)
  @interface DoubleRange {
    double min();

    double max();
  }

  final class Provider implements ArgumentsProvider {
    @Override
    public Stream<Arguments> provideArguments(
        ParameterDeclarations parameters, ExtensionContext context) {
      var method = context.getRequiredTestMethod();
      var cases = method.getAnnotation(RandomCases.class);
      return generate(method.getParameters(), cases.tries(), cases.seed());
    }

    static Stream<Arguments> generate(Parameter[] parameters, int tries, long seed) {
      var random = new SplittableRandom(seed);
      var domains = Arrays.stream(parameters).map(p -> domain(p, tries, random)).toList();
      int count = 1;
      for (var domain : domains) {
        int size = domain.values.size();
        if (size == 0 || size > tries / count) {
          return sampled(domains, tries);
        }
        count *= size;
      }
      var rows = new ArrayList<Arguments>();
      for (int index = 0; index < count; index++) {
        int remaining = index;
        var row = new Object[domains.size()];
        for (int i = 0; i < row.length; i++) {
          var values = domains.get(i).values;
          row[i] = values.get(remaining % values.size());
          remaining /= values.size();
        }
        rows.add(Arguments.of(row));
      }
      return rows.stream();
    }

    private static Stream<Arguments> sampled(List<Domain> domains, int tries) {
      Supplier<Object[]> sample = () -> domains.stream().map(d -> d.draw.get()).toArray();
      var rows = new ArrayList<Arguments>();
      rows.add(Arguments.of(domains.stream().map(d -> d.edges.getFirst()).toArray()));
      rows.add(Arguments.of(domains.stream().map(d -> d.edges.getLast()).toArray()));
      for (int i = 0; i < domains.size(); i++) {
        for (var edge : domains.get(i).edges) {
          Object[] row = sample.get();
          row[i] = Objects.requireNonNull(edge);
          rows.add(Arguments.of(row));
        }
      }
      while (rows.size() < tries) {
        rows.add(Arguments.of(sample.get()));
      }
      return rows.stream();
    }

    // Empty values mark a domain too large to enumerate.
    private record Domain(List<?> values, List<?> edges, Supplier<?> draw) {}

    private static Domain domain(Parameter p, int tries, SplittableRandom random) {
      var type = p.getType();
      if (type == int.class) {
        var range = p.getAnnotation(IntRange.class);
        int min = range == null ? Integer.MIN_VALUE : range.min();
        int max = range == null ? Integer.MAX_VALUE : range.max();
        var values =
            (long) max - min < tries ? IntStream.rangeClosed(min, max).boxed().toList() : List.of();
        return new Domain(
            values, List.of(min, max), () -> (int) random.nextLong(min, (long) max + 1));
      }
      if (type == long.class) {
        var edges = List.of(Long.MIN_VALUE, 0L, -1L, Long.MAX_VALUE);
        return new Domain(List.of(), edges, random::nextLong);
      }
      if (type == double.class) {
        var range = p.getAnnotation(DoubleRange.class);
        double min = range.min();
        double max = range.max();
        return new Domain(List.of(), List.of(min, max), () -> random.nextDouble(min, max));
      }
      var values =
          type == boolean.class ? List.of(false, true) : Arrays.asList(type.getEnumConstants());
      var edges = List.of(values.getFirst(), values.getLast());
      return new Domain(values, edges, () -> values.get(random.nextInt(values.size())));
    }
  }
}
