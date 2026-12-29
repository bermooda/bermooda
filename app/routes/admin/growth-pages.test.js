// The marketing, import and point-of-sale admin pages on Remix (Phase 5.6b).

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { expectCalledWith, match } from '#/test/helpers/expect.js';
import { fn, mockModule, resetAllMocks } from '#/test/helpers/mock.js';

const mocks = {
  getSession: fn(),
  listSegments: fn(),
  listCampaigns: fn(),
  listAbandonedCartSequences: fn(),
  sendCampaign: fn(),
  createSegment: fn(),
  createCampaign: fn(),
  createAbandonedCartSequence: fn(),
  queueAbandonedCartSequence: fn(),
  listCustomerGroups: fn(),
  runImport: fn(),
  loadPosAdminIndexData: fn(),
  openPosSession: fn(),
  closePosSession: fn(),
  createPosDraftOrder: fn(),
  loggerError: fn(),
};

await mockModule('#/utils/logger.server.js', {
  default: {
    error: mocks.loggerError,
    warn: fn(),
    info: fn(),
    debug: fn(),
  },
});
await mockModule(
  '#/core/pricing/index.server.js',
  {
    listCustomerGroups: mocks.listCustomerGroups,
  },
  { actual: true }
);
await mockModule(
  '#/libs/alerting/index.server.js',
  {
    sendErrorAlert: fn(),
  },
  { actual: true }
);
await mockModule(
  '#/libs/auth/admin/index.server.js',
  await (async (importOriginal) => {
    const original = await importOriginal();
    const { redirect } = await import('remix/response/redirect');
    return {
      ...original,
      adminAuthMiddleware: async (context, next) => {
        const session = await mocks.getSession();
        if (!session?.user) return redirect('/admin/login', 302);
        context.set(original.adminAuthContext, session.user);
        return next();
      },
    };
  })(() => import('#/libs/auth/admin/index.server.js'))
);
await mockModule(
  '#/core/i18n/index.server.js',
  {
    getAdminRequestLocale: fn(async () => 'en'),
    loadMessages: fn(async () => {
      const { readFile } = await import('node:fs/promises');
      const url = new URL('../../core/i18n/messages/en.json', import.meta.url);
      return JSON.parse(await readFile(url, 'utf8'));
    }),
  },
  { actual: true }
);
await mockModule(
  '#/core/marketing/index.server.js',
  {
    listSegments: mocks.listSegments,
    listCampaigns: mocks.listCampaigns,
    listAbandonedCartSequences: mocks.listAbandonedCartSequences,
    sendCampaign: mocks.sendCampaign,
    createSegment: mocks.createSegment,
    createCampaign: mocks.createCampaign,
    createAbandonedCartSequence: mocks.createAbandonedCartSequence,
  },
  { actual: true }
);
await mockModule(
  '#/core/marketing/job.server.js',
  {
    queueAbandonedCartSequence: mocks.queueAbandonedCartSequence,
  },
  { actual: true }
);
await mockModule(
  '#/core/imports/index.server.js',
  {
    runImport: mocks.runImport,
  },
  { actual: true }
);
await mockModule(
  '#/core/pos/index.server.js',
  {
    loadPosAdminIndexData: mocks.loadPosAdminIndexData,
    openPosSession: mocks.openPosSession,
    closePosSession: mocks.closePosSession,
    createPosDraftOrder: mocks.createPosDraftOrder,
  },
  { actual: true }
);

const { fetchApp } = await import('#/test/helpers/router.js');

const ADMIN = {
  id: 'u1',
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  role: 'admin',
};

/**
 * @param {string} path
 * @param {Record<string, string | Blob>} fields
 */
function post(path, fields) {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.set(name, value);
  return fetchApp(path, { method: 'POST', body });
}

/** @param {string} path */
async function html(path) {
  const response = await fetchApp(path);
  expect(response.status).toBe(200);
  return response.text();
}

/** @param {string} code */
function domainError(message, code) {
  return Object.assign(new Error(message), { code });
}

