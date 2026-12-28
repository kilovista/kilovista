// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { act, render } from '@testing-library/react';
import { type ReactNode, useLayoutEffect } from 'react';
import { createRoot, extend, type RootState } from '@react-three/fiber';
import * as THREE from 'three';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { WorldScene } from './WorldScene';
import { BlockScene } from './BlockScene';
import { blockReading } from './WorldBlock';
import { bundledWorld } from './world-preview';

const day = bundledWorld.load({ nightShare: 0, timers: 'SYNCHRONISED', batteryShare: 0 });
const props = {
  step: 72,
  run: day.A,
  energyFlow: true,
  gridLimits: true,
  onSelectHouse: vi.fn<() => void>(),
  onEstate: vi.fn<() => void>(),
  onBlock: vi.fn<() => void>(),
  running: true,
  house: undefined,
  viewport: { current: document.createElement('div') },
};
props.viewport.current.style.padding = '0px';

// Exercise Fiber's actual scene graph and frame callbacks without a GPU.
let root: ReturnType<typeof createRoot<HTMLCanvasElement>>;
let state: RootState;
let canvas: HTMLCanvasElement;
vi.mock('@react-three/fiber', async (importOriginal) => {
  const fiber = await importOriginal<typeof import('@react-three/fiber')>();
  return {
    ...fiber,
    Canvas: ({ children }: { children: ReactNode }) => {
      useLayoutEffect(() => {
        state = root.render(children).getState();
      }, [children]);
      return null;
    },
  };
});
beforeEach(async () => {
  // Styles resolve only for elements in the document.
  document.body.append(props.viewport.current);
  extend({
    Mesh: THREE.Mesh,
    Group: THREE.Group,
    InstancedMesh: THREE.InstancedMesh,
    PlaneGeometry: THREE.PlaneGeometry,
    IcosahedronGeometry: THREE.IcosahedronGeometry,
    BoxGeometry: THREE.BoxGeometry,
    MeshBasicMaterial: THREE.MeshBasicMaterial,
    ShaderMaterial: THREE.ShaderMaterial,
    RingGeometry: THREE.RingGeometry,
  });
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn<() => void>(),
    removeEventListener: vi.fn<() => void>(),
  }));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    isContextLost: () => false,
    getExtension: () => null,
  } as unknown as WebGL2RenderingContext);
  canvas = document.createElement('canvas');
  root = createRoot(canvas);
  const gl = {
    domElement: canvas,
    render: vi.fn<() => void>(),
    setPixelRatio: vi.fn<() => void>(),
    setSize: vi.fn<() => void>(),
    shadowMap: {},
    xr: { addEventListener: vi.fn<() => void>(), removeEventListener: vi.fn<() => void>() },
  };
  await root.configure({
    gl: gl as unknown as THREE.WebGLRenderer,
    orthographic: true,
    frameloop: 'never',
    size: { width: 1024, height: 768, top: 0, left: 0 },
  });
});

afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function meshes() {
  const batches: THREE.InstancedMesh[] = [];
  state.scene.traverse((node) => {
    if (node instanceof THREE.InstancedMesh) {
      batches.push(node);
    }
  });
  expect(batches.length).toBeGreaterThan(1);
  for (const batch of batches) {
    expect(batch.instanceColor?.count).toBe(batch.count);
    expect(batch.instanceMatrix.array.every(Number.isFinite)).toBe(true);
  }
  return batches;
}

test('reveals projected labels only at the current viewport size, including during flight', () => {
  const element = document.createElement('div');
  element.style.padding = '0px';
  document.body.append(element);
  const viewport = { current: element };
  const scene = { ...props, viewport };
  const view = render(<WorldScene {...scene} district={day} estate={undefined} />);
  const tags = view.container.querySelector('.district-projection');
  const width = vi.spyOn(element, 'clientWidth', 'get').mockReturnValue(800);
  const height = vi.spyOn(element, 'clientHeight', 'get').mockReturnValue(768);
  state.advance(1);
  expect(tags).not.toHaveAttribute('data-projected');
  width.mockReturnValue(1024);
  height.mockReturnValue(600);
  state.advance(2);
  expect(tags).not.toHaveAttribute('data-projected');
  height.mockReturnValue(768);
  state.advance(3);
  expect(tags).toHaveAttribute('data-projected');
  view.rerender(<WorldScene {...scene} district={undefined} estate="A" />);
  state.advance(4);
  const station = view.container.querySelector('.world-transformer-tag');
  expect(station).toHaveAttribute('data-projected');
  expect(station).not.toHaveAttribute('data-settled');
  view.rerender(<WorldScene {...scene} district={undefined} estate="A" house={day.A.houses[1]} />);
  const house = view.container.querySelector('.world-house-tag');
  expect(house).not.toHaveAttribute('data-projected');
  state.advance(5);
  expect(house).toHaveAttribute('data-projected');
});

test('zooms from district to estate and house and recovers after losing the context', async () => {
  const now = vi.spyOn(performance, 'now').mockReturnValue(0);
  const view = render(<WorldScene {...props} district={day} estate={undefined} />);
  await act(async () => {
    await Promise.resolve();
  });
  expect(view.container.querySelector('.world-canvas')).toHaveAttribute('data-covered', 'false');
  const district = meshes();
  expect(state.camera.zoom).toBeGreaterThan(0);
  view.rerender(<WorldScene {...props} district={undefined} estate="A" />);
  expect(meshes()[0]).not.toBe(district[0]);
  const zoom = state.camera.zoom;
  now.mockReturnValue(190);
  state.advance(190);
  expect(state.camera.zoom).toBeGreaterThan(zoom);
  now.mockReturnValue(500);
  state.advance(500);
  const estate = state.camera.zoom;
  expect(estate).toBeCloseTo(1024 / 322);
  view.rerender(<WorldScene {...props} district={undefined} estate="A" house={day.A.houses[1]} />);
  now.mockReturnValue(2000);
  state.advance(2000);
  expect(state.camera.zoom).toBeGreaterThan(estate);
  expect(view.container.querySelector('.world-house-tag')).toHaveTextContent('House 1');
  act(() => {
    canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
  });
  expect(view.container.querySelector('.world-canvas')).toHaveAttribute('data-covered', 'true');
  expect(view.container.querySelector('svg')).toBeInTheDocument();
  act(() => {
    canvas.dispatchEvent(new Event('webglcontextrestored'));
  });
  expect(view.container.querySelector('.world-canvas')).toHaveAttribute('data-covered', 'false');
});

test('draws the tower and switches to its floor map when WebGL is lost', () => {
  const view = render(
    <BlockScene
      {...props}
      reading={blockReading(day, day, 72)}
      onFloor={vi.fn<() => void>()}
      hint={false}
    />,
  );
  state.advance(1);
  meshes();
  expect(view.container.querySelectorAll('.block-overlay')).toHaveLength(1);
  act(() => {
    canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
  });
  expect(view.container.querySelectorAll('.block-frame > .block-overlay path')).toHaveLength(15);
});
