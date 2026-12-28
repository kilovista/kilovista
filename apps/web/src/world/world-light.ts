// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useMemo } from 'react';
import type { SceneSeason } from './world-mood';
import { Color } from 'three';
import { worldInstant, stepMinutes, timeZone } from './world-preview';

const localStartHour = Number(
  new Intl.DateTimeFormat('en', {
    timeZone: timeZone,
    hour: 'numeric',
    hourCycle: 'h23',
  }).format(new Date(worldInstant(0))),
);

export function daylightAt(step: number) {
  const hour = (localStartHour + (step * stepMinutes) / 60) % 24;
  return Math.max(0, Math.min(1, (hour - 6) / 2, (18 - hour) / 2));
}

// Local Warsaw hours. The preview clock starts at local noon in every season.
const seasons = {
  AUTUMN: {
    ground: 0x36563a,
    night: 0x091c30,
    foliage: [0x8c370d, 0xb35815, 0xcf821e],
    water: 0x06427a,
    gain: 0.64,
  },
  WINTER: {
    ground: 0xcee2ff,
    night: 0x829dc8,
    foliage: [0x2d5688, 0x467ab1, 0x7aace2],
    water: 0x06427a,
    gain: 0.64,
  },
  SPRING: {
    rise: 4.75,
    set: 20.5,
    ground: 0x7cae56,
    night: 0x112f37,
    foliage: [
      0x367632, 0x69ac39, 0x99cc4e, 0x40934a, 0x579632, 0x7eb544, 0x227e46, 0xffb3cd, 0xffdfdf,
    ],
    water: 0x1678a1,
    gain: 0.68,
  },
  SUMMER: {
    rise: 4 + 40 / 60,
    set: 21,
    ground: 0xaaa957,
    night: 0x232e31,
    foliage: [0x12583b, 0x256e2e, 0x497e24, 0x22774c, 0x678e27],
    water: 0x129dc4,
    gain: 0.96,
  },
};

export type ScenePalette = ReturnType<typeof seasonalLight>['palette'];

export function useLightSamples(step: number, season: SceneSeason = 'AUTUMN') {
  return useMemo(
    () => ({
      light: seasonalLight(season, step),
      next: seasonalLight(season, Math.min(95, step + 1)),
    }),
    [step, season],
  );
}

export function seasonalLight(season: SceneSeason, step: number) {
  const hour = (localStartHour + (step * stepMinutes) / 60) % 24;
  const sky = seasons[season];
  const longDay = 'rise' in sky;
  // Half an hour of twilight beyond the horizon. Short days use a separate curve.
  const daylight = longDay
    ? Math.max(0, Math.min(1, (hour - sky.rise + 0.5) / 4, (sky.set + 0.5 - hour) / 4))
    : Math.max(0, Math.min(1, (hour - 5) / 4, (20 - hour) / 5));
  const sunlight = 0.72 + daylight * sky.gain;
  const water = new Color(0x06427a).lerp(new Color(sky.water), daylight);
  const dusk = 1 / 3.5;
  const foliageTint = longDay ? 0.32 + 0.68 * daylight : Math.min(1, daylight / dusk);
  // Fade in moonlight only as the autumn colours would otherwise disappear after dusk.
  const moonlight = season === 'AUTUMN' ? 1 - foliageTint : 0;
  const ground = new Color(sky.night).lerp(new Color(sky.ground), moonlight ? dusk : daylight);
  if (moonlight) {
    ground.lerp(new Color(0x193039), moonlight);
  }
  return {
    season,
    daylight,
    moonlight,
    lampStrength: longDay ? Math.max(0, Math.min(1, (0.125 - daylight) * 8)) : 1,
    lightsOn: !longDay || daylight <= 0.125,
    glint: longDay && hour >= 10 && hour < 16,
    terrainLight: longDay ? sunlight : 1,
    palette: {
      sunlight,
      normal: new Color(0x00efff),
      high: new Color(0xffaf12),
      overload: new Color(0xff122a),
      ground,
      foliage: sky.foliage,
      foliageTint: foliageTint + 0.62 * moonlight,
      water: water.getHex(),
      ripple: longDay ? water.lerp(new Color(0x73eaef), 0.23 * daylight).getHex() : 0x104d87,
    },
  };
}
