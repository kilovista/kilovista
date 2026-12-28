// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useTranslation } from 'react-i18next';
import { estateLots, feederPaths, transformerPosition } from './world-layout';
import { houseFlow, loadingTone, type WorldHouse, type WorldRun } from './world-preview';

export type WorldSceneProps = Readonly<{
  tutorial?: import('./game/use-tutorial').Night;
  run: WorldRun;
  step: number;
  energyFlow: boolean;
  gridLimits: boolean;
  house: WorldHouse | undefined;
  onSelectHouse: (id: number) => void;
}>;

export function WorldMap({
  run,
  step,
  energyFlow,
  gridLimits,
  house,
  onSelectHouse,
  tutorial,
}: WorldSceneProps) {
  const { t } = useTranslation('world');
  const lot = house && estateLots[house.id]!;
  const viewBox = lot ? `${lot.x - 26} ${lot.z - 23} 52 46` : '-138 -120 254 240';
  return (
    <div className="world-map">
      <svg viewBox={viewBox} aria-hidden="true">
        {feederPaths.slice(0, run.feederRatios.length).map(({ points, z }, feeder) => (
          <g key={z}>
            <path className="world-map-road" d={`M-112 ${z}H102`} />
            {(energyFlow || gridLimits) && (
              <polyline
                className="world-map-feeder"
                data-tone={loadingTone(gridLimits ? run.feederRatios[feeder]![step]! : 0)}
                points={points.map((point) => point.join(',')).join(' ')}
              />
            )}
          </g>
        ))}
        {run.houses.map(({ id, hasPv }) => {
          const { x, z } = estateLots[id]!;
          const flow = houseFlow(run.houseNetW[id]![step]!);
          return (
            <g key={id} transform={`translate(${x} ${z})`}>
              {energyFlow && (
                <circle
                  className="world-map-flow"
                  data-flow={flow.tone}
                  r={4.5 + 2.8 * flow.intensity}
                  opacity={Math.sqrt(flow.intensity)}
                />
              )}
              <g onPointerUp={() => onSelectHouse(id)}>
                <path
                  className="world-map-house"
                  d="M-3.5 3V-1L0-4L3.5-1V3Z"
                  data-selected={id === house?.id}
                />
                {hasPv && <path className="world-map-solar" d="M-2-1H2V1H-2Z" />}
              </g>
              {!tutorial && id === house?.id && (
                <text
                  className="world-map-house-tag"
                  textAnchor="middle"
                  transform="translate(0 -6) scale(0.24)"
                >
                  {t('labelsDistrict.house', { number: id })}
                </text>
              )}
            </g>
          );
        })}
        <rect
          className="world-map-transformer"
          data-tone={loadingTone(gridLimits ? run.transformerRatio[step]! : 0)}
          x={transformerPosition[0] - 4}
          y={transformerPosition[1] - 4}
          width="8"
          height="8"
          rx="1"
        />
      </svg>
    </div>
  );
}