beforeEach(() => {
  resetAllMocks();
  mocks.getSession.mockResolvedValue({ user: ADMIN });
  mocks.listSegments.mockResolvedValue({
    segments: [{ id: 's1', name: 'VIPs', _count: { campaigns: 2 } }],
  });
  mocks.listCampaigns.mockResolvedValue({
    campaigns: [
      {
        id: 'c1',
        name: 'Spring',
        status: 'draft',
        _count: { deliveries: 0 },
      },
      {
        id: 'c2',
        name: 'Winter',
        status: 'sent',
        _count: { deliveries: 12 },
      },
    ],
  });
  mocks.listAbandonedCartSequences.mockResolvedValue({
    sequences: [
      {
        id: 'q1',
        name: 'Reminder',
        stepNumber: 1,
        delayMinutes: 60,
        active: true,
      },
    ],
  });
  mocks.listCustomerGroups.mockResolvedValue([{ id: 'g1', name: 'Wholesale' }]);
  mocks.loadPosAdminIndexData.mockResolvedValue({
    locations: [{ id: 'l1', name: 'Shop floor' }],
    sessions: [
      {
        id: 'ps1',
        status: 'closed',
        orderCount: 3,
        location: { name: 'Shop floor' },
        staff: { name: 'Ada Lovelace' },
      },
    ],
    openSession: null,
    staffId: 'u1',
  });
});

describe('the growth pages', () => {
  it('require an admin session', async () => {
    mocks.getSession.mockResolvedValue(null);
    for (const path of [
      '/admin/marketing',
      '/admin/marketing/segments/new',
      '/admin/marketing/campaigns/new',
      '/admin/marketing/sequences/new',
      '/admin/import',
      '/admin/pos',
    ]) {
      const response = await fetchApp(path);
      expect(response.status, path).toBe(302);
    }
  });

  it('leave unknown admin URLs to the 404 page', async () => {
    const response = await fetchApp('/admin/marketing/nope');
    expect(response.status).toBe(404);
  });
});

