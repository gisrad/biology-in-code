/**
 * Lightweight Cloudflare D1-compatible shim backed by Node 24's built-in `node:sqlite`
 * opening `backend/data/bio_v2.sqlite` read-only for fast, zero-mock Worker tests.
 */

import { DatabaseSync } from "node:sqlite";

export function createSqliteD1Shim(sqlitePath) {
  const db = new DatabaseSync(sqlitePath, { readOnly: true });

  function makeStatement(sql, bound = []) {
    return {
      bind(...params) {
        return makeStatement(sql, params);
      },
      async first(colName) {
        const stmt = db.prepare(sql);
        const row = stmt.get(...bound);
        if (!row) return null;
        if (colName !== undefined) return row[colName] ?? null;
        return { ...row };
      },
      async all() {
        const stmt = db.prepare(sql);
        const rows = stmt.all(...bound).map((r) => ({ ...r }));
        return { results: rows, success: true, meta: {} };
      },
      async run() {
        const stmt = db.prepare(sql);
        stmt.run(...bound);
        return { success: true, meta: {} };
      },
    };
  }

  return {
    prepare(sql) {
      return makeStatement(sql, []);
    },
    close() {
      db.close();
    },
  };
}
