// app/libs/db/schema/postgres.server.js
// The Postgres column types for `defineTables` (`./tables.server.js`): the
// types Prisma declared (`TIMESTAMP(3)`, `DOUBLE PRECISION`, the `Role` enum).

import {
  boolean,
  doublePrecision,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

import { newId, ROLES } from '#/libs/db/schema/kit.server.js';

export const Role = pgEnum('Role', ROLES);

/** @type {import('#/libs/db/schema/kit.server.js').DialectKit} */
export const postgresKit = {
  table: pgTable,
  index,
  uniqueIndex,
  foreignKey,
  id: () => text().primaryKey().$defaultFn(newId),
  text: () => text(),
  integer: () => integer(),
  float: () => doublePrecision(),
  boolean: () => boolean(),
  datetime: () => timestamp({ precision: 3, mode: 'date' }),
  role: () => Role(),
};
