// Port of MobileSidebar. @remix-run/ui has no dialog primitive, so the drawer
// is a native <dialog> (focus trap + Escape for free). The data-closed
// transition classes are kept verbatim and toggled here.
import { clientEntry, on, ref } from 'remix/component';

import { Icon } from './icons';
import { SidebarContent } from './sidebar-content';

export const MobileSidebar = clientEntry(
  import.meta.url,
  function MobileSidebar(handle) {
    let dialog = null;
    let closed = true;

    function open() {
      dialog.showModal();
      requestAnimationFrame(() => {
        closed = false;
        handle.update();
      });
    }
    function close() {
      closed = true;
      handle.update();
      setTimeout(() => dialog.close(), 300);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('admin:sidebar-open', open, {
        signal: handle.signal,
      });
      window.addEventListener('admin:sidebar-close', close, {
        signal: handle.signal,
      });
    }

    return () => (
      <dialog
        mix={[
          ref((node) => (dialog = node)),
          on('cancel', (e) => (e.preventDefault(), close())),
        ]}
        className="m-0 h-full max-h-none w-full max-w-none bg-transparent p-0 backdrop:bg-transparent md:hidden"
      >
        <div
          className="fixed inset-0 z-10 bg-black/40 transition duration-300 data-closed:opacity-0"
          data-closed={closed ? '' : undefined}
          mix={on('click', close)}
        />
        <div
          className="fixed inset-y-0 left-0 z-20 w-72 p-2 transition duration-300 data-closed:-translate-x-full"
          data-closed={closed ? '' : undefined}
        >
          <div className="border-border bg-surface flex h-full flex-col overflow-hidden rounded-xl border shadow-lg">
            <SidebarContent {...handle.props} mobile />
          </div>
        </div>
      </dialog>
    );
  }
);

export const OpenSidebarButton = clientEntry(
  import.meta.url,
  function OpenSidebarButton(handle) {
    return () => (
      <button
        type="button"
        className="text-text-muted hover:bg-surface-2 hover:text-text relative z-10 -ml-1 rounded-md p-2"
        aria-label={handle.props.label}
        mix={on('click', () =>
          window.dispatchEvent(new Event('admin:sidebar-open'))
        )}
      >
        <Icon name="Bars3Icon" className="h-6 w-6" />
      </button>
    );
  }
);
