// app/ui/admin/public/copy-button.jsx
// Copies a value to the clipboard and shows a check mark for two seconds
// (React: `CopyButton` of app/components/admin/api-key-editor.jsx, same
// markup and classes).

import { clientEntry, on } from 'remix/component';

import {
  CheckIcon,
  ClipboardDocumentIcon,
} from '#/ui/public/icons/outline-24.js';

/**
 * @param {import('remix/component').Handle<{ value: string, title: string }>} handle
 */
export const CopyButton = clientEntry(
  import.meta.url,
  function CopyButton(handle) {
    let copied = false;

    return () => (
      <button
        type="button"
        className="text-success hover:text-success/80 ml-2 shrink-0 rounded p-1"
        title={handle.props.title}
        mix={on('click', async () => {
          await navigator.clipboard.writeText(handle.props.value);
          copied = true;
          handle.update();
          setTimeout(() => {
            copied = false;
            handle.update();
          }, 2000);
        })}
      >
        {copied ? (
          <CheckIcon className="h-4 w-4" />
        ) : (
          <ClipboardDocumentIcon className="h-4 w-4" />
        )}
      </button>
    );
  }
);
