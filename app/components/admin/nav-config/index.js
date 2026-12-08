/**
 * Admin sidebar navigation groups, for both the React and the Remix admin
 * shell. `label` and item `name` are i18n message keys (e.g.
 * `admin.nav.products`); `icon` names a Heroicons outline icon
 * (`@heroicons/react/24/outline`, `#/ui/public/icons/outline-24`).
 *
 * @type {Array<{ label: string, icon: string, items: Array<{ name: string, href: string, icon: string }> }>}
 */
export const NAV_GROUPS = [
  {
    label: 'admin.nav.overview',
    icon: 'ChartBarIcon',
    items: [
      {
        name: 'admin.nav.dashboard',
        href: '/admin/dashboard',
        icon: 'ChartBarIcon',
      },
      {
        name: 'admin.nav.reports',
        href: '/admin/reports',
        icon: 'DocumentChartBarIcon',
      },
      {
        name: 'admin.nav.auditLog',
        href: '/admin/audit-log',
        icon: 'ClipboardDocumentListIcon',
      },
    ],
  },
  {
    label: 'admin.nav.catalog',
    icon: 'CubeIcon',
    items: [
      { name: 'admin.nav.products', href: '/admin/products', icon: 'CubeIcon' },
      {
        name: 'admin.nav.categories',
        href: '/admin/categories',
        icon: 'RectangleStackIcon',
      },
      {
        name: 'admin.nav.priceLists',
        href: '/admin/price-lists',
        icon: 'ListBulletIcon',
      },
      {
        name: 'admin.nav.collections',
        href: '/admin/collections',
        icon: 'Square3Stack3DIcon',
      },
      {
        name: 'admin.nav.inventory',
        href: '/admin/inventory',
        icon: 'BuildingStorefrontIcon',
      },
      {
        name: 'admin.nav.backInStock',
        href: '/admin/back-in-stock',
        icon: 'BellAlertIcon',
      },
      {
        name: 'admin.nav.wishlists',
        href: '/admin/wishlists',
        icon: 'HeartIcon',
      },
      {
        name: 'admin.nav.import',
        href: '/admin/import',
        icon: 'ArrowDownOnSquareIcon',
      },
    ],
  },
  {
    label: 'admin.nav.content',
    icon: 'DocumentTextIcon',
    items: [
      {
        name: 'admin.nav.pages',
        href: '/admin/pages',
        icon: 'DocumentTextIcon',
      },
      { name: 'admin.nav.menus', href: '/admin/menus', icon: 'Bars3Icon' },
      { name: 'admin.nav.reviews', href: '/admin/reviews', icon: 'StarIcon' },
    ],
  },
  {
    label: 'admin.nav.sales',
    icon: 'ShoppingBagIcon',
    items: [
      {
        name: 'admin.nav.orders',
        href: '/admin/orders',
        icon: 'ShoppingBagIcon',
      },
      {
        name: 'admin.nav.returns',
        href: '/admin/returns',
        icon: 'ArrowUturnLeftIcon',
      },
      {
        name: 'admin.nav.discounts',
        href: '/admin/discounts',
        icon: 'ReceiptPercentIcon',
      },
      {
        name: 'admin.nav.giftCards',
        href: '/admin/gift-cards',
        icon: 'GiftIcon',
      },
      {
        name: 'admin.nav.subscriptions',
        href: '/admin/subscriptions',
        icon: 'ArrowPathIcon',
      },
      { name: 'admin.nav.pos', href: '/admin/pos', icon: 'DeviceTabletIcon' },
      {
        name: 'admin.nav.quotes',
        href: '/admin/quotes',
        icon: 'DocumentDuplicateIcon',
      },
    ],
  },
  {
    label: 'admin.nav.customers',
    icon: 'UserGroupIcon',
    items: [
      {
        name: 'admin.nav.customers',
        href: '/admin/customers',
        icon: 'UserIcon',
      },
      {
        name: 'admin.nav.customerGroups',
        href: '/admin/customer-groups',
        icon: 'UserGroupIcon',
      },
      {
        name: 'admin.nav.companies',
        href: '/admin/companies',
        icon: 'BuildingOffice2Icon',
      },
      { name: 'admin.nav.loyalty', href: '/admin/loyalty', icon: 'StarIcon' },
    ],
  },
  {
    label: 'admin.nav.growth',
    icon: 'ArrowTrendingUpIcon',
    items: [
      {
        name: 'admin.nav.marketing',
        href: '/admin/marketing',
        icon: 'ArrowTrendingUpIcon',
      },
      {
        name: 'admin.nav.channels',
        href: '/admin/channels',
        icon: 'GlobeAltIcon',
      },
    ],
  },
  {
    label: 'admin.nav.configuration',
    icon: 'Cog6ToothIcon',
    items: [
      {
        name: 'admin.nav.themes',
        href: '/admin/themes',
        icon: 'PaintBrushIcon',
      },
      {
        name: 'admin.nav.plugins',
        href: '/admin/plugins',
        icon: 'PuzzlePieceIcon',
      },
      {
        name: 'admin.nav.api',
        href: '/admin/api-settings',
        icon: 'CodeBracketIcon',
      },
      {
        name: 'admin.nav.settings',
        href: '/admin/settings',
        icon: 'Cog6ToothIcon',
      },
    ],
  },
];

