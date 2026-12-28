// app/ui/admin/public/shipping-zones.jsx
// The shipping zones of the settings (React: `ShippingTab`, same markup and
// classes): one card per zone with its name, countries, rate and free
// shipping threshold, added and removed in place. Posts `shippingZones`
// (JSON); the server trims names and derives ids for new zones
// (`parseAdminShippingZonesInput`).

import { clientEntry, on } from 'remix/component';

import { controlClassName } from '#/ui/public/form.jsx';
import { PlusIcon, TrashIcon } from '#/ui/public/icons/outline-24.js';

/**
 * @typedef {{
 *   key: string,
 *   id: string | null,
 *   name: string,
 *   countries: string | string[],
 *   rateCents: number | string,
 *   freeOverCents?: number | string | null,
 *   estimatedDays?: unknown,
 * }} Zone
 */

/** @param {Zone['countries']} countries */
function countriesText(countries) {
  if (typeof countries === 'string') return countries;
  return Array.isArray(countries) ? countries.join(', ') : '';
}

/**
 * @param {import('remix/component').Handle<{
 *   zones: Array<Record<string, any>>,
 *   labels: {
 *     help: string,
 *     zonesCount: string,
 *     zonesCountOne: string,
 *     addZone: string,
 *     empty: string,
 *     zoneLabel: string,
 *     zoneName: string,
 *     zoneNamePlaceholder: string,
 *     countries: string,
 *     countriesPlaceholder: string,
 *     rate: string,
 *     ratePlaceholder: string,
 *     freeOver: string,
 *     freeOverPlaceholder: string,
 *   },
 * }>} handle `zonesCount` / `zonesCountOne` have a `{count}` placeholder
 */
export const ShippingZones = clientEntry(
  import.meta.url,
  function ShippingZones(handle) {
    let nextKey = 0;
    /** @type {Zone[]} */
    let zones = handle.props.zones.map((zone) => ({
      ...zone,
      name: zone.name ?? zone.label ?? '',
      id: zone.id ?? null,
      key: `zone-${nextKey++}`,
    }));

    /**
     * @param {string} key
     * @param {keyof Zone} field
     * @param {string} value
     */
    function updateZone(key, field, value) {
      zones = zones.map((zone) =>
        zone.key === key ? { ...zone, [field]: value } : zone
      );
      handle.update();
    }

    return () => {
      const { labels } = handle.props;
      const zonesForSubmit = zones.map(
        ({ id, name, countries, rateCents, freeOverCents, estimatedDays }) => ({
          id,
          name,
          countries: countriesText(countries),
          rateCents,
          freeOverCents,
          estimatedDays,
        })
      );
      const count = (
        zones.length === 1 ? labels.zonesCountOne : labels.zonesCount
      ).replace('{count}', String(zones.length));

      return (
        <>
          <input
            type="hidden"
            name="shippingZones"
            value={JSON.stringify(zonesForSubmit)}
          />

          <p className="text-text-muted text-sm">{labels.help}</p>

          <div className="flex items-center justify-between">
            <span className="text-text text-sm font-medium">{count}</span>
            <button
              type="button"
              className="text-accent inline-flex items-center gap-1 text-sm hover:underline"
              mix={on('click', () => {
                zones = [
                  ...zones,
                  {
                    key: `zone-${nextKey++}`,
                    id: null,
                    name: '',
                    countries: '',
                    rateCents: 0,
                    freeOverCents: '',
                  },
                ];
                handle.update();
              })}
            >
              <PlusIcon className="h-4 w-4" />
              {labels.addZone}
            </button>
          </div>

          {zones.length === 0 ? (
            <p className="text-text-muted text-sm italic">{labels.empty}</p>
          ) : (
            <div className="space-y-3">
              {zones.map((zone) => (
                <div
                  key={zone.key}
                  className="border-border space-y-3 rounded-lg border p-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-text text-sm font-medium">
                      {labels.zoneLabel}
                    </span>
                    <button
                      type="button"
                      className="text-text-muted hover:text-danger rounded p-1"
                      aria-label={`${labels.removeZone} ${zone.name}`.trim()}
                      mix={on('click', () => {
                        zones = zones.filter((row) => row.key !== zone.key);
                        handle.update();
                      })}
                    >
                      <TrashIcon className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor={`${zone.key}-zoneName`}
                        className="text-text-muted mb-1 block text-xs font-medium"
                      >
                        {labels.zoneName}
                      </label>
                      <input
                        id={`${zone.key}-zoneName`}
                        type="text"
                        value={zone.name}
                        placeholder={labels.zoneNamePlaceholder}
                        className={controlClassName()}
                        mix={on('input', (event) =>
                          updateZone(
                            zone.key,
                            'name',
                            event.currentTarget.value
                          )
                        )}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`${zone.key}-countries`}
                        className="text-text-muted mb-1 block text-xs font-medium"
                      >
                        {labels.countries}
                      </label>
                      <input
                        id={`${zone.key}-countries`}
                        type="text"
                        value={countriesText(zone.countries)}
                        placeholder={labels.countriesPlaceholder}
                        className={controlClassName('uppercase')}
                        mix={on('input', (event) =>
                          updateZone(
                            zone.key,
                            'countries',
                            event.currentTarget.value
                          )
                        )}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`${zone.key}-rate`}
                        className="text-text-muted mb-1 block text-xs font-medium"
                      >
                        {labels.rate}
                      </label>
                      <input
                        id={`${zone.key}-rate`}
                        type="number"
                        value={zone.rateCents}
                        placeholder={labels.ratePlaceholder}
                        min="0"
                        className={controlClassName()}
                        mix={on('input', (event) =>
                          updateZone(
                            zone.key,
                            'rateCents',
                            event.currentTarget.value
                          )
                        )}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`${zone.key}-freeOver`}
                        className="text-text-muted mb-1 block text-xs font-medium"
                      >
                        {labels.freeOver}
                      </label>
                      <input
                        id={`${zone.key}-freeOver`}
                        type="number"
                        value={zone.freeOverCents ?? ''}
                        placeholder={labels.freeOverPlaceholder}
                        min="0"
                        className={controlClassName()}
                        mix={on('input', (event) =>
                          updateZone(
                            zone.key,
                            'freeOverCents',
                            event.currentTarget.value
                          )
                        )}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      );
    };
  }
);
