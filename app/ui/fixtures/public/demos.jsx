// app/ui/fixtures/public/demos.jsx
// Islands of the UI kit fixture pages (/dev/ui/*, not in production).

import { clientEntry, on } from 'remix/component';

import { Button } from '#/ui/public/button.jsx';
import { Combobox, onComboboxChange } from '#/ui/public/combobox.jsx';
import { cx } from '#/ui/public/cx.js';
import { Dialog } from '#/ui/public/dialog.jsx';
import {
  ArrowRightStartOnRectangleIcon,
  ChevronDownIcon,
  ComputerDesktopIcon,
  MoonIcon,
  ShieldCheckIcon,
} from '#/ui/public/icons/outline-24.js';
import {
  Menu,
  MenuButton,
  MenuItem,
  MenuItems,
  MenuSeparator,
} from '#/ui/public/menu.jsx';
import { Popover, PopoverButton, PopoverPanel } from '#/ui/public/popover.jsx';
import { Tab, TabList, TabPanel, Tabs } from '#/ui/public/tabs.jsx';
import { showToast } from '#/ui/public/toast.jsx';

export const DialogDemo = clientEntry(
  import.meta.url,
  function DialogDemo(handle) {
    let open = false;
    const toggle = (next) => () => {
      open = next;
      handle.update();
    };
    return () => (
      <div>
        <Button data-demo="open-dialog" mix={on('click', toggle(true))}>
          Open dialog
        </Button>
        <Dialog
          open={open}
          onClose={toggle(false)}
          labelledBy={`${handle.id}-title`}
        >
          <h2
            id={`${handle.id}-title`}
            className="text-text text-base font-semibold"
          >
            Archive product?
          </h2>
          <p className="text-text-muted mt-2 text-sm">
            Archived products are hidden from the storefront. You can restore
            them later.
          </p>
          <div className="mt-6 flex justify-end gap-3">
            <Button data-demo="close-dialog" mix={on('click', toggle(false))}>
              Cancel
            </Button>
            <Button variant="primary" mix={on('click', toggle(false))}>
              Archive
            </Button>
          </div>
        </Dialog>
      </div>
    );
  }
);

const ITEM =
  'text-text data-[highlighted=true]:bg-accent data-[highlighted=true]:text-accent-fg group col-span-full grid w-full cursor-default grid-cols-[auto_1fr] items-center rounded-lg px-3 py-1.5 text-left text-sm focus:outline-hidden aria-disabled:opacity-50';
const ITEM_ICON =
  'text-text-muted group-data-[highlighted=true]:text-accent-fg mr-2 h-4 w-4';

/** The admin user menu (app/routes/admin/_layout.jsx) on the kit's Menu. */
export const MenuDemo = clientEntry(import.meta.url, function MenuDemo(handle) {
  let selected = '';
  return () => (
    <div className="flex items-center gap-4">
      <Menu label="Account">
        <MenuButton
          data-demo="menu-button"
          placement="bottom-start"
          offset={8}
          className="text-text aria-expanded:bg-surface-2 hover:bg-surface-2 flex cursor-default items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium"
        >
          Ada Lovelace
          <ChevronDownIcon className="text-text-muted h-4 w-4" />
        </MenuButton>
        <MenuItems className="border-border bg-surface isolate z-30 m-0 w-max min-w-56 overflow-y-auto rounded-xl border p-1 shadow-lg">
          <MenuItem
            name="color-mode"
            className={ITEM}
            onSelect={() => {
              selected = 'color-mode';
              handle.update();
            }}
          >
            <MoonIcon className={ITEM_ICON} />
            Dark mode
          </MenuItem>
          <MenuSeparator />
          <MenuItem
            name="storefront"
            href="/dev/ui/menu?visited=storefront"
            className={ITEM}
          >
            <ComputerDesktopIcon className={ITEM_ICON} />
            View storefront
          </MenuItem>
          <MenuItem
            name="security"
            href="/dev/ui/menu?visited=security"
            className={ITEM}
          >
            <ShieldCheckIcon className={ITEM_ICON} />
            Security
          </MenuItem>
          <MenuSeparator />
          <MenuItem name="logout" disabled className={ITEM}>
            <ArrowRightStartOnRectangleIcon className={ITEM_ICON} />
            Log out
          </MenuItem>
        </MenuItems>
      </Menu>
      <output data-demo="menu-selected" className="text-text-muted text-sm">
        {selected}
      </output>
    </div>
  );
});

export const PopoverDemo = clientEntry(import.meta.url, function PopoverDemo() {
  return () => (
    <Popover>
      <PopoverButton
        data-demo="popover-button"
        placement="bottom-start"
        offset={4}
        className="border-border bg-surface text-text hover:bg-surface-2 aria-expanded:bg-surface-2 inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm font-medium shadow-xs"
      >
        Filters
        <ChevronDownIcon className="text-text-muted h-4 w-4" />
      </PopoverButton>
      <PopoverPanel className="border-border bg-surface z-30 m-0 w-64 rounded-xl border p-4 shadow-lg">
        <fieldset className="space-y-3">
          <legend className="text-text text-sm font-semibold">Status</legend>
          {['Active', 'Draft', 'Archived'].map((label) => (
            <label
              key={label}
              className="text-text flex items-center gap-2 text-sm"
            >
              <input type="checkbox" name="status" value={label} />
              {label}
            </label>
          ))}
        </fieldset>
      </PopoverPanel>
    </Popover>
  );
});

