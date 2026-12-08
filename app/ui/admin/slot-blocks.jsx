// app/ui/admin/slot-blocks.jsx
// Renders the plugin blocks of an admin slot (`dashboard.widgets`, …) as
// Remix components, so their islands work. Each block sits in a
// `display: contents` wrapper, as in the React admin's static HTML.

/**
 * @param {import('remix/component').Handle<{
 *   blocks?: { pluginId: string, component: Function }[],
 *   slotProps?: Record<string, unknown>,
 * }>} handle `blocks` from `getAdminSlotBlockComponents`
 *   (`#/core/admin/slots/index.server`)
 */
export function AdminSlotBlocks(handle) {
  return () => {
    const { blocks = [], slotProps = {} } = handle.props;
    return blocks.map(({ pluginId, component: Block }) => (
      <div key={pluginId} className="contents" data-plugin-block={pluginId}>
        <Block {...slotProps} />
      </div>
    ));
  };
}
