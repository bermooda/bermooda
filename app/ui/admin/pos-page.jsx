// app/ui/admin/pos-page.jsx
// /admin/pos (port of app/routes/admin/pos/index.jsx, same markup and
// classes): the staff member's point-of-sale session and recent sessions.

import { Card } from '#/ui/admin/card.jsx';
import { PageHeader } from '#/ui/admin/page-header.jsx';
import { getT } from '#/ui/app-context.jsx';
import { Button } from '#/ui/public/button.jsx';
import { Select } from '#/ui/public/form.jsx';

/**
 * @param {string} status
 * @param {(key: string) => string} t
 */
function posSessionStatusLabel(status, t) {
  const key = `admin.pos.status.${status}`;
  const label = t(key);
  return label === key ? status : label;
}

/**
 * @typedef {{
 *   id: string,
 *   status: string,
 *   orderCount: number,
 *   location?: { name: string } | null,
 *   staff?: { name?: string | null, email?: string | null } | null,
 * }} PosSession
 */

/**
 * @param {import('remix/component').Handle<{
 *   locations: Array<{ id: string, name: string }>,
 *   sessions: PosSession[],
 *   openSession: PosSession | null,
 *   staffId: string,
 * }>} handle
 */
export function AdminPosPage(handle) {
  return () => {
    const t = getT(handle);
    const { locations, sessions, openSession, staffId } = handle.props;

    return (
      <div>
        <PageHeader
          title={t('admin.pos.index.title')}
          subtitle={t('admin.pos.index.subtitle')}
        />

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <h2 className="text-text mb-4 text-sm font-semibold">
              {t('admin.pos.index.sessionHeading')}
            </h2>
            {openSession ? (
              <div className="space-y-4">
                <p className="text-text text-sm">
                  {t('admin.pos.index.openSessionAt')}{' '}
                  <span className="font-medium">
                    {openSession.location?.name ??
                      t('admin.pos.index.noLocation')}
                  </span>
                </p>
                <form method="post" className="space-y-3">
                  <input type="hidden" name="intent" value="create-draft" />
                  <input
                    type="hidden"
                    name="sessionId"
                    value={openSession.id}
                  />
                  <input type="hidden" name="currency" value="USD" />
                  <Button type="submit" variant="secondary">
                    {t('admin.pos.index.createDraft')}
                  </Button>
                </form>
                <form method="post">
                  <input type="hidden" name="intent" value="close-session" />
                  <input
                    type="hidden"
                    name="sessionId"
                    value={openSession.id}
                  />
                  <Button type="submit">
                    {t('admin.pos.index.closeSession')}
                  </Button>
                </form>
              </div>
            ) : (
              <form method="post" className="space-y-4">
                <input type="hidden" name="intent" value="open-session" />
                <input type="hidden" name="staffId" value={staffId} />
                <div>
                  <label className="text-text-muted mb-1 block text-xs font-medium">
                    {t('admin.pos.index.location')}
                  </label>
                  <Select name="locationId">
                    <option value="">
                      {t('admin.pos.index.locationDefault')}
                    </option>
                    {locations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <Button type="submit">
                  {t('admin.pos.index.openSession')}
                </Button>
              </form>
            )}
          </Card>

          <Card>
            <h2 className="text-text mb-4 text-sm font-semibold">
              {t('admin.pos.index.recentHeading')}
            </h2>
            {sessions.length === 0 ? (
              <p className="text-text-muted text-sm">
                {t('admin.pos.index.empty')}
              </p>
            ) : (
              <ul className="divide-border divide-y text-sm">
                {sessions.map((session) => (
                  <li key={session.id} className="py-3">
                    <div className="flex items-center justify-between">
                      <span className="text-text font-medium">
                        {session.location?.name ??
                          t('admin.pos.index.noLocation')}
                      </span>
                      <span
                        className={
                          session.status === 'open'
                            ? 'text-success text-xs font-medium'
                            : 'text-text-muted text-xs'
                        }
                      >
                        {posSessionStatusLabel(session.status, t)}
                      </span>
                    </div>
                    <p className="text-text-muted text-xs">
                      {t('admin.pos.index.draftsMeta', {
                        count: session.orderCount,
                      })}{' '}
                      · {session.staff?.name ?? session.staff?.email}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    );
  };
}