describe('the marketing pages', () => {
  it('list segments, campaigns with "Send" on unsent ones, and sequences', async () => {
    const page = await html('/admin/marketing');
    expect(page).toContain('<h1 class="text-text truncate');
    expect(page).toContain('VIPs');
    expect(page).toContain('Reminder');
    expect(page.match(/name="campaignId" value="c\d"/g)).toEqual([
      'name="campaignId" value="c1"',
    ]);
    expect(page).toContain('href="/admin/marketing/segments/new"');
    expect(page).not.toContain('data-rmx-document');
  });

  it('send a campaign and run the sequence', async () => {
    mocks.sendCampaign.mockResolvedValue({ sent: 4 });
    const sent = await post('/admin/marketing', {
      intent: 'send-campaign',
      campaignId: 'c1',
    });
    expect(sent.status).toBe(200);
    expect(mocks.sendCampaign).toHaveBeenCalledWith('c1');

    const run = await post('/admin/marketing', {
      intent: 'run-abandoned-cart-sequence',
    });
    expect(run.status).toBe(200);
    expect(mocks.queueAbandonedCartSequence).toHaveBeenCalledTimes(1);
  });

  it('answer 400 to a refused send or an unknown intent', async () => {
    mocks.sendCampaign.mockRejectedValue(
      domainError('Already sent', 'CAMPAIGN_ALREADY_SENT')
    );
    const refused = await post('/admin/marketing', {
      intent: 'send-campaign',
      campaignId: 'c2',
    });
    expect(refused.status).toBe(400);
    expect(await refused.text()).toContain('VIPs');

    expect((await post('/admin/marketing', { intent: 'nope' })).status).toBe(
      400
    );
    expect(
      (await post('/admin/marketing', { intent: 'send-campaign' })).status
    ).toBe(400);
  });

  it('create a segment with its rules', async () => {
    const page = await html('/admin/marketing/segments/new');
    expect(page).toContain('<option value="g1">Wholesale</option>');
    expect(page).toContain('form="marketing-segment-editor-form"');

    const response = await post('/admin/marketing/segments/new', {
      name: 'Big spenders',
      minOrders: '2',
      minSpentCents: '',
      customerGroupId: 'g1',
    });
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/admin/marketing');
    expectCalledWith(
      mocks.createSegment,
      match.objectContaining({ name: 'Big spenders' })
    );
  });

  it('show why a segment, campaign or step cannot be created', async () => {
    const segment = await post('/admin/marketing/segments/new', { name: '' });
    expect(segment.status).toBe(400);
    expect(await segment.text()).toContain('Segment name is required.');

    const campaign = await post('/admin/marketing/campaigns/new', {
      segmentId: 's1',
      name: '',
      subject: '',
      bodyHtml: '',
    });
    expect(campaign.status).toBe(400);
    expect(await campaign.text()).toContain(
      'All campaign fields are required.'
    );

    mocks.createCampaign.mockRejectedValue(domainError('nope', 'NOT_FOUND'));
    const missing = await post('/admin/marketing/campaigns/new', {
      segmentId: 'gone',
      name: 'Spring',
      subject: 'Hello',
      bodyHtml: '<p>Hi</p>',
    });
    expect(missing.status).toBe(400);
    expect(await missing.text()).toContain('Selected segment was not found.');

    const step = await post('/admin/marketing/sequences/new', {
      name: '',
      stepNumber: '1',
      delayMinutes: '60',
      subject: '',
    });
    expect(step.status).toBe(400);
    expect(await step.text()).toContain('required');
  });

  it('show the duplicate message for a taken step number', async () => {
    mocks.createAbandonedCartSequence.mockRejectedValue(
      domainError('Unique constraint failed', '23505')
    );
    const step = await post('/admin/marketing/sequences/new', {
      name: 'Reminder',
      stepNumber: '1',
      delayMinutes: '60',
      subject: 'Still there?',
    });
    expect(step.status).toBe(400);
    const page = await step.text();
    expect(page).toContain('A record with that value already exists.');
    expect(page).not.toContain('Unique constraint');
  });

  it('keep internal errors off the create forms and log them', async () => {
    mocks.createSegment.mockRejectedValue(new Error('database is down'));
    const segment = await post('/admin/marketing/segments/new', {
      name: 'VIPs',
    });
    expect(segment.status).toBe(400);
    const page = await segment.text();
    expect(page).toContain('Could not create segment.');
    expect(page).not.toContain('database is down');
    expect(mocks.loggerError).toHaveBeenCalledTimes(1);
  });

  it('create a campaign and a sequence step', async () => {
    const campaign = await post('/admin/marketing/campaigns/new', {
      segmentId: 's1',
      name: 'Spring',
      subject: 'Hello',
      bodyHtml: '<p>Hi</p>',
    });
    expect(campaign.status).toBe(302);
    expect(mocks.createCampaign).toHaveBeenCalledTimes(1);

    const step = await post('/admin/marketing/sequences/new', {
      name: 'Reminder',
      stepNumber: '2',
      delayMinutes: '120',
      subject: 'Still there?',
    });
    expect(step.status).toBe(302);
    expect(step.headers.get('location')).toBe('/admin/marketing');
    expect(mocks.createAbandonedCartSequence).toHaveBeenCalledTimes(1);
  });
});

