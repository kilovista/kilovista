// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { Canvas } from '@react-three/fiber';
import { useState, type ReactNode } from 'react';
import type { PerspectiveCamera } from 'three';
import { UiIcon, type UiIconName } from '../../ui/UiIcon';
import { SceneErrorBoundary } from '../SceneErrorBoundary';
import { webGlAvailable, WebGlContextStatus, useSceneStatus } from '../webgl-context';

type Props = {
  icon: UiIconName;
  camera?: PerspectiveCamera;
  children: (ready: () => void) => ReactNode;
};

export function CaseCanvas({ icon, camera, children }: Props) {
  const [available] = useState(webGlAvailable);
  const status = useSceneStatus();
  const fallback = (
    <div className="case-fallback">
      <UiIcon name={icon} />
    </div>
  );
  if (!available || status.failed) {
    return fallback;
  }
  return (
    <SceneErrorBoundary fallback={fallback} onError={status.onFailure}>
      <div
        className="world-canvas"
        data-covered={!status.ready || status.contextLost}
        data-context-lost={status.contextLost}
        aria-hidden="true"
      >
        <Canvas
          {...(camera ? { camera } : { orthographic: true })}
          gl={{ antialias: true }}
          dpr={1.5}
          frameloop="demand"
        >
          <WebGlContextStatus onLostChange={status.setContextLost} />
          {children(status.onReady)}
        </Canvas>
      </div>
      {status.contextLost && fallback}
    </SceneErrorBoundary>
  );
}
