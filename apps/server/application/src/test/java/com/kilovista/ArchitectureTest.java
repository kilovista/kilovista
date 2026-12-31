// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista;

import static com.tngtech.archunit.base.DescribedPredicate.describe;
import static com.tngtech.archunit.lang.conditions.ArchConditions.be;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.example.modulefixture.rival.ForbiddenResultDependency;
import com.kilovista.engine.fixture.ForbiddenSpringEngineFixture;
import com.kilovista.engine.pv.fixture.ForbiddenJacksonPvFixture;
import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.domain.JavaModifier;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;
import java.io.File;
import java.util.ArrayDeque;
import java.util.HashSet;
import java.util.List;
import java.util.Queue;
import org.jspecify.annotations.NullMarked;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

@AnalyzeClasses(
    packages = {"com.kilovista", "io.kilovista.worker", "io.kilovista.messaging"},
    importOptions = ImportOption.DoNotIncludeTests.class)
@SuppressWarnings("PMD.LooseCoupling")
class ArchitectureTest {
  private static final String SPRING = "org.springframework..";

  private static final String SQL = "java.sql..";

  private static final String POSTGRES = "org.postgresql..";

  private static final String JACKSON = "tools.jackson..";

  private static final String FASTERXML_JACKSON = "com.fasterxml.jackson..";

  private static final ArchRule ENGINE_IS_FRAMEWORK_INDEPENDENT =
      noClasses()
          .that()
          .resideInAPackage("com.kilovista.engine..")
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage(
              SPRING,
              "jakarta.servlet..",
              "java.net..",
              "java.nio.file..",
              SQL,
              POSTGRES,
              "org.apache.kafka..",
              JACKSON,
              FASTERXML_JACKSON);

  private static final ArchRule PV_VALUES_AND_MODELS_ARE_PURE =
      noClasses()
          .that()
          .resideInAPackage("com.kilovista.engine.pv..")
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage(
              JACKSON,
              FASTERXML_JACKSON,
              SPRING,
              "java.io..",
              "java.nio.file..",
              POSTGRES,
              SQL,
              "org.apache.kafka..");

  private static final ArchRule RESULT_INTERNALS_ARE_PRIVATE = internalBoundary("result");

  @ArchTest
  static final ArchRule workerWithoutWebOrDatabase =
      noClasses()
          .that()
          .resideInAPackage("io.kilovista.worker..")
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage(
              SQL,
              POSTGRES,
              "javax.sql..",
              "org.springframework.jdbc..",
              "org.springframework.web..",
              "jakarta.servlet..",
              "com.kilovista.rival..",
              "com.kilovista.result..");

  @ArchTest static final ArchRule simulationInternalsArePrivate = internalBoundary("simulation");

  @ArchTest
  static final ArchRule statelessSimulation =
      noClasses()
          .that()
          .resideInAPackage("com.kilovista.simulation..")
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage(
              SQL,
              POSTGRES,
              "javax.sql..",
              "org.springframework.jdbc..",
              "org.apache.kafka..",
              "com.kilovista.result..",
              "com.kilovista.rival..");

  @ArchTest
  static final ArchRule jobApiIsIndependentOfMvc =
      noClasses()
          .that()
          .resideInAPackage("com.kilovista.result.api..")
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage(
              "org.springframework.http..", "org.springframework.web..", "jakarta.servlet..");

  @ArchTest
  static final ArchRule nullAwayCoversEveryProductionPackage =
      classes()
          .should(
              be(
                  describe(
                      "in a package annotated with @NullMarked",
                      type -> type.getPackage().isAnnotatedWith(NullMarked.class))));

  @ArchTest static final ArchRule resultInternalsArePrivate = RESULT_INTERNALS_ARE_PRIVATE;

  @ArchTest static final ArchRule pvValuesAndModelsArePure = PV_VALUES_AND_MODELS_ARE_PURE;

  @ArchTest static final ArchRule engineIsFrameworkIndependent = ENGINE_IS_FRAMEWORK_INDEPENDENT;

  @ArchTest
  static void productionTypesAreUsed(JavaClasses production) {
    var tools =
        new ClassFileImporter()
            .importPaths(System.getProperty("engine.tools").split(File.pathSeparator));
    usedTypes(production, tools).check(production);
  }

