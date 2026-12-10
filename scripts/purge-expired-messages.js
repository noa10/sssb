'use strict';

const { createPool } = require('../server/db');
const { purgeExpiredMessages, purgeExpiredPasswordResets } = require('../server/retention');

async function main() {
  const pool = createPool();
  try {
    const messages = await purgeExpiredMessages(pool);
    const resets = await purgeExpiredPasswordResets(pool);
    console.log(`Deleted ${messages} expired chat messages and ${resets} expired password reset tokens.`);
  } finally { await pool.end(); }
}

main().catch((error) => { console.error('Retention cleanup failed:', error.code || error.message); process.exitCode = 1; });
