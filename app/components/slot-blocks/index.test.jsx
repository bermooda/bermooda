import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import SlotBlocks from '#/components/slot-blocks';

describe('SlotBlocks', () => {
  it('renders the server-rendered HTML of each plugin block', () => {
    const { container } = render(
      <SlotBlocks
        blocks={[
          { pluginId: 'demo-plugin', html: '<div>Tracked orders: 42</div>' },
          { pluginId: 'empty-plugin', html: '' },
        ]}
      />
    );

    expect(screen.getByText('Tracked orders: 42')).toBeInTheDocument();
    expect(container.querySelectorAll('[data-plugin-block]')).toHaveLength(1);
  });

  it('returns null when no blocks are provided', () => {
    const { container } = render(<SlotBlocks blocks={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
