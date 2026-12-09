// app/test/helpers/db.js
// The test process's own database (`app/test/database.js`): the app's client,
// and `resetDatabase()` to empty it between tests.
//
//   import { db, resetDatabase } from '#/test/helpers/db.js';
//   import { Product } from '#/libs/db/schema/index.server.js';
//
//   beforeEach(resetDatabase);
//   const [product] = await db.insert(Product).values({}).returning();

import { getTableName, sql } from 'drizzle-orm';

import db from '#/libs/db/index.server.js';
import { isPostgres } from '#/libs/db/provider/index.server.js';
import { tables } from '#/libs/db/schema/index.server.js';

export { db };

/** Delete every row of every table. */
export async function resetDatabase() {
  const names = Object.values(tables).map((table) => getTableName(table));
  if (isPostgres()) {
    await db.execute(
      sql.raw(
        `TRUNCATE ${names.map((name) => `"${name}"`).join(', ')} RESTART IDENTITY CASCADE`
      )
    );
    return;
  }
  await db.transaction(async (tx) => {
    // Foreign keys are checked at commit, when every table is empty.
    await tx.run(sql`PRAGMA defer_foreign_keys = ON`);
    for (const name of names) {
      await tx.run(sql.raw(`DELETE FROM "${name}"`));
    }
  });
}
