// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

package com.kilovista.engine.pv;

import java.time.Instant;

/** Wind speed is already resolved at the height used for the module heat-loss profile. */
public record PvWeatherSample(
    Instant instant,
    double dniWPerM2,
    double dhiWPerM2,
    double ghiWPerM2,
    double ambientTemperatureCelsius,
    double windSpeedMPerSecond) {
  public PvWeatherSample {
    PvChecks.instant(instant, "instant");
    PvChecks.range(dniWPerM2, 0, 2000, "dniWPerM2");
    PvChecks.range(dhiWPerM2, 0, 2000, "dhiWPerM2");
    PvChecks.range(ghiWPerM2, 0, 2000, "ghiWPerM2");
    PvChecks.range(ambientTemperatureCelsius, -90, 65, "ambientTemperatureCelsius");
    PvChecks.range(windSpeedMPerSecond, 0, 75, "windSpeedMPerSecond");
  }
}
