// app/ui/admin/public/collection-type.jsx
// The parts of the collection editor that follow its type select
// (`#collectionType`; React: `useState(collectionType)` in
// `CollectionEditor`, same markup and classes): the second form section,
// with the product picker for manual collections or the rules builder for
// smart ones, and the header's type badge.

import { clientEntry, on } from 'remix/component';

import { Badge } from '#/ui/admin/public/badge.jsx';
import { FormSection } from '#/ui/admin/public/form-section.jsx';
import { Button } from '#/ui/public/button.jsx';
import { Field, Input, Select } from '#/ui/public/form.jsx';

const TYPE_SELECT_ID = 'collectionType';

/**
 * Follows the type select's changes.
 *
 * @param {import('remix/component').Handle<any>} handle
 * @param {(type: string) => void} onType
 */
function followType(handle, onType) {
  handle.queueTask(() => {
    document.addEventListener(
      'change',
      (event) => {
        const target = /** @type {HTMLSelectElement} */ (event.target);
        if (target?.id !== TYPE_SELECT_ID) return;
        onType(target.value);
        handle.update();
      },
      { signal: handle.signal }
    );
  });
}

/**
 * @param {import('remix/component').Handle<{
 *   type: string,
 *   labels: { smart: string, manual: string },
 * }>} handle
 */
export const CollectionTypeBadge = clientEntry(
  import.meta.url,
  function CollectionTypeBadge(handle) {
    let type = handle.props.type;
    followType(handle, (next) => {
      type = next;
    });
    return () => (
      <Badge tone="accent">
        {type === 'smart'
          ? handle.props.labels.smart
          : handle.props.labels.manual}
      </Badge>
    );
  }
);

/**
 * @typedef {{ type: string, value?: string }} Condition
 * @typedef {{
 *   rulesTitle: string,
 *   rulesDescription: string,
 *   productsTitle: string,
 *   productsDescription: string,
 *   products: string,
 *   noProducts: string,
 *   matchMode: string,
 *   matchAll: string,
 *   matchAny: string,
 *   ruleType: string,
 *   ruleTypes: Array<{ value: string, label: string }>,
 *   value: string,
 *   selectCategory: string,
 *   selectTag: string,
 *   inStock: string,
 *   outOfStock: string,
 *   amountPlaceholder: string,
 *   remove: string,
 *   addCondition: string,
 * }} ItemsLabels
 */

/** @returns {Condition} */
function emptyCondition() {
  return { type: 'tag', value: '' };
}

/**
 * The smart collection rules builder (match mode + condition rows).
 *
 * @param {import('remix/component').Handle<{
 *   initialRules?: { match?: string, conditions?: Condition[] } | null,
 *   categories: Array<{ id: string, title: string }>,
 *   tags: Array<{ id: string, name: string }>,
 *   labels: ItemsLabels,
 * }>} handle
 */