/**
 * Quick actions surfaced at the top of the command palette.
 * `name` and `group` are i18n message keys (e.g. `admin.command.newProduct`).
 *
 * @type {Array<{ name: string, href: string, icon: string, group: string, external?: boolean }>}
 */
export const QUICK_ACTIONS = [
  {
    name: 'admin.command.newProduct',
    href: '/admin/products/new',
    icon: 'PlusIcon',
    group: 'admin.command.quickActions',
  },
  {
    name: 'admin.command.newPage',
    href: '/admin/pages/new',
    icon: 'DocumentPlusIcon',
    group: 'admin.command.quickActions',
  },
  // {
  //   name: 'New customer',
  //   href: '/admin/customers/new',
  //   icon: 'PlusIcon',
  //   group: 'Quick actions',
  // },
  // {
  //   name: 'New category',
  //   href: '/admin/categories/new',
  //   icon: 'PlusIcon',
  //   group: 'Quick actions',
  // },
  // {
  //   name: 'New discount',
  //   href: '/admin/discounts/new',
  //   icon: 'PlusIcon',
  //   group: 'Quick actions',
  // },
  {
    name: 'admin.command.viewStorefront',
    href: '/',
    icon: 'ComputerDesktopIcon',
    group: 'admin.command.quickActions',
    external: true,
  },
];

/**
 * Flat list of all command palette destinations.
 * Item `name` and `group` are i18n message keys until callers translate for display.
 *
 * @returns {Array<{ name: string, href: string, icon: string, group: string, external?: boolean }>}
 */
export function getAllCommandItems() {
  const navItems = NAV_GROUPS.flatMap((group) =>
    group.items.map((item) => ({
      ...item,
      group: group.label,
    }))
  );

  return [...QUICK_ACTIONS, ...navItems];
}

/**
 * Filter command palette items by search query.
 * Matches against message key segments (e.g. `catalog` → `admin.nav.catalog`).
 * Callers that translate for display should filter pre-translated items instead.
 *
 * @param {ReturnType<typeof getAllCommandItems>} items
 * @param {string} query
 * @returns {ReturnType<typeof getAllCommandItems>}
 */
export function filterCommandItems(items, query) {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return items;

  return items.filter(
    (item) =>
      item.name.toLowerCase().includes(normalized) ||
      item.group.toLowerCase().includes(normalized)
  );
}

/**
 * Group filtered items by their section message key, preserving order.
 *
 * @param {ReturnType<typeof getAllCommandItems>} items
 * @returns {Array<{ label: string, items: ReturnType<typeof getAllCommandItems> }>}
 */
export function groupCommandItems(items) {
  /** @type {Map<string, ReturnType<typeof getAllCommandItems>>} */
  const groups = new Map();

  for (const item of items) {
    const existing = groups.get(item.group);
    if (existing) {
      existing.push(item);
    } else {
      groups.set(item.group, [item]);
    }
  }

  return Array.from(groups.entries()).map(([label, groupItems]) => ({
    label,
    items: groupItems,
  }));
}
