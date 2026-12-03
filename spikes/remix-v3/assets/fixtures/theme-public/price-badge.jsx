// Spike B fixture, copied into app/themes/default/public/ by server.jsx.
// A theme island that imports (1) a package that exists only in the theme's
// own node_modules, (2) a core client-safe helper through the `#/` alias with
// no extension, and (3) a sibling module through a relative path.
import { loadStripe } from '@stripe/stripe-js';
import { clientEntry, on } from 'remix/component';

import { formatPrice } from '#/core/currency/format';

import { label } from './price-badge-label';

export const PriceBadge = clientEntry(
  import.meta.url,
  function PriceBadge(handle) {
    let qty = 1;
    return () => {
      const { cents, currency } = handle.props;
      return (
        <div
          class="inline-flex items-center gap-3 rounded-lg bg-zinc-100 px-3 py-2"
          data-testid="badge"
        >
          <span>{label}</span>
          <strong data-testid="total">
            {formatPrice(cents * qty, currency, 'en')}
          </strong>
          <button
            type="button"
            class="rounded bg-zinc-900 px-2 text-white"
            data-testid="inc"
            mix={on('click', () => {
              qty++;
              handle.update();
            })}
          >
            +
          </button>
          <span data-testid="stripe">{typeof loadStripe}</span>
        </div>
      );
    };
  }
);
