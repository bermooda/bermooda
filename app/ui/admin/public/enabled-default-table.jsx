// app/ui/admin/public/enabled-default-table.jsx
// The currencies and locales tables of the settings (React: `CurrenciesTab`
// and `LocalesTab`, same markup and classes): a checkbox enables an option,
// a radio picks the default among the enabled ones. Posts the enabled
// options as `<name>` fields and the default as `<defaultName>`.

import { clientEntry, on } from 'remix/component';

import { Table, TBody, Td, Th, THead, Tr } from '#/ui/admin/public/table.jsx';
import { cx } from '#/ui/public/cx.js';

const CHECKBOX_CLASS =
  'border-border text-accent focus:ring-accent bg-surface h-4 w-4 rounded';
const RADIO_CLASS = 'border-border text-accent focus:ring-accent h-4 w-4';

/**
 * @param {import('remix/component').Handle<{
 *   name: string,
 *   defaultName: string,
 *   options: string[],
 *   enabled: string[],
 *   defaultValue: string,
 *   labels: { option: string, enabled: string, default: string },
 * }>} handle
 */
export const EnabledDefaultTable = clientEntry(
  import.meta.url,
  function EnabledDefaultTable(handle) {
    let enabled = handle.props.enabled;
    let defaultValue = handle.props.defaultValue;

    return () => {
      const { name, defaultName, options, labels } = handle.props;
      return (
        <>
          {enabled.map((option) => (
            <input key={option} type="hidden" name={name} value={option} />
          ))}
          <input type="hidden" name={defaultName} value={defaultValue} />

          <Table variant="sticky" className="mt-2">
            <THead sticky>
              <tr>
                <Th sticky className="py-3.5 pr-3 pl-1 sm:pl-0">
                  {labels.option}
                </Th>
                <Th sticky className="px-3 py-3.5 text-center">
                  {labels.enabled}
                </Th>
                <Th sticky className="px-3 py-3.5 text-center">
                  {labels.default}
                </Th>
              </tr>
            </THead>
            <TBody sticky>
              {options.map((option) => {
                const isEnabled = enabled.includes(option);
                return (
                  <Tr key={option}>
                    <Td
                      sticky
                      className="text-text py-4 pr-3 pl-1 font-medium whitespace-normal sm:pl-0"
                    >
                      <span className="block truncate font-mono font-medium">
                        {option}
                      </span>
                    </Td>
                    <Td sticky className="px-3 py-4 text-center">
                      <input
                        type="checkbox"
                        checked={isEnabled}
                        className={CHECKBOX_CLASS}
                        aria-label={`${labels.enabled}: ${option}`}
                        mix={on('change', () => {
                          enabled = isEnabled
                            ? enabled.filter((value) => value !== option)
                            : [...enabled, option];
                          handle.update();
                        })}
                      />
                    </Td>
                    <Td sticky className="px-3 py-4 text-center">
                      <input
                        type="radio"
                        checked={defaultValue === option}
                        disabled={!isEnabled}
                        className={cx(RADIO_CLASS, 'disabled:opacity-40')}
                        aria-label={`${labels.default}: ${option}`}
                        mix={on('change', () => {
                          defaultValue = option;
                          handle.update();
                        })}
                      />
                    </Td>
                  </Tr>
                );
              })}
            </TBody>
          </Table>
        </>
      );
    };
  }
);
