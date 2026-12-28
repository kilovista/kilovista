// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

export function WorldLayers({
  energyFlow,
  gridLimits,
  onEnergyFlow,
  onGridLimits,
}: {
  energyFlow: boolean;
  gridLimits: boolean;
  onEnergyFlow: (checked: boolean) => void;
  onGridLimits: (checked: boolean) => void;
}) {
  const { t } = useTranslation('world');
  const disclosure = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const details = disclosure.current!;
    const wide = window.matchMedia('(min-width: 1100px)');
    const update = () => {
      details.open = wide.matches;
    };
    update();
    wide.addEventListener('change', update);
    return () => wide.removeEventListener('change', update);
  }, []);

  return (
    <details ref={disclosure} className="world-layers">
      <summary>{t('layersAndLimits')}</summary>
      <label htmlFor="world-energy-flow">
        <span id="world-energy-flow-label">{t('energyFlow')}</span>
        <input
          id="world-energy-flow"
          aria-labelledby="world-energy-flow-label"
          type="checkbox"
          checked={energyFlow}
          onChange={(event) => onEnergyFlow(event.currentTarget.checked)}
        />
      </label>
      {energyFlow && (
        <div className="world-flow-key">
          <span data-flow="import">{t('flow.import')}</span>
          <span data-flow="export">{t('flow.export')}</span>
        </div>
      )}
      <label htmlFor="world-grid-limits">
        <span id="world-grid-limits-label">{t('gridLimits')}</span>
        <input
          id="world-grid-limits"
          aria-labelledby="world-grid-limits-label"
          type="checkbox"
          checked={gridLimits}
          onChange={(event) => onGridLimits(event.currentTarget.checked)}
        />
      </label>
      <p>{t('modelBoundary')}</p>
    </details>
  );
}
