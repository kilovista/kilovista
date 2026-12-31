// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import org.springframework.boot.gradle.plugin.SpringBootPlugin

plugins {
    `java-library`
}

dependencies {
    api(platform(SpringBootPlugin.BOM_COORDINATES))
    api("org.apache.kafka:kafka-clients")
    // Kafka 4.2.2 still requests older compression libraries on both runtime classpaths.
    constraints {
        api("at.yawk.lz4:lz4-java:1.11.4")
        api("org.xerial.snappy:snappy-java:1.1.10.9")
    }
    api("tools.jackson.core:jackson-databind")
}
