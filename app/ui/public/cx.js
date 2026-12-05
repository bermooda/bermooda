// app/ui/public/cx.js
// Joins class names, skipping falsy values: the subset of `clsx` bermooda
// uses (strings, conditionals and nested arrays).

/**
 * @typedef {string | number | false | null | undefined | ClassValue[]} ClassValue
 */

/**
 * @param {...ClassValue} values
 * @returns {string}
 * @example cx('px-2', isActive && 'font-bold', ['a', cond && 'b']) // 'px-2 a'
 */
export function cx(...values) {
  let result = '';
  for (const value of values) {
    if (!value) continue;
    const part = Array.isArray(value) ? cx(...value) : String(value);
    if (part) result = result ? `${result} ${part}` : part;
  }
  return result;
}
