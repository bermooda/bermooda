/**
 * Renders the plugin blocks of an admin slot. Blocks are `remix/component`
 * components (extension contract 2), which React cannot render, so admin
 * loaders render them on the server (`getAdminSlotBlocksMap` in
 * `#/core/admin/slots/index.server`) and pass `{ pluginId, html }`: static
 * HTML until the admin moves to Remix.
 *
 * @param {{ blocks?: Array<{ pluginId: string, html: string }> }} props
 */
export default function SlotBlocks({ blocks = [] }) {
  if (!blocks.length) return null;

  return (
    <>
      {blocks.map(({ pluginId, html }) =>
        html ? (
          <div
            key={pluginId}
            className="contents"
            data-plugin-block={pluginId}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        ) : null
      )}
    </>
  );
}
