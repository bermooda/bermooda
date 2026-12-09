import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { expect } from 'remix/assert';

import { mapVariants } from './headless-variants.mjs';

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
);

describe('mapVariants', () => {
  it('maps Headless UI state variants to @remix-run/ui attributes', () => {
    expect(
      mapVariants(
        'data-focus:bg-accent data-active:bg-surface-2 data-open:ring data-selected:font-semibold data-disabled:opacity-50 data-checked:bg-accent data-hover:underline'
      ).output
    ).toBe(
      'data-[highlighted=true]:bg-accent aria-expanded:bg-surface-2 aria-expanded:ring aria-selected:font-semibold aria-disabled:opacity-50 aria-checked:bg-accent hover:underline'
    );
  });

  it('maps group, named group, peer and stacked forms', () => {
    expect(
      mapVariants(
        'group-data-focus:text-accent-fg group-data-selected:flex peer/item-data-open:block dark:data-focus:bg-dark-700 md:group-data-hover:underline'
      ).output
    ).toBe(
      'group-data-[highlighted=true]:text-accent-fg group-aria-selected:flex peer/item-aria-expanded:block dark:data-[highlighted=true]:bg-dark-700 md:group-hover:underline'
    );
  });

  it('rewrites class strings inside a module and counts the changes', () => {
    const source = [
      "const ITEM = 'px-3 data-focus:bg-accent';",
      '<MenuButton className={`flex ${x} data-active:bg-surface-2`} />',
      '<div className="data-closed:opacity-0 data-[highlighted=true]:bg-x" />',
    ].join('\n');
    const { output, changes } = mapVariants(source);
    expect(changes).toBe(2);
    expect(output).toContain("'px-3 data-[highlighted=true]:bg-accent'");
    expect(output).toContain('data-[highlighted=true]:bg-x');
    expect(output).toContain('aria-expanded:bg-surface-2');
    // Transitions keep `data-closed:` (the kit's Dialog sets it).
    expect(output).toContain('data-closed:opacity-0');
  });

  it('leaves look-alikes alone', () => {
    const source =
      "el.dataset.focus; 'data-focus'; data-focused:x; mydata-focus:x; data-focus-visible:x";
    expect(mapVariants(source)).toMatchObject({ output: source, changes: 0 });
  });

  it('reports Transition variants it cannot map, with their line', () => {
    const { unmapped } = mapVariants(
      "'a'\n'transition data-enter:duration-200 data-leave:duration-150'"
    );
    expect(unmapped).toEqual([
      { line: 2, variant: 'data-enter:' },
      { line: 2, variant: 'data-leave:' },
    ]);
  });

  it('finds no Headless UI variants left in the Remix UI kit', async () => {
    const dir = path.join(ROOT, 'app/ui');
    const files = (await readdir(dir, { recursive: true })).filter((file) =>
      /\.jsx?$/.test(file)
    );
    for (const file of files) {
      const source = await readFile(path.join(dir, file), 'utf8');
      const { changes, unmapped } = mapVariants(source);
      expect({ file, changes, unmapped }).toEqual({
        file,
        changes: 0,
        unmapped: [],
      });
    }
  });
});