  private static ArchRule usedTypes(JavaClasses production, Iterable<JavaClass> tools) {
    var pending = new ArrayDeque<String>();
    production.stream()
        .filter(ArchitectureTest::isEntryPoint)
        .map(JavaClass::getName)
        .forEach(pending::add);
    tools.forEach(type -> addDependencies(type, pending));

    var reachable = new HashSet<String>();
    while (!pending.isEmpty()) {
      var name = pending.remove();
      if (production.contain(name) && reachable.add(name)) {
        addDependencies(production.get(name), pending);
      }
    }
    return classes()
        .that(describe("declared in source", ArchitectureTest::declaredType))
        .should(
            be(
                describe(
                    "reachable from entry points or tools",
                    type -> reachable.contains(type.getName()))));
  }

  private static void addDependencies(JavaClass type, Queue<String> pending) {
    type.getEnclosingClass().map(JavaClass::getName).ifPresent(pending::add);
    for (var edge : type.getDirectDependenciesFromSelf()) {
      pending.add(edge.getTargetClass().getBaseComponentType().getName());
    }
  }

  private static boolean declaredType(JavaClass type) {
    return !type.getModifiers().contains(JavaModifier.SYNTHETIC)
        && !"package-info".equals(type.getSimpleName());
  }

  private static boolean isEntryPoint(JavaClass type) {
    return type.isMetaAnnotatedWith(Component.class)
        || type.isAnnotatedWith(ConfigurationProperties.class)
        || type.tryGetMethod("main", String[].class)
            .filter(
                method ->
                    method.getModifiers().contains(JavaModifier.STATIC)
                        && method.getModifiers().contains(JavaModifier.PUBLIC)
                        && method.getRawReturnType().isEquivalentTo(void.class))
            .isPresent();
  }

  static final class ForbiddenOuterFixture {
    final class Inner {
      ForbiddenOuterFixture owner() {
        return ForbiddenOuterFixture.this;
      }
    }

    Inner child() {
      return new Inner();
    }
  }

  record ForbiddenLeftFixture(ForbiddenRightFixture right) {}

  record ForbiddenRightFixture(ForbiddenLeftFixture left) {}

  @Test
  void rejectsUnusedTypes() {
    assertAll(
        () -> rejectsUnused(ForbiddenUnusedFixture.class),
        () -> rejectsUnused(ForbiddenOuterFixture.class, ForbiddenOuterFixture.Inner.class),
        () -> rejectsUnused(ForbiddenLeftFixture.class, ForbiddenRightFixture.class));
  }

  private static void rejectsUnused(Class<?>... types) {
    var fixture = new ClassFileImporter().importClasses(types);
    var error =
        assertThrows(AssertionError.class, () -> usedTypes(fixture, List.of()).check(fixture));
    for (var type : types) {
      assertTrue(error.toString().contains(type.getName()), type.getName());
    }
  }

  @Test
  void rejectsPackagesOutsideNullAwayChecks() {
    var fixture = new ClassFileImporter().importClasses(ForbiddenSpringEngineFixture.class);
    assertThrows(AssertionError.class, () -> nullAwayCoversEveryProductionPackage.check(fixture));
  }

  @Test
  void rejectsAForbiddenEngineDependency() {
    JavaClasses fixture = new ClassFileImporter().importClasses(ForbiddenSpringEngineFixture.class);

    assertThrows(AssertionError.class, () -> ENGINE_IS_FRAMEWORK_INDEPENDENT.check(fixture));
  }

  @Test
  void rejectsJacksonInTheTypedPvModel() {
    JavaClasses fixture = new ClassFileImporter().importClasses(ForbiddenJacksonPvFixture.class);

    assertThrows(AssertionError.class, () -> PV_VALUES_AND_MODELS_ARE_PURE.check(fixture));
  }

  private static ArchRule internalBoundary(String module) {
    return noClasses()
        .that()
        .resideOutsideOfPackage(".." + module + "..")
        .should()
        .dependOnClassesThat()
        .resideInAPackage(".." + module + ".internal..");
  }

  @Test
  void rejectsRivalAccessToResultInternals() {
    JavaClasses fixture = new ClassFileImporter().importClasses(ForbiddenResultDependency.class);

    assertThrows(AssertionError.class, () -> RESULT_INTERNALS_ARE_PRIVATE.check(fixture));
  }
}
