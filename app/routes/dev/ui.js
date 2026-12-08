// GET /dev/ui, GET and POST /dev/ui/:fixture
// The UI kit's fixture pages (app/ui/fixtures). Development and tests only:
// app/router.js does not map this controller in production.

import { createController } from 'remix/router';

import { routes } from '#/routes.js';
import {
  renderFixture,
  renderFixtureIndex,
  runFixtureAction,
} from '#/ui/fixtures/pages.server.jsx';
import { renderNotFoundPage } from '#/ui/page.server.jsx';

export default createController(routes.dev.ui, {
  actions: {
    index: (context) => renderFixtureIndex(context),
    async show(context) {
      const response = await renderFixture(context, context.params.fixture);
      return response ?? renderNotFoundPage(context);
    },
    async action(context) {
      const response = await runFixtureAction(context, context.params.fixture);
      return response ?? renderNotFoundPage(context);
    },
  },
});
