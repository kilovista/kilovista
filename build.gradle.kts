// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import com.diffplug.gradle.spotless.SpotlessExtension
import net.ltgt.gradle.errorprone.errorprone
import net.ltgt.gradle.nullaway.nullaway
import org.gradle.api.plugins.JavaPluginExtension
import org.gradle.api.plugins.quality.CheckstyleExtension
import org.gradle.api.plugins.quality.PmdExtension
import org.gradle.api.tasks.compile.JavaCompile
import org.gradle.api.tasks.testing.Test
import org.gradle.api.tasks.testing.logging.TestExceptionFormat
import org.gradle.jvm.tasks.Jar
import org.gradle.testing.jacoco.plugins.JacocoPluginExtension
import org.gradle.testing.jacoco.tasks.JacocoCoverageVerification
import org.gradle.testing.jacoco.tasks.JacocoReport

plugins {
    base
    id("com.diffplug.spotless") version "8.10.2" apply false
    id("net.ltgt.errorprone") version "5.1.1" apply false
    id("net.ltgt.nullaway") version "3.2.0" apply false
    id("org.springframework.boot") version "4.1.4" apply false
}

val pmdVersion = "7.27.0"
val junitVersion = "6.1.3"
val testForks = providers.gradleProperty("testForks")
    .map(String::toInt)
    .orElse((Runtime.getRuntime().availableProcessors() / 2).coerceIn(1, 6))
val javaProjects =
    listOf(
        project(":apps:server:application"),
        project(":apps:server:worker"),
        project(":apps:server:messaging"),
        project(":apps:server:engine"),
    )

configure(javaProjects) {
    apply(plugin = "java")
    apply(plugin = "checkstyle")
    apply(plugin = "pmd")
    apply(plugin = "jacoco")
    apply(plugin = "com.diffplug.spotless")
    apply(plugin = "net.ltgt.errorprone")
    apply(plugin = "net.ltgt.nullaway")

    group = "com.kilovista"
    version = "1.0.0"

    extensions.configure<JavaPluginExtension> {
        toolchain {
            languageVersion = JavaLanguageVersion.of(25)
        }
    }

    dependencies {
        add("errorprone", "com.google.errorprone:error_prone_core:2.50.0")
        add("errorprone", "com.uber.nullaway:nullaway:0.14.1")
        add("compileOnly", "org.jspecify:jspecify:1.0.0")
        add("testImplementation", platform("org.junit:junit-bom:$junitVersion"))
        add("testImplementation", "org.junit.jupiter:junit-jupiter")
        add("testRuntimeOnly", "org.junit.platform:junit-platform-launcher")
    }

    extensions.configure<CheckstyleExtension> {
        toolVersion = "14.1.0"
        configFile = rootProject.file("config/checkstyle/checkstyle.xml")
        isShowViolations = true
        maxWarnings = 0
    }

    extensions.configure<PmdExtension> {
        toolVersion = pmdVersion
        ruleSetFiles = files(rootProject.file("config/pmd/ruleset.xml"))
        ruleSets = emptyList()
        isConsoleOutput = true
    }

    extensions.configure<SpotlessExtension> {
        java {
            googleJavaFormat("1.36.1")
            trimTrailingWhitespace()
            endWithNewline()
        }
    }

    extensions.configure<JacocoPluginExtension> {
        toolVersion = "0.8.15"
    }

    extensions.configure<net.ltgt.gradle.nullaway.NullAwayExtension> {
        onlyNullMarked.set(true)
        jspecifyMode.set(true)
    }

    tasks.withType<JavaCompile>().configureEach {
        options.compilerArgs.addAll(listOf("-Werror", "-Xlint:all"))
        options.errorprone {
            disableWarningsInGeneratedCode.set(true)
            allErrorsAsWarnings.set(false)
            error("UnnecessarilyFullyQualified")
            nullaway {
                error()
            }
        }
    }

    tasks.withType<Test>().configureEach {
        useJUnitPlatform()
        maxParallelForks = testForks.get()
        // CI keeps no reports, so its log has to say why a test failed.
        testLogging.exceptionFormat = TestExceptionFormat.FULL
    }

    tasks.named<Test>("test") {
        finalizedBy(tasks.named("jacocoTestReport"))
    }

    tasks.withType<Jar>().configureEach {
        from(rootProject.file("LICENSE")) {
            into("META-INF")
        }
    }

    tasks.named<JacocoReport>("jacocoTestReport") {
        dependsOn(tasks.named("test"))
        reports {
            xml.required.set(true)
            html.required.set(true)
        }
    }

    tasks.named<JacocoCoverageVerification>("jacocoTestCoverageVerification") {
        dependsOn(tasks.named("test"))
        violationRules {
            rule {
                limit {
                    counter = "LINE"
                    minimum = "0.80".toBigDecimal()
                }
                limit {
                    counter = "BRANCH"
                    minimum = "0.80".toBigDecimal()
                }
            }
        }
    }

    tasks.named("check") {
        dependsOn("spotlessCheck", "jacocoTestCoverageVerification")
    }

    dependencyLocking {
        lockAllConfigurations()
    }
}

val cpd = configurations.create("cpd")
dependencies {
    cpd("org.slf4j:slf4j-simple:2.0.18")
    cpd("net.sourceforge.pmd:pmd-java:$pmdVersion")
}

val duplicateCode = tasks.register<JavaExec>("duplicateCode") {
    group = "verification"
    description = "Reject Java duplicates of 100 tokens or more across server modules."
    classpath = cpd
    mainClass.set("tools/quality/DuplicateCode.java")
    args(javaProjects.map { it.file("src/main/java") })
    args(file("apps/server/engine/src/tools/java"))
}

tasks.named("check") {
    dependsOn(duplicateCode, javaProjects.map { "${it.path}:check" })
}
