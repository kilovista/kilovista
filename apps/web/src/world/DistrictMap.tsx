// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { daylightAt } from './world-light';
import { forecastTone } from './world-mood';
import { loadingTone, type District, type WorldRun } from './world-preview';

function Symbols() {
  return (
    <defs>
      <pattern id="district-streets" width="160" height="88" patternUnits="userSpaceOnUse">
        <path d="M0 0L160 88M160 0L0 88" stroke="var(--kv-line)" strokeWidth="8" opacity=".45" />
        <path
          d="M0 0L160 88M160 0L0 88"
          stroke="var(--kv-muted)"
          strokeDasharray="4 8"
          opacity=".4"
        />
        <use href="#district-tree" x="30" y="46" />
        <use href="#district-tree" x="45" y="53" />
        <use href="#district-tree" x="125" y="30" />
      </pattern>
      <g id="district-tree">
        <ellipse rx="11" ry="5" fill="var(--kv-background)" opacity=".6" />
        <path d="M0 -28L-9 -5L0 0Z" fill="var(--kv-energy-storage)" opacity=".46" />
        <path d="M0 -28L9 -5L0 0Z" fill="var(--kv-energy-storage)" opacity=".22" />
      </g>
      <g id="district-home">
        <path d="M-17 0L0 9L18 0L0 -10Z" fill="var(--kv-background)" />
        <path d="M-13 -2V-12L0 -5V5Z" fill="var(--kv-muted)" />
        <path d="M0 5V-5L6 -16L13 -12V-2Z" fill="var(--kv-line)" />
        <path d="M-15 -12L-7 -23L8 -16L0 -5Z" fill="var(--kv-raised)" stroke="var(--kv-muted)" />
        <path d="M0 -5L8 -16L15 -12" fill="none" stroke="var(--kv-ink)" />
        <path d="M-10 -8l6 3v4l-6 -3ZM4 -5l5 -3v4l-5 3Z" fill="currentColor" />
      </g>
      <g id="district-floor">
        <path d="M-53 0L0 29V44L-53 15Z" fill="var(--kv-muted)" />
        <path d="M53 0L0 29V44L53 15Z" fill="var(--kv-line)" />
        <path d="M-53 0L0 29L53 0" fill="none" stroke="var(--kv-panel)" strokeWidth="3" />
        {[-1, 1].map((side) => (
          <g key={side} transform={`scale(${side} 1) skewY(-29)`}>
            <path d="M6 33h6v7H6zM17 33h6v7h-6zM28 33h6v7h-6zM39 33h6v7h-6z" fill="currentColor" />
          </g>
        ))}
      </g>
    </defs>
  );
}

function Neighborhood({
  run,
  x,
  step,
  energyFlow,
}: {
  run: WorldRun;
  x: number;
  step: number;
  energyFlow: boolean;
}) {
  return (
    <g transform={`translate(${x} 370)`}>
      <path
        d="M-165 0L0 -92L165 0L0 92Z"
        fill="var(--district-grass)"
        stroke="var(--kv-line)"
        strokeWidth="6"
      />
      {run.houses.map(({ id, hasPv }) => {
        const u = (id % 10) - 4.5;
        const v = Math.floor(id / 10) - (run.houses.length / 10 - 1) / 2;
        const power = run.houseNetW[id]![step]!;
        return (
          <g
            key={id}
            transform={`translate(${(u - v) * 18} ${(u + v) * 10}) scale(.89)`}
            color={energyFlow && power < 0 ? 'var(--kv-energy-storage)' : 'var(--kv-energy-solar)'}
          >
            <use href="#district-home" />
            {hasPv && <path d="M-11 -12l5 -8 10 5 -5 8Z" fill="var(--kv-accent)" opacity=".45" />}
          </g>
        );
      })}
    </g>
  );
}

