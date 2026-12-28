// Text contrast of the semantic color tokens in app.css (WCAG 2.2 AA, 4.5:1),
// in both themes.

import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { expectEqual } from '#/test/helpers/expect.js';

const css = readFileSync(new URL('./app.css', import.meta.url), 'utf8');
const MINIMUM = 4.5;

/** @typedef {[number, number, number]} Rgb */

/**
 * The `--color-*` tokens declared as `oklch(l c h)` in a block, as sRGB.
 *
 * @param {RegExp} block
 * @returns {Record<string, Rgb>}
 */
function tokens(block) {
  const body = block.exec(css)?.[1] ?? '';
  return Object.fromEntries(
    [
      ...body.matchAll(
        /--color-([\w-]+):\s*oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)/g
      ),
    ].map(([, name, l, c, h]) => [name, oklchToRgb(+l, +c, +h)])
  );
}

/** @returns {Rgb} */
function oklchToRgb(lightness, chroma, hue) {
  const a = chroma * Math.cos((hue * Math.PI) / 180);
  const b = chroma * Math.sin((hue * Math.PI) / 180);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return /** @type {Rgb} */ (
    [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ].map((value) => {
      const linear = Math.min(1, Math.max(0, value));
      return linear <= 0.0031308
        ? 12.92 * linear
        : 1.055 * linear ** (1 / 2.4) - 0.055;
    })
  );
}

/**
 * `color` at `alpha` over `background`.
 *
 * @param {Rgb} color
 * @param {number} alpha
 * @param {Rgb} background
 */
function over(color, alpha, background) {
  return /** @type {Rgb} */ (
    color.map((value, i) => value * alpha + background[i] * (1 - alpha))
  );
}

/** @param {Rgb} rgb */
function luminance(rgb) {
  const [r, g, b] = rgb.map((value) =>
    value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * @param {Rgb} a
 * @param {Rgb} b
 */
function contrast(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

const light = tokens(/@theme \{([\s\S]*?)\n\}/);
// `tint` is the opacity of badge backgrounds (`bg-accent/15 dark:bg-accent/20`).
const themes = {
  light: { colors: light, tint: 0.15 },
  dark: {
    colors: { ...light, ...tokens(/\n\.dark \{([\s\S]*?)\n\}/) },
    tint: 0.2,
  },
};

describe('color tokens', () => {
  for (const [name, { colors, tint }] of Object.entries(themes)) {
    it(`keep text readable in the ${name} theme`, () => {
      /** @type {Array<[string, number]>} */
      const pairs = [];
      for (const surface of ['bg', 'surface', 'surface-2']) {
        const background = colors[surface];
        for (const text of ['text', 'text-muted']) {
          pairs.push([
            `${text} on ${surface}`,
            contrast(colors[text], background),
          ]);
        }
        for (const text of ['accent', 'success', 'warn', 'danger']) {
          const color = colors[text];
          pairs.push(
            [`${text} on ${surface}`, contrast(color, background)],
            [
              `${text} on its tint on ${surface}`,
              contrast(color, over(color, tint, background)),
            ]
          );
        }
      }
      // Button labels.
      for (const fill of ['accent', 'accent-hover', 'danger']) {
        pairs.push([
          `accent-fg on ${fill}`,
          contrast(colors['accent-fg'], colors[fill]),
        ]);
      }
      const failing = pairs
        .filter(([, ratio]) => !(ratio >= MINIMUM))
        .map(([pair, ratio]) => `${pair}: ${ratio.toFixed(2)}`);
      expectEqual(failing, []);
    });
  }
});
