Continue bermooda's Remix v3 migration with Phase 7 (optional): move the tests to `remix/test`. Phase 6 is done (#270–#274, cli #32). There is no React, React Router or Vite left; only the test stack predates Remix.

Read first: CLAUDE.md, AGENTS.md, the plan (Phase 7 checklist, Phase 6 findings, §6), docs/testing.md, docs/upgrading/remix-v3.md. For Remix APIs use only node_modules/remix/INDEX.md and node_modules/remix/guides/ (13-testing.md).

Goal: the `server` Vitest project moves to `remix/test` + `node:test`, and the `unit` (happy-dom) project moves to `remix/component/test`. Then remove `vitest`, `@vitest/coverage-v8` and `happy-dom` (with them goes the transitive `vite`). Coverage uses `node --experimental-test-coverage` and keeps the 80 % threshold on `app/core`.

Start with a spike before converting anything: port one server test, one route test (`fetchApp`, `#/test/helpers/router.js`), one component test, and one test that uses `vi.mock`. Record in the plan how mocking, per-file setup (`app/test-setup.js`, the in-memory queue DB) and the Prisma test DBs (`getTestDatabaseUrl`) carry over. Then propose a PR split (about 300 test files).

Split into small PRs, one at a time. Per PR:
- Conventional Commits; never feat!/fix!/BREAKING CHANGE. Keep moves and behavior changes in separate commits.
- Record progress and findings in the plan; add upgrade notes when shops, themes or plugins are affected (e.g. plugin-resend's compat test).
- Gates: npm run lint (run npx oxfmt first), npm run test (report file/test counts against the current 177 files / 1952 tests: none may be lost), npm run build, and CI. Server gates (contract:verify, visual:admin, Playwright) only if non-test code changes.
- Push to the session branch, open the PR, subscribe to its activity, merge when CI is green, then restart the branch from origin/master.

Also check whether theme-default, plugin-resend or cli have Vitest tests that need the same move, and say which.

Known context:
- `scripts/node-loader/` stays: it resolves extension-only `#/…` and extensionless imports (6.3 finding).
- The installed theme-default requires engine >=0.14.0 while the platform is 0.13.0 until release PR #249 merges; patch the installed copy locally for server gates if needed.

Constraints: Don't merge release PRs (bermooda #249, theme-default #9, plugin-resend #6, the CLI's next release PR). Don't run npm run icons:generate. Node 24: export PATH=/opt/node24/bin:$PATH.

End with a report: PRs opened and merged, gate results with numbers, anything skipped and why.
