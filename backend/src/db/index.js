const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const { PGlite } = require('@electric-sql/pglite');
const config = require('../config/env');

let pgPool = null;
let pgliteInstance = null;
let initialized = false;

function normalizeResult(res) {
  return {
    rows: res.rows || [],
    rowCount:
      typeof res.rowCount === 'number'
        ? res.rowCount
        : typeof res.affectedRows === 'number'
        ? res.affectedRows
        : (res.rows || []).length,
  };
}

async function ensureConnection() {
  if (pgPool || pgliteInstance) return;

  if (config.databaseUrl) {
    pgPool = new Pool({
      connectionString: config.databaseUrl,
    });
    await pgPool.query('SELECT 1');
    console.log('[DB] Harici PostgreSQL sunucusuna bağlanıldı.');
  } else {
    const isTest = config.nodeEnv === 'test';
    if (isTest) {
      pgliteInstance = new PGlite();
      console.log('[DB] Test modu için bellek-içi PostgreSQL (PGlite) başlatıldı.');
    } else {
      const dataDir = path.resolve(__dirname, '../../data/pgdata');
      fs.mkdirSync(dataDir, { recursive: true });
      pgliteInstance = new PGlite(dataDir);
      console.log(`[DB] Yerel kalıcı PostgreSQL (PGlite) başlatıldı: ${dataDir}`);
    }
    await pgliteInstance.waitReady;
  }
}

async function query(text, params = []) {
  await ensureConnection();
  if (pgPool) {
    const res = await pgPool.query(text, params);
    return normalizeResult(res);
  }
  const res = await pgliteInstance.query(text, params);
  return normalizeResult(res);
}

async function execSqlScript(sqlText) {
  await ensureConnection();
  if (pgPool) {
    await pgPool.query(sqlText);
  } else {
    await pgliteInstance.exec(sqlText);
  }
}

async function withTransaction(callback) {
  await ensureConnection();
  if (pgPool) {
    const client = await pgPool.connect();
    try {
      await client.query('BEGIN');
      const wrappedClient = {
        query: async (sql, params = []) => normalizeResult(await client.query(sql, params)),
      };
      const result = await callback(wrappedClient);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  return pgliteInstance.transaction(async (tx) => {
    const wrappedTx = {
      query: async (sql, params = []) => normalizeResult(await tx.query(sql, params)),
    };
    return callback(wrappedTx);
  });
}

async function initDb() {
  if (initialized) return;
  await ensureConnection();

  const schemaPath = path.resolve(__dirname, '../../../database/schema.postgresql.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');
  await execSqlScript(schemaSql);

  const seedDatabase = require('./seed');
  await seedDatabase({ query, withTransaction });

  initialized = true;
}

async function closeDb() {
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
  }
  if (pgliteInstance) {
    await pgliteInstance.close();
    pgliteInstance = null;
  }
  initialized = false;
}

module.exports = {
  query,
  execSqlScript,
  withTransaction,
  initDb,
  closeDb,
};
