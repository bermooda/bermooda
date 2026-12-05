// Inline CSS shared by the email templates. Each constant is what
// `@react-email/tailwind` computed for the Tailwind classes in its comment, in
// the same property order, so the port to remix/component sends the same
// HTML. Mail clients ignore most stylesheets, so styles must be inline.

/** `rounded-xl bg-indigo-50 px-6 py-4`: the tinted content card. */
export const CARD =
  'border-radius:0.75rem;background-color:rgb(238,242,255);padding-right:1.5rem;padding-left:1.5rem;padding-bottom:1rem;padding-top:1rem';
/** `rounded-xl bg-indigo-50 px-6 py-2`: the card of the auth emails. */
export const CARD_COMPACT =
  'border-radius:0.75rem;background-color:rgb(238,242,255);padding-right:1.5rem;padding-left:1.5rem;padding-bottom:0.5rem;padding-top:0.5rem';
/** `rounded-xl bg-green-50 px-6 py-4`: the success card. */
export const CARD_SUCCESS =
  'border-radius:0.75rem;background-color:rgb(240,253,244);padding-right:1.5rem;padding-left:1.5rem;padding-bottom:1rem;padding-top:1rem';

/** `my-4 text-center`: the section around a button. */
export const BUTTON_ROW =
  'margin-bottom:1rem;margin-top:1rem;text-align:center';
/** `mt-4 text-center` */
export const BUTTON_ROW_TOP = 'margin-top:1rem;text-align:center';

/** `text-base text-slate-700` on `Text` (with its 16px default margins). */
export const TEXT =
  'font-size:1rem;line-height:1.5;color:rgb(49,65,88);margin-top:16px;margin-bottom:16px';
/** `mb-2 text-base text-slate-700` */
export const TEXT_MB_2 =
  'font-size:1rem;line-height:1.5;margin-bottom:0.5rem;color:rgb(49,65,88);margin-top:16px';
/** `mb-4 pb-4 text-base text-slate-700` */
export const TEXT_LEAD =
  'font-size:1rem;line-height:1.5;margin-bottom:1rem;padding-bottom:1rem;color:rgb(49,65,88);margin-top:16px';
/** `mb-4 py-4 text-base text-slate-700` */
export const TEXT_SPACED =
  'font-size:1rem;line-height:1.5;margin-bottom:1rem;padding-bottom:1rem;padding-top:1rem;color:rgb(49,65,88);margin-top:16px';
/** `text-sm text-slate-700` on `Text` */
export const TEXT_SM =
  'font-size:0.875rem;line-height:1.4285714285714286;color:rgb(49,65,88);margin-top:16px;margin-bottom:16px';
/** `text-sm text-slate-500` on `Text` */
export const TEXT_SM_MUTED =
  'font-size:0.875rem;line-height:1.4285714285714286;color:rgb(98,116,142);margin-top:16px;margin-bottom:16px';
/** `mb-1 text-sm font-semibold text-slate-600` */
export const TEXT_SM_LABEL =
  'font-size:0.875rem;line-height:1.4285714285714286;margin-bottom:0.25rem;font-weight:600;color:rgb(69,85,108);margin-top:16px';

/** `list-disc pl-6 text-base text-slate-700` */
export const LIST =
  'list-style-type:disc;padding-left:1.5rem;font-size:1rem;line-height:1.5;color:rgb(49,65,88)';
/** `mb-2` on a list item */
export const LIST_ITEM = 'margin-bottom:0.5rem';

/** `text-slate-800` on `<strong>` */
export const STRONG = 'color:rgb(29,41,61)';

/** `border-b border-slate-200 py-2`: an order line. */
export const LINE_ROW =
  'border-bottom-style:solid;border-bottom-width:1px;border-color:rgb(226,232,240);padding-bottom:0.5rem;padding-top:0.5rem';
/** `border-b border-slate-200 py-1`: a cart line. */
export const LINE_ROW_TIGHT =
  'border-bottom-style:solid;border-bottom-width:1px;border-color:rgb(226,232,240);padding-bottom:0.25rem;padding-top:0.25rem';
/** `pt-2` */
export const SUBTOTAL_ROW = 'padding-top:0.5rem';
/** `border-t border-slate-200 pt-2` */
export const TOTAL_ROW =
  'border-top-style:solid;border-top-width:1px;border-color:rgb(226,232,240);padding-top:0.5rem';

/** `flex-1 text-sm text-slate-700`: line title cell. */
export const CELL_TITLE =
  'flex:1;font-size:0.875rem;line-height:1.4285714285714286;color:rgb(49,65,88)';
/** `text-sm text-slate-500`: label cell. */
export const CELL_LABEL =
  'font-size:0.875rem;line-height:1.4285714285714286;color:rgb(98,116,142)';
/** `text-right text-sm text-slate-700`: amount cell. */
export const CELL_AMOUNT =
  'text-align:right;font-size:0.875rem;line-height:1.4285714285714286;color:rgb(49,65,88)';
/** `text-right text-sm text-green-600`: discount cell. */
export const CELL_AMOUNT_DISCOUNT =
  'text-align:right;font-size:0.875rem;line-height:1.4285714285714286;color:rgb(0,166,62)';
/** `font-semibold text-slate-800`: total label cell. */
export const CELL_TOTAL_LABEL = 'font-weight:600;color:rgb(29,41,61)';
/** `text-right font-semibold text-slate-800`: total amount cell. */
export const CELL_TOTAL =
  'text-align:right;font-weight:600;color:rgb(29,41,61)';