function RulesBuilder(handle) {
  const { initialRules } = handle.props;
  let match = initialRules?.match === 'any' ? 'any' : 'all';
  /** @type {Condition[]} */
  let conditions = initialRules?.conditions?.length
    ? initialRules.conditions.map((condition) => ({ ...condition }))
    : [emptyCondition()];
  // Stable row keys, as React's index keys were for the inputs' state.
  let keys = conditions.map((_, index) => index);
  let nextKey = conditions.length;

  /**
   * @param {number} index
   * @param {'type' | 'value'} field
   * @param {string} value
   */
  function update(index, field, value) {
    conditions = conditions.map((row, i) =>
      i === index ? { ...row, [field]: value } : row
    );
    handle.update();
  }

  return () => {
    const { categories, tags, labels } = handle.props;
    /** @param {number} index */
    const onValue = (index) =>
      on('change', (/** @type {Event} */ event) =>
        update(
          index,
          'value',
          /** @type {HTMLInputElement} */ (event.currentTarget).value
        )
      );

    return (
      <div className="border-border space-y-4 rounded-lg border p-4">
        <Field label={labels.matchMode} htmlFor="rules-match">
          <Select
            id="rules-match"
            value={match}
            mix={on('change', (event) => {
              match = event.currentTarget.value;
              handle.update();
            })}
          >
            <option value="all">{labels.matchAll}</option>
            <option value="any">{labels.matchAny}</option>
          </Select>
        </Field>

        <input type="hidden" name="rulesMatch" value={match} />

        {conditions.map((condition, index) => (
          <div key={keys[index]} className="flex flex-wrap items-end gap-3">
            <Field
              label={labels.ruleType}
              htmlFor={`rule-type-${keys[index]}`}
              className="min-w-40 flex-1"
            >
              <Select
                id={`rule-type-${keys[index]}`}
                value={condition.type}
                mix={on('change', (event) =>
                  update(index, 'type', event.currentTarget.value)
                )}
              >
                {labels.ruleTypes.map((type) => (
                  <option key={type.value} value={type.value}>
                    {type.label}
                  </option>
                ))}
              </Select>
            </Field>

            <Field
              label={labels.value}
              htmlFor={`rule-value-${keys[index]}`}
              className="min-w-48 flex-1"
            >
              {condition.type === 'category' ? (
                <Select
                  id={`rule-value-${keys[index]}`}
                  value={String(condition.value ?? '')}
                  mix={onValue(index)}
                >
                  <option value="">{labels.selectCategory}</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.title}
                    </option>
                  ))}
                </Select>
              ) : condition.type === 'in_stock' ? (
                <Select
                  id={`rule-value-${keys[index]}`}
                  value={String(condition.value ?? 'true')}
                  mix={onValue(index)}
                >
                  <option value="true">{labels.inStock}</option>
                  <option value="false">{labels.outOfStock}</option>
                </Select>
              ) : condition.type === 'tag' ? (
                <Select
                  id={`rule-value-${keys[index]}`}
                  value={String(condition.value ?? '')}
                  mix={onValue(index)}
                >
                  <option value="">{labels.selectTag}</option>
                  {tags.map((tag) => (
                    <option key={tag.id} value={tag.name}>
                      {tag.name}
                    </option>
                  ))}
                </Select>
              ) : (
                <Input
                  id={`rule-value-${keys[index]}`}
                  type="number"
                  min="0"
                  value={condition.value ?? ''}
                  placeholder={labels.amountPlaceholder}
                  mix={on('input', (event) =>
                    update(index, 'value', event.currentTarget.value)
                  )}
                />
              )}
            </Field>

            <input
              type="hidden"
              name={`ruleType[${index}]`}
              value={condition.type}
            />
            <input
              type="hidden"
              name={`ruleValue[${index}]`}
              value={condition.value ?? ''}
            />

            <Button
              type="button"
              variant="secondary"
              mix={on('click', () => {
                conditions = conditions.filter((_, i) => i !== index);
                keys = keys.filter((_, i) => i !== index);
                handle.update();
              })}
            >
              {labels.remove}
            </Button>
          </div>
        ))}

        <Button
          type="button"
          variant="secondary"
          mix={on('click', () => {
            conditions = [...conditions, emptyCondition()];
            keys = [...keys, nextKey++];
            handle.update();
          })}
        >
          {labels.addCondition}
        </Button>
      </div>
    );
  };
}

/**
 * The manual collection's product checkboxes.
 *
 * @param {import('remix/component').Handle<{
 *   products: Array<{ id: string, title: string, sku?: string | null, selected?: boolean }>,
 *   noProducts: string,
 * }>} handle
 */
function ProductPicker(handle) {
  return () => {
    const { products, noProducts } = handle.props;
    return (
      <div className="border-border max-h-80 space-y-1 overflow-y-auto rounded-lg border p-2">
        {products.map((product) => (
          <label
            key={product.id}
            className="hover:bg-surface-2 flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 transition-colors"
          >
            <input
              type="checkbox"
              name="productIds[]"
              value={product.id}
              defaultChecked={product.selected}
              className="border-border text-accent focus:ring-accent bg-surface h-4 w-4 rounded"
            />
            <span className="text-text min-w-0 flex-1 truncate text-sm font-medium">
              {product.title}
            </span>
            {product.sku ? (
              <span className="text-text-muted font-mono text-xs">
                {product.sku}
              </span>
            ) : null}
          </label>
        ))}
        {!products.length ? (
          <p className="text-text-muted px-2 py-3 text-sm">{noProducts}</p>
        ) : null}
      </div>
    );
  };
}

/**
 * @param {import('remix/component').Handle<{
 *   type: string,
 *   rules?: { match?: string, conditions?: Condition[] } | null,
 *   products: Array<{ id: string, title: string, sku?: string | null, selected?: boolean }>,
 *   categories: Array<{ id: string, title: string }>,
 *   tags: Array<{ id: string, name: string }>,
 *   labels: ItemsLabels,
 * }>} handle
 */
export const CollectionItemsSection = clientEntry(
  import.meta.url,
  function CollectionItemsSection(handle) {
    let type = handle.props.type;
    followType(handle, (next) => {
      type = next;
    });

    return () => {
      const { rules, products, categories, tags, labels } = handle.props;
      const smart = type === 'smart';
      return (
        <FormSection
          title={smart ? labels.rulesTitle : labels.productsTitle}
          description={
            smart ? labels.rulesDescription : labels.productsDescription
          }
          last
        >
          <div className="max-w-2xl">
            {smart ? (
              <RulesBuilder
                initialRules={rules}
                categories={categories}
                tags={tags}
                labels={labels}
              />
            ) : (
              <Field label={labels.products}>
                <ProductPicker
                  products={products}
                  noProducts={labels.noProducts}
                />
              </Field>
            )}
          </div>
        </FormSection>
      );
    };
  }
);
