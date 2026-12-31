// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import org.springframework.boot.gradle.plugin.SpringBootPlugin

plugins { id("org.springframework.boot") }

dependencies {
    implementation(project(":apps:server:engine"))
    implementation(project(":apps:server:messaging"))
    implementation(platform(SpringBootPlugin.BOM_COORDINATES))
    implementation("org.springframework.boot:spring-boot-starter-opentelemetry")
    implementation("org.springframework.boot:spring-boot-starter-kafka")
    implementation("tools.jackson.core:jackson-databind")
}
