// app/ui/fixtures/editor-form.js
// Data of the editor form fixture, shared by its Remix page
// (editor-form-page.jsx) and the React reference that `npm run visual:ui`
// renders from the admin's React components with the same values.

export const LOCALES = ['en', 'de', 'fr'];

export const STATUSES = [
  { value: 'draft', label: 'Draft' },
  { value: 'active', label: 'Active' },
  { value: 'archived', label: 'Archived' },
];

export const CATEGORIES = [
  { value: 'shirts', label: 'Shirts', description: 'Tops with buttons' },
  { value: 'knitwear', label: 'Knitwear', description: 'Sweaters, cardigans' },
  { value: 'outerwear', label: 'Outerwear', description: 'Coats, jackets' },
  { value: 'accessories', label: 'Accessories' },
];

/**
 * @typedef {object} EditorValues
 * @property {Record<string, string>} title by locale
 * @property {Record<string, string>} description by locale
 * @property {string} price
 * @property {string} status
 * @property {string} category
 */

/** @type {EditorValues} */
export const DEFAULT_VALUES = {
  title: { en: 'Linen shirt', de: 'Leinenhemd', fr: '' },
  description: {
    en: 'Breathable linen, relaxed fit.',
    de: 'Atmungsaktives Leinen, lockere Passform.',
    fr: '',
  },
  price: '45.00',
  status: 'active',
  category: 'shirts',
};

/** Values that fail validation, for the `errors` state. */
export const INVALID_VALUES = {
  ...DEFAULT_VALUES,
  title: { ...DEFAULT_VALUES.title, en: '' },
  price: '4x',
};

/**
 * Reads the submitted form.
 *
 * @param {FormData} form
 * @returns {EditorValues}
 */
export function readEditorForm(form) {
  const field = (name) => String(form.get(name) ?? '');
  return {
    title: Object.fromEntries(LOCALES.map((l) => [l, field(`title.${l}`)])),
    description: Object.fromEntries(
      LOCALES.map((l) => [l, field(`description.${l}`)])
    ),
    price: field('price'),
    status: field('status'),
    category: field('category'),
  };
}

/**
 * Field errors, keyed by field name (`title.en`, `price`).
 *
 * @param {EditorValues} values
 * @returns {Record<string, string>}
 */
export function validateEditorForm(values) {
  /** @type {Record<string, string>} */
  const errors = {};
  if (!values.title.en.trim()) errors['title.en'] = 'Enter a title.';
  if (!/^\d+(\.\d{1,2})?$/.test(values.price.trim())) {
    errors.price = 'Enter a price like 45.00.';
  }
  if (!STATUSES.some((status) => status.value === values.status)) {
    errors.status = 'Choose a status.';
  }
  return errors;
}