describe('the import page', () => {
  it('offers the templates as downloads', async () => {
    const page = await html('/admin/import');
    expect(page).toMatch(
      /<a href="\/admin\/import\?template=products"[^>]*data-rmx-document=""/
    );
    const template = await fetchApp('/admin/import?template=products');
    expect(template.headers.get('content-type')).toBe(
      'text/csv; charset=utf-8'
    );
    expect(template.headers.get('content-disposition')).toMatch(
      /^attachment; filename=".+\.csv"$/
    );
    expect((await fetchApp('/admin/import?template=nope')).status).toBe(400);
  });

  it('imports a CSV file and shows the result', async () => {
    mocks.runImport.mockResolvedValue({
      created: 2,
      updated: 1,
      errors: [{ row: 4, error: 'Missing title' }],
    });
    const response = await post('/admin/import', {
      type: 'products',
      file: new File(['title\nLamp'], 'p.csv', { type: 'text/csv' }),
    });
    expect(response.status).toBe(200);
    expect(mocks.runImport).toHaveBeenCalledWith('products', 'title\nLamp');
    const page = await response.text();
    expect(page).toContain('"created": 2');
    expect(page).toContain('Missing title');
  });

  it('asks for a file', async () => {
    const response = await post('/admin/import', { type: 'products' });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('CSV file is required');
    expect(mocks.runImport).not.toHaveBeenCalled();
  });
});

describe('a failed import', () => {
  it('shows a domain error', async () => {
    mocks.runImport.mockRejectedValue(
      domainError('Missing required columns: title', 'FIELDS_REQUIRED')
    );
    const response = await post('/admin/import', {
      type: 'products',
      file: new File(['x'], 'p.csv', { type: 'text/csv' }),
    });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('Missing required columns: title');
    expect(mocks.loggerError).not.toHaveBeenCalled();
  });

  it('keeps an internal error off the page and logs it', async () => {
    mocks.runImport.mockRejectedValue(
      domainError('SQLITE_IOERR: disk I/O error', 'SQLITE_IOERR')
    );
    const response = await post('/admin/import', {
      type: 'products',
      file: new File(['x'], 'p.csv', { type: 'text/csv' }),
    });
    expect(response.status).toBe(400);
    const page = await response.text();
    expect(page).toContain('Import failed.');
    expect(page).not.toContain('disk I/O');
    expect(mocks.loggerError).toHaveBeenCalledTimes(1);
  });
});

describe('the point-of-sale page', () => {
  it('opens a session for the signed-in staff member', async () => {
    const page = await html('/admin/pos');
    expect(page).toContain('<option value="l1">Shop floor</option>');
    expect(page).toContain('name="staffId" value="u1"');

    const response = await post('/admin/pos', {
      intent: 'open-session',
      locationId: 'l1',
    });
    expect(response.status).toBe(200);
    expectCalledWith(
      mocks.openPosSession,
      match.objectContaining({ staffId: 'u1', locationId: 'l1' })
    );
  });

  it('creates drafts and closes the open session', async () => {
    mocks.loadPosAdminIndexData.mockResolvedValue({
      locations: [],
      sessions: [],
      openSession: { id: 'ps2', location: { name: 'Shop floor' } },
      staffId: 'u1',
    });
    const page = await html('/admin/pos');
    expect(page).toContain('name="sessionId" value="ps2"');

    expect(
      (
        await post('/admin/pos', {
          intent: 'create-draft',
          sessionId: 'ps2',
          currency: 'USD',
        })
      ).status
    ).toBe(200);
    expect(mocks.createPosDraftOrder).toHaveBeenCalledTimes(1);
    expect(
      (await post('/admin/pos', { intent: 'close-session', sessionId: 'ps2' }))
        .status
    ).toBe(200);
    expect(mocks.closePosSession).toHaveBeenCalledTimes(1);
  });

  it('answers 400 to a refused action', async () => {
    mocks.openPosSession.mockRejectedValue(
      domainError('Already open', 'SESSION_ALREADY_OPEN')
    );
    const refused = await post('/admin/pos', { intent: 'open-session' });
    expect(refused.status).toBe(400);
    expect(mocks.loggerError).not.toHaveBeenCalled();
    expect((await post('/admin/pos', { intent: 'nope' })).status).toBe(400);
  });

  it('logs an internal failure', async () => {
    mocks.closePosSession.mockRejectedValue(new Error('database is down'));
    const response = await post('/admin/pos', {
      intent: 'close-session',
      sessionId: 'ps2',
    });
    expect(response.status).toBe(400);
    expect(await response.text()).not.toContain('database is down');
    expect(mocks.loggerError).toHaveBeenCalledTimes(1);
  });
});
