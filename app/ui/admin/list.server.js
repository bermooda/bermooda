// app/ui/admin/list.server.js
// Helpers of the admin list handlers.

import { redirect } from 'remix/response/redirect';

/**
 * After a row action (delete, moderate, …) succeeded: back to the list URL
 * the form posted to, with its filters and page (post/redirect/get; React
 * revalidated the same URL).
 *
 * @param {import('remix/router').RequestContext} context
 */
export function redirectToList(context) {
  return redirect(`${context.url.pathname}${context.url.search}`, 302);
}