export function DistrictMap({
  district,
  step,
  gridLimits,
  energyFlow,
}: {
  district: District;
  step: number;
  gridLimits: boolean;
  energyFlow: boolean;
}) {
  const branches = [
    { path: 'M360 403L311 430L251 397', ratio: district.A.transformerRatio[step]! },
    { path: 'M360 403L409 430L469 397', ratio: district.B.transformerRatio[step]! },
    { path: 'M360 403L360 222', ratio: district.blockRatio[step]! },
  ];
  return (
    <svg viewBox="0 0 720 680" aria-hidden="true">
      <Symbols />
      <rect x="-1200" y="-650" width="3120" height="2000" fill="url(#district-streets)" />
      <path
        d="M-800 260Q-400 220 0 460T720 535T1500 590"
        fill="none"
        stroke="var(--kv-line)"
        strokeWidth="92"
      />
      <path
        d="M-800 260Q-400 220 0 460T720 535T1500 590"
        fill="none"
        stroke="var(--kv-panel)"
        strokeWidth="80"
      />
      <path
        d="M-800 260Q-400 220 0 460T720 535T1500 590"
        fill="none"
        stroke="var(--kv-accent)"
        opacity=".2"
        strokeWidth="72"
      />
      <path d="M229 671L483 531" stroke="var(--kv-muted)" strokeWidth="29" />
      <path d="M229 671L483 531" stroke="var(--kv-raised)" strokeWidth="24" />
      <path d="M229 671L483 531" stroke="var(--kv-ink)" strokeDasharray="9 9" />
      <Neighborhood
        run={district.A}
        x={170}
        step={step}
        energyFlow={energyFlow && !district.campaignFlow}
      />
      <Neighborhood
        run={district.B}
        x={550}
        step={step}
        energyFlow={energyFlow && !district.campaignFlow}
      />
      <g transform="translate(360 80)">
        {Array.from({ length: 9 }, (_, i) => (
          <use
            key={i}
            href="#district-floor"
            y={(8 - i) * 15}
            color={i % 3 === 0 ? 'var(--kv-panel)' : 'var(--kv-energy-solar)'}
          />
        ))}
        <path d="M-53 0L0 -29L53 0L0 29Z" fill="var(--kv-ink)" />
        <path d="M-43 0L0 -23L43 0L0 23Z" fill="var(--kv-muted)" />
        <use
          href="#district-floor"
          transform="translate(0 -14) scale(.38)"
          color="var(--kv-line)"
        />
      </g>
      <rect
        x="-1200"
        y="-650"
        width="3120"
        height="2000"
        fill="var(--kv-background)"
        opacity={0.29 * (1 - daylightAt(step))}
      />
      {(energyFlow || gridLimits) &&
        branches.map(({ path, ratio }, index) => (
          <g
            key={path}
            fill="none"
            data-tone={
              gridLimits && district.forecast
                ? forecastTone(district.campaignFlow![index]![step]!)
                : loadingTone(gridLimits ? ratio : 0)
            }
            stroke="var(--world-loading)"
            strokeLinejoin="round"
          >
            <path d={path} strokeWidth="15" opacity=".25" />
            <path d={path} strokeWidth="5" />
            {energyFlow && (
              <path
                className="district-flow"
                d={path}
                strokeWidth="2"
                stroke="var(--kv-ink)"
                strokeDasharray="7 19"
              />
            )}
          </g>
        ))}
      {[
        [251, 397],
        [469, 397],
        [360, 403],
        [360, 223],
      ].map(([x, y]) => (
        <g key={`${x}-${y}`} transform={`translate(${x} ${y}) scale(${y === 403 ? 0.8 : 0.36})`}>
          <use href="#district-floor" y="-32" color="var(--kv-accent)" />
          <use href="#district-floor" y="-47" color="var(--kv-panel)" />
          <path d="M-53 -47L0 -76L53 -47L0 -18Z" fill="var(--kv-ink)" />
          <path d="M6 -62L-17 -46H0L-6 -32L17 -50H0Z" fill="var(--kv-panel)" />
        </g>
      ))}
    </svg>
  );
}
