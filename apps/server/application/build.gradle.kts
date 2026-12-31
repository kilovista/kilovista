// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import org.gradle.api.tasks.testing.Test
import org.gradle.testing.jacoco.tasks.JacocoReportBase
import org.springframework.boot.gradle.plugin.SpringBootPlugin
import org.springframework.boot.gradle.tasks.bundling.BootJar

plugins {
    id("org.springframework.boot")
}

val workerArchives = project(":apps:server:worker").tasks.withType<BootJar>()
val engine = project(":apps:server:engine")
val toolClasses = listOf("tools", "tuning", "jmh").map {
    engine.layout.buildDirectory.dir("classes/java/$it")
}

tasks.test {
    dependsOn(
        ":apps:server:engine:toolsClasses",
        ":apps:server:engine:tuningClasses",
        ":apps:server:engine:jmhClasses",
    )
    inputs.files(toolClasses).withPropertyName("engineTools")
    // ModularityTest checks table ownership in the Java source.
    inputs.dir("src/main/java/com/kilovista")
        .withPropertyName("moduleSources").withPathSensitivity(PathSensitivity.RELATIVE)
    systemProperty("engine.tools", files(toolClasses).asPath)
    exclude("**/RivalIntegrationTest*")
    val contract = rootProject.file("validation/openapi/1.0.0/openapi.json")
    inputs.file(contract)
    // MockMvc uses the same strict JSON Schema validator as the generated client checks.
    inputs.file(rootProject.file("tools/openapi/check-responses.mjs"))
    inputs.file(rootProject.file("pnpm-lock.yaml"))
    inputs.file(rootProject.file("node_modules/ajv/package.json")).withPropertyName("ajv")
    val nodeVersion = providers.exec { commandLine("node", "--version") }
    inputs.property("nodeVersion", nodeVersion.standardOutput.asText)
    inputs.dir(rootProject.file("validation/schema"))
    systemProperty("campaign.openapi", contract.absolutePath)
}

tasks.register<Test>("rivalIntegrationTest") {
    val archive = workerArchives.single().archiveFile
    inputs.file(archive).withPropertyName("rivalWorker").withPathSensitivity(PathSensitivity.NONE)
    systemProperty("rival.worker.jar", archive.get().asFile.absolutePath)
    group = "verification"
    maxHeapSize = "1g"
    testClassesDirs = sourceSets.test.get().output.classesDirs
    classpath = sourceSets.test.get().runtimeClasspath
    filter { includeTestsMatching("com.kilovista.rival.internal.RivalIntegrationTest") }
}

dependencies {
    implementation(project(":apps:server:engine"))
    implementation(project(":apps:server:messaging"))
    implementation(platform(SpringBootPlugin.BOM_COORDINATES))
    implementation("org.springframework.boot:spring-boot-starter-actuator")
    implementation("org.springframework.boot:spring-boot-starter-flyway")
    implementation("org.springframework.boot:spring-boot-starter-jdbc")
    implementation("org.springframework.boot:spring-boot-starter-webmvc")
    implementation("org.flywaydb:flyway-database-postgresql")
    runtimeOnly("org.postgresql:postgresql")

    implementation(platform("org.springframework.modulith:spring-modulith-bom:2.1.3"))
    implementation("org.springframework.boot:spring-boot-starter-opentelemetry")
    implementation("org.springframework.boot:spring-boot-starter-kafka")
    implementation("org.springframework.modulith:spring-modulith-starter-jdbc")
    testImplementation("io.opentelemetry.proto:opentelemetry-proto:1.10.0-alpha")
    testImplementation(project(":apps:server:worker"))
    testImplementation("org.testcontainers:testcontainers-kafka")
    testImplementation("org.springframework.boot:spring-boot-starter-test")
    testImplementation("org.springframework.modulith:spring-modulith-starter-test")
    testImplementation("com.tngtech.archunit:archunit-junit5:1.5.0")
    testImplementation("org.testcontainers:testcontainers-junit-jupiter")
    testImplementation("org.testcontainers:testcontainers-postgresql")
}

// Include the real publication and recovery paths in the application coverage gates.
tasks.withType<JacocoReportBase>().configureEach {
    dependsOn("rivalIntegrationTest")
    executionData(layout.buildDirectory.file("jacoco/rivalIntegrationTest.exec"))
}
