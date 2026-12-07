// app/ui/storefront/slot-blocks.jsx
// Renders the plugin blocks of a slot on the server.

/**
 * Renders each block (a `remix/component` component from a plugin's
 * `blocks`) with `slotProps` as its props. Blocks come from the page data
 * (`slotBlocks['home.hero']`) or, for the layout slots, from
 * `getStorefront(handle).slotBlocks`.
 *
 * @param {import('remix/component').Handle<{
 *   blocks?: { pluginId: string, component: Function }[],
 *   slotProps?: Record<string, unknown>,
 * }>} handle
 */
export function SlotBlocks(handle) {
  return () => {
    const { blocks = [], slotProps = {} } = handle.props;
    return blocks.map(({ pluginId, component: Block }) =>
      Block ? <Block key={pluginId} {...slotProps} /> : null
    );
  };
}
