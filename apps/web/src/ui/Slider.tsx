// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import type { ComponentProps, Ref } from 'react';

type Band = readonly [number, number];
type Props = ComponentProps<'input'> & {
  thumbRef?: Ref<HTMLDivElement>;
  ticks?: number;
  cheap?: Band;
  marker?: Band;
  extent?: number;
};
function band([start, end]: Band) {
  return { left: start + '%', width: end - start + '%' };
}
export function Slider({ thumbRef, ticks = 0, cheap, marker, extent = 100, ...input }: Props) {
  return (
    <div className="kv-slider">
      <div className="kv-rail" data-tariff={!!cheap}>
        {cheap && <i style={band(cheap)} />}
        {marker && <b style={band(marker)} />}
        {Array.from({ length: Math.max(0, ticks - 1) }, (_, i) => (
          <span key={i} style={{ left: ((i + 1) * extent) / ticks + '%' }} />
        ))}
        <div
          ref={thumbRef}
          className="kv-thumb"
          style={{
            left:
              'var(--position, ' +
              (extent * (Number(input.value) - Number(input.min))) /
                (Number(input.max) - Number(input.min)) +
              '%)',
          }}
        />
        <input {...input} type="range" style={{ width: 'calc(' + extent + '% + 24px)' }} />
      </div>
    </div>
  );
}
