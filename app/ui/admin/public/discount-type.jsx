// app/ui/admin/public/discount-type.jsx
// The discount editor's type-dependent fields (React: `useState(type)` in
// `DiscountEditor`): the type select, the value field whose label and
// placeholder follow the type, and the currency field, hidden but keeping
// its place for percent discounts. `DiscountTypeLabel` is the header badge
// text, which follows the select too.

import { clientEntry, on } from 'remix/component';

import { cx } from '#/ui/public/cx.js';
import { Field, Input, Select } from '#/ui/public/form.jsx';

const TYPE_SELECT_ID = 'discount-type';

/**
 * @param {import('remix/component').Handle<{
 *   type: 'percent' | 'fixed',
 *   value?: number | string,
 *   currency?: string,
 *   labels: {
 *     type: string,
 *     typePercent: string,
 *     typeFixed: string,
 *     valuePercent: string,
 *     valueCents: string,
 *     currency: string,
 *     currencyPlaceholder: string,
 *   },
 * }>} handle `type`, `value` and `currency` are the saved discount's
 */
export const DiscountTypeFields = clientEntry(
  import.meta.url,
  function DiscountTypeFields(handle) {
    let type = handle.props.type;

    return () => {
      const { value = '', currency = '', labels } = handle.props;
      return (
        <>
          <Field
            className="sm:col-span-3"
            label={labels.type}
            htmlFor={TYPE_SELECT_ID}
          >
            <Select
              id={TYPE_SELECT_ID}
              name="type"
              required
              defaultValue={type}
              mix={on('change', (event) => {
                type = /** @type {HTMLSelectElement} */ (event.currentTarget)
                  .value;
                handle.update();
              })}
            >
              <option value="percent">{labels.typePercent}</option>
              <option value="fixed">{labels.typeFixed}</option>
            </Select>
          </Field>

          <Field
            className="sm:col-span-3"
            label={type === 'percent' ? labels.valuePercent : labels.valueCents}
            htmlFor="discount-value"
          >
            <Input
              id="discount-value"
              type="number"
              name="value"
              required
              min="1"
              defaultValue={value}
              placeholder={type === 'percent' ? '10' : '1000'}
            />
          </Field>

          <Field
            className={cx('sm:col-span-3', type !== 'fixed' && 'invisible')}
            label={labels.currency}
            htmlFor="discount-currency"
          >
            <Input
              id="discount-currency"
              type="text"
              name="currency"
              defaultValue={currency}
              placeholder={labels.currencyPlaceholder}
              maxLength={3}
              className="uppercase"
            />
          </Field>
        </>
      );
    };
  }
);

/**
 * @param {import('remix/component').Handle<{
 *   type: 'percent' | 'fixed',
 *   percent: string,
 *   fixed: string,
 * }>} handle
 */
export const DiscountTypeLabel = clientEntry(
  import.meta.url,
  function DiscountTypeLabel(handle) {
    let type = handle.props.type;

    handle.queueTask(() => {
      document.addEventListener(
        'change',
        (event) => {
          const target = /** @type {HTMLElement} */ (event.target);
          if (target.id !== TYPE_SELECT_ID) return;
          type = /** @type {HTMLSelectElement} */ (target).value;
          handle.update();
        },
        { signal: handle.signal }
      );
    });

    return () => (type === 'fixed' ? handle.props.fixed : handle.props.percent);
  }
);
