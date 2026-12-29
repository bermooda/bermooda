// app/ui/admin/public/tax-fields.jsx
// The fields of the tax settings (React: `TaxTab`, same markup and
// classes): the tax mode, whose help follows it, and the tax regions, added
// and removed in place. Posts `taxMode` and `taxRegions` (JSON
// `[{ country, percent }]`).

import { clientEntry, on } from 'remix/component';

import { controlClassName } from '#/ui/public/form.jsx';
import { PlusIcon, TrashIcon } from '#/ui/public/icons/outline-24.js';

const RADIO_CLASS = 'border-border text-accent focus:ring-accent h-4 w-4';

/**
 * @typedef {{ key: string, country: string, percent: number | string }} Region
 */

/**
 * @param {import('remix/component').Handle<{
 *   taxMode: string,
 *   regions: Array<{ country: string, percent: number }>,
 *   labels: {
 *     mode: string,
 *     modeInclusive: string,
 *     modeExclusive: string,
 *     helpInclusive: string,
 *     helpExclusive: string,
 *     regions: string,
 *     addRegion: string,
 *     empty: string,
 *     countryPlaceholder: string,
 *   },
 * }>} handle
 */
export const TaxFields = clientEntry(
  import.meta.url,
  function TaxFields(handle) {
    let taxMode = handle.props.taxMode;
    let nextKey = 0;
    /** @type {Region[]} */
    let regions = handle.props.regions.map((region) => ({
      ...region,
      key: `region-${nextKey++}`,
    }));

    /**
     * @param {string} key
     * @param {'country' | 'percent'} field
     * @param {string} value
     */
    function updateRegion(key, field, value) {
      regions = regions.map((region) =>
        region.key === key ? { ...region, [field]: value } : region
      );
      handle.update();
    }

    return () => {
      const { labels } = handle.props;
      const regionsForSubmit = regions.map(({ country, percent }) => ({
        country,
        percent: parseFloat(String(percent)) || 0,
      }));

      return (
        <>
          <input type="hidden" name="taxMode" value={taxMode} />
          <input
            type="hidden"
            name="taxRegions"
            value={JSON.stringify(regionsForSubmit)}
          />

          <div role="radiogroup" aria-labelledby="tax-mode-label">
            <span
              id="tax-mode-label"
              className="text-text mb-1 block text-sm font-medium"
            >
              {labels.mode}
            </span>
            <div className="mt-1 flex gap-6">
              {['inclusive', 'exclusive'].map((mode) => (
                <label
                  key={mode}
                  className="flex cursor-pointer items-center gap-2"
                >
                  <input
                    type="radio"
                    name="taxModeRadio"
                    value={mode}
                    checked={taxMode === mode}
                    className={RADIO_CLASS}
                    mix={on('change', () => {
                      taxMode = mode;
                      handle.update();
                    })}
                  />
                  <span className="text-text text-sm capitalize">
                    {mode === 'inclusive'
                      ? labels.modeInclusive
                      : labels.modeExclusive}
                  </span>
                </label>
              ))}
            </div>
            <p className="text-text-muted mt-1 text-xs">
              {taxMode === 'inclusive'
                ? labels.helpInclusive
                : labels.helpExclusive}
            </p>
          </div>

          <div>
            <div className="mb-3 flex items-center justify-between">
              <span className="text-text mb-1 block text-sm font-medium">
                {labels.regions}
              </span>
              <button
                type="button"
                className="text-accent inline-flex items-center gap-1 text-sm hover:underline"
                mix={on('click', () => {
                  regions = [
                    ...regions,
                    { key: `region-${nextKey++}`, country: '', percent: 0 },
                  ];
                  handle.update();
                })}
              >
                <PlusIcon className="h-4 w-4" />
                {labels.addRegion}
              </button>
            </div>

            {regions.length === 0 ? (
              <p className="text-text-muted text-sm italic">{labels.empty}</p>
            ) : (
              <div className="space-y-2">
                {regions.map((region) => (
                  <div key={region.key} className="flex items-center gap-3">
                    <input
                      type="text"
                      value={region.country}
                      aria-label={labels.country}
                      placeholder={labels.countryPlaceholder}
                      maxLength={3}
                      className={controlClassName('w-40 uppercase')}
                      mix={on('input', (event) =>
                        updateRegion(
                          region.key,
                          'country',
                          event.currentTarget.value
                        )
                      )}
                    />
                    <input
                      type="number"
                      value={region.percent}
                      aria-label={labels.percent}
                      placeholder="%"
                      min="0"
                      max="100"
                      step="0.01"
                      className={controlClassName('w-24')}
                      mix={on('input', (event) =>
                        updateRegion(
                          region.key,
                          'percent',
                          event.currentTarget.value
                        )
                      )}
                    />
                    <span className="text-text-muted text-sm">%</span>
                    <button
                      type="button"
                      className="text-text-muted hover:text-danger rounded p-1"
                      aria-label={`${labels.removeRegion} ${region.country}`.trim()}
                      mix={on('click', () => {
                        regions = regions.filter(
                          (row) => row.key !== region.key
                        );
                        handle.update();
                      })}
                    >
                      <TrashIcon className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      );
    };
  }
);
