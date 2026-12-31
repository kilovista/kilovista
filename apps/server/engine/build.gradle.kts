// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import net.ltgt.gradle.errorprone.errorprone
import org.gradle.testing.jacoco.tasks.JacocoReportBase

plugins {
    `java-library`
}

val tools = sourceSets.create("tools")
val jackson = "tools.jackson.core:jackson-databind:3.1.9"
dependencies {
    add(tools.implementationConfigurationName, sourceSets.main.get().output)
    add(tools.implementationConfigurationName, jackson)
    testImplementation(tools.output)
    testImplementation(jackson)
}

sourceSets.test {
    resources.srcDir(rootProject.file("validation/cases"))
}

// The offline commands still count towards the same coverage limits as the engine.
tasks.withType<JacocoReportBase>().configureEach {
    additionalClassDirs.from(tools.output.classesDirs)
    additionalSourceDirs.from(tools.allJava.srcDirs)
}

tasks.test {
    // Both offline generators are checked against the exact profiles shipped to browsers.
    inputs.files(
        rootProject.file("apps/web/src/world/data/world-preview.json"),
        rootProject.file("apps/web/src/world/data/world-district.json"),
    ).withPropertyName("bundledDays").withPathSensitivity(PathSensitivity.NAME_ONLY)
}

tasks.register<JavaExec>("worldPreview") {
    description = "Generate the Estate A profiles for the web app"
    group = "verification"
    classpath = tools.runtimeClasspath
    mainClass.set("com.kilovista.engine.world.WorldPreviewOffline")
    args(rootProject.file("apps/web/src/world/data").absolutePath)
}

tasks.register<JavaExec>("worldDistrictPreview") {
    description = "Generate the nine bundled Riverside runs"
    group = "verification"
    classpath = tools.runtimeClasspath
    mainClass.set("com.kilovista.engine.world.district.WorldDistrictPreviewOffline")
    args(rootProject.file("apps/web/src/world/data").absolutePath)
}

tasks.register<JavaExec>("worldCampaignTable") {
    description = "Enumerate affordable Riverside campaign plans"
    group = "verification"
    classpath = tools.runtimeClasspath
    mainClass.set("com.kilovista.engine.world.district.WorldCampaignTable")
    val table = rootProject.layout.buildDirectory.file("world-campaign/plan-table.md")
    args(table.get().asFile.absolutePath)
    maxHeapSize = "768m"
}

tasks.register<JavaExec>("caseTable") {
    description = "Compare every sharing rule and start hour for Block C"
    group = "verification"
    classpath = tools.runtimeClasspath
    mainClass.set("com.kilovista.engine.world.cases.BlockTable")
    val table = rootProject.layout.buildDirectory.file("world-cases/block-table.md")
    outputs.file(table)
    args(table.get().asFile.absolutePath)
}

tasks.register<JavaExec>("frostTable") {
    description = "Compare every preheating choice before the frost"
    group = "verification"
    classpath = tools.runtimeClasspath
    mainClass.set("com.kilovista.engine.world.cases.FrostTable")
    val table = rootProject.layout.buildDirectory.file("world-cases/frost-table.md")
    outputs.file(table)
    args(table.get().asFile.absolutePath)
}

tasks.register<JavaExec>("roofTable") {
    description = "Compare roof directions and panel counts"
    group = "verification"
    classpath = tools.runtimeClasspath
    mainClass.set("com.kilovista.engine.world.cases.RoofTable")
    val table = rootProject.layout.buildDirectory.file("world-cases/roof-table.md")
    outputs.file(table)
    args(table.get().asFile.absolutePath)
}

tasks.register<JavaExec>("quarterTable") {
    description = "Compare bakery charging times and power orders"
    group = "verification"
    classpath = tools.runtimeClasspath
    mainClass.set("com.kilovista.engine.world.cases.QuarterTable")
    val table = rootProject.layout.buildDirectory.file("world-cases/quarter-table.md")
    outputs.file(table)
    args(table.get().asFile.absolutePath)
}

tasks.register<JavaExec>("lateTable") {
    description = "Compare nightly charging rules for the Riverside nurse"
    group = "verification"
    classpath = tools.runtimeClasspath
    mainClass.set("com.kilovista.engine.world.cases.LateTable")
    val table = rootProject.layout.buildDirectory.file("world-cases/late-table.md")
    outputs.file(table)
    args(table.get().asFile.absolutePath)
}

val duckDb = "org.duckdb:duckdb_jdbc:2.0.1.0"
val tuning = sourceSets.create("tuning")
dependencies {
    add(tuning.implementationConfigurationName, sourceSets.main.get().output)
    add(tuning.implementationConfigurationName, duckDb)
    testImplementation(tuning.output)
    testRuntimeOnly(duckDb)
}

tasks.register<JavaExec>("balanceReport") {
    description = "Measure Riverside finale balance offline"
    group = "verification"
    classpath = tuning.runtimeClasspath
    mainClass.set("com.kilovista.engine.world.district.BalanceReport")
    jvmArgs("--enable-native-access=ALL-UNNAMED")
    args(rootProject.layout.buildDirectory.dir("balance").get().asFile,
        file("src/tuning/resources"), providers.gradleProperty("seed").getOrElse("1"),
        providers.gradleProperty("fresh").isPresent)
    maxHeapSize = "2g"
}

tasks.register<JavaExec>("rivalTable") {
    description = "Compare Riverside rivals with exhaustive play"
    group = "verification"
    classpath = sourceSets.test.get().runtimeClasspath
    mainClass.set("com.kilovista.engine.world.district.RivalTable")
    maxHeapSize = "2g"
}

val jmhVersion = "1.37"
val jmh = sourceSets.create("jmh")
dependencies {
    add(jmh.implementationConfigurationName, sourceSets.main.get().output)
    add(jmh.implementationConfigurationName, "org.openjdk.jmh:jmh-core:$jmhVersion")
    add(
        jmh.annotationProcessorConfigurationName,
        "org.openjdk.jmh:jmh-generator-annprocess:$jmhVersion",
    )
}

tasks.register<JavaExec>("engineBenchmark") {
    description = "Measure rival portions and round boundaries in one fresh JVM"
    group = "benchmark"
    classpath = jmh.runtimeClasspath
    mainClass.set("org.openjdk.jmh.Main")
    maxHeapSize = "1g"
    args("-foe", "true", "-f", "0", "-wi", "3", "-i", "7", "-w", "500ms", "-r", "500ms")
}

// JMH emits unannotated harness code with Thread.yield() in every timing loop.
tasks.named<JavaCompile>(jmh.compileJavaTaskName) {
    options.errorprone.excludedPaths.set(".*/jmh_generated/.*")
}
