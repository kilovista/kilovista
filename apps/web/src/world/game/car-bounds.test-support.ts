// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { carScale, carZ, project } from './case-camera';
import { hatchback } from './car';

// Both rows are level. Horizontal position does not change the projected height.
export const rowBounds = [0, 4].map((i) => {
  const points = Object.entries(hatchback()).flatMap(([name, geometry]) => {
    if (name === 'shadow' || name === 'glow') {
      return [];
    }
    const vertices = geometry.getAttribute('position');
    return Array.from({ length: vertices.count }, (_, j) =>
      parseFloat(
        project(0, vertices.getY(j) * carScale, carZ(i) + vertices.getZ(j) * carScale).top,
      ),
    );
  });
  return { top: Math.min(...points), bottom: Math.max(...points) };
});