/**
 * @param {import('remix/component').Handle<{
 *   options: import('#/ui/public/combobox.jsx').ComboboxOption[],
 *   defaultValue?: string,
 * }>} handle
 */
export const ComboboxDemo = clientEntry(
  import.meta.url,
  function ComboboxDemo(handle) {
    let committed = handle.props.defaultValue ?? '';
    return () => (
      <div
        className="max-w-sm space-y-2"
        mix={onComboboxChange((event) => {
          committed = event.value ?? '';
          handle.update();
        })}
      >
        <label
          htmlFor="demo-category"
          className="text-text text-sm font-medium"
        >
          Category
        </label>
        <Combobox
          id="demo-category"
          name="category"
          options={handle.props.options}
          defaultValue={handle.props.defaultValue}
          placeholder="Search categories"
        />
        <output data-demo="combobox-value" className="text-text-muted text-sm">
          {committed}
        </output>
      </div>
    );
  }
);

/**
 * A form's combobox field: the kit's `Combobox` in an island of its own.
 *
 * @param {import('remix/component').Handle<
 *   import('#/ui/public/combobox.jsx').ComboboxProps
 * >} handle
 */
export const ComboboxField = clientEntry(
  import.meta.url,
  function ComboboxField(handle) {
    return () => <Combobox {...handle.props} />;
  }
);

const UNDERLINE_TAB =
  'text-text-muted hover:text-text aria-selected:border-accent aria-selected:text-accent rounded-t-md px-4 py-2 text-sm font-medium transition-colors aria-selected:border-b-2';
const PILL_TAB =
  'text-text-muted hover:text-text aria-selected:bg-surface aria-selected:text-text rounded-md px-3 py-1.5 text-sm font-medium transition-colors aria-selected:shadow-xs';

export const TabsDemo = clientEntry(import.meta.url, function TabsDemo() {
  return () => (
    <div className="space-y-8">
      <Tabs defaultTab="general">
        <TabList
          label="Settings"
          className="border-border flex flex-wrap gap-1 border-b"
        >
          <Tab name="general" className={UNDERLINE_TAB}>
            General
          </Tab>
          <Tab name="shipping" className={UNDERLINE_TAB}>
            Shipping
          </Tab>
          <Tab
            name="taxes"
            disabled
            className={cx(UNDERLINE_TAB, 'opacity-50')}
          >
            Taxes
          </Tab>
        </TabList>
        <TabPanel name="general" className="text-text pt-4 text-sm">
          General settings.
        </TabPanel>
        <TabPanel name="shipping" className="text-text pt-4 text-sm">
          Shipping settings.
        </TabPanel>
        <TabPanel name="taxes" className="text-text pt-4 text-sm">
          Tax settings.
        </TabPanel>
      </Tabs>
      <LocaleTabsDemo />
    </div>
  );
});

function LocaleTabsDemo() {
  return () => (
    <Tabs defaultTab="en">
      <TabList
        label="Language"
        className="bg-surface-2 inline-flex flex-wrap gap-1 rounded-lg p-1"
      >
        {['en', 'de', 'fr'].map((locale) => (
          <Tab key={locale} name={locale} className={PILL_TAB}>
            {locale.toUpperCase()}
          </Tab>
        ))}
      </TabList>
      {['en', 'de', 'fr'].map((locale) => (
        <TabPanel key={locale} name={locale} className="text-text pt-4 text-sm">
          Content in {locale.toUpperCase()}.
        </TabPanel>
      ))}
    </Tabs>
  );
}

/**
 * The locale tabs of the editor form: one panel of fields per locale.
 *
 * @param {import('remix/component').Handle<{
 *   locales: string[],
 *   panels: Record<string, import('remix/component').RemixNode>,
 *   defaultLocale?: string,
 * }>} handle `panels`: server-rendered fields by locale
 */
export const LocaleFields = clientEntry(
  import.meta.url,
  function LocaleFields(handle) {
    return () => {
      const { locales, panels, defaultLocale = locales[0] } = handle.props;
      return (
        <Tabs defaultTab={defaultLocale} className="flex flex-col gap-6">
          <TabList
            label="Language"
            className="bg-surface-2 inline-flex flex-wrap gap-1 self-start rounded-lg p-1"
          >
            {locales.map((locale) => (
              <Tab key={locale} name={locale} className={PILL_TAB}>
                {locale.toUpperCase()}
              </Tab>
            ))}
          </TabList>
          {locales.map((locale) => (
            <TabPanel
              key={locale}
              name={locale}
              className="flex flex-col gap-6"
            >
              {panels[locale]}
            </TabPanel>
          ))}
        </Tabs>
      );
    };
  }
);

export const ToastDemo = clientEntry(import.meta.url, function ToastDemo() {
  return () => (
    <div className="flex flex-wrap gap-3">
      <Button
        data-demo="toast-success"
        mix={on('click', () =>
          showToast({ type: 'success', title: 'Product saved' })
        )}
      >
        Success
      </Button>
      <Button
        data-demo="toast-error"
        mix={on('click', () =>
          showToast({
            type: 'error',
            title: 'Could not save',
            description: 'The slug is already taken.',
          })
        )}
      >
        Error
      </Button>
      <Button
        mix={on('click', () =>
          showToast({ title: 'Export started', timeout: 0 })
        )}
      >
        Sticky
      </Button>
    </div>
  );
});
