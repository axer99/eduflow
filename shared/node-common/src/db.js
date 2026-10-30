const { Pool } = require('pg');
const fs = require('fs');
const { sleep } = require('./config');
function createDb(connectionString, log) {
  const pool = new Pool({ connectionString, max: 10 });
  pool.on('error', (e) => log.error({ err: e.message }, 'pg pool error'));
  return {
    pool,
    query: (...a) => pool.query(...a),
    async waitReady(retries = 40) {
      for (let i = 0; i < retries; i++) {
        try { await pool.query('SELECT 1'); return; }
        catch { log.warn(`database not ready (${i + 1}/${retries})`); await sleep(2000); }
      }
      throw new Error('database unavailable');
    },
    async migrate(file) { await pool.query(fs.readFileSync(file, 'utf8')); },
    async tx(fn) {
      const c = await pool.connect();
      try { await c.query('BEGIN'); const r = await fn(c); await c.query('COMMIT'); return r; }
      catch (e) { await c.query('ROLLBACK'); throw e; }
      finally { c.release(); }
    },
    async close() { await pool.end(); },
  };
}
module.exports = { createDb };
