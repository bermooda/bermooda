// app/ui/admin/public/gift-card-amount.jsx
// The gift card balance and currency fields: the balance's `min` and `step`
// follow the selected currency (0.01, or 1 for zero-decimal currencies), as
// React's `useState(currency)` in `GiftCardEditor` did.

import { clientEntry, on } from 'remix/component';

import { Field, Input, Select } from '#/ui/public/form.jsx';

/**
 * @param {import('remix/component').Handle<{
 *   currencies: string[],
 *   defaultCurrency: string,
 *   steps: Record<string, string>,
 *   labels: { balance: string, balancePlaceholder: string, currency: string },
 * }>} handle `steps`: the input step of each currency
 *   (`currencyInputStep`)
 */
export const GiftCardAmountFields = clientEntry(
  import.meta.url,
  function GiftCardAmountFields(handle) {
    let currency = handle.props.defaultCurrency;

    return () => {
      const { currencies, steps, labels } = handle.props;
      const step = steps[currency];
      return (
        <>
          <Field
            className="sm:col-span-2"
            label={labels.balance}
            htmlFor="gift-card-balance"
          >
            <Input
              id="gift-card-balance"
              name="balance"
              type="number"
              min={step}
              step={step}
              required
              placeholder={labels.balancePlaceholder}
            />
          </Field>
          <Field
            className="sm:col-span-2"
            label={labels.currency}
            htmlFor="gift-card-currency"
          >
            <Select
              id="gift-card-currency"
              name="currency"
              defaultValue={currency}
              mix={on('change', (event) => {
                currency = /** @type {HTMLSelectElement} */ (
                  event.currentTarget
                ).value;
                handle.update();
              })}
            >
              {currencies.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </Select>
          </Field>
        </>
      );
    };
  }
);
