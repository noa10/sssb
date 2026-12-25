'use strict';

// Run before importing the renamed catalogue on existing installations.
const { createPool } = require('../server/db');
const { indexChunks } = require('../server/knowledge');
const { buildCatalogue } = require('../server/catalogue');
const catalogue = require('../public/assets/data/products.json');

function rename(text) {
  return text
    .replaceAll(' Ballenger supplies the system through its partnership with Parachute Laboratories.', '')
    .replaceAll("Supported by Ballenger's Parachute Labs partnership", 'Includes Parachute Labs equipment')
    .replaceAll('Ballenger International (Sports)', 'FXC (Sports)')
    .replaceAll('ballenger-international', 'fxc-sports')
    .replace(/(?:https:\/\/web\.archive\.org\/web\/\d+\/)?https?:\/\/www\.ballenger-intl\.com\/sport-parachute-systems\.html/g, 'https://www.fxcguardian.com/');
}

async function migrate(conn) {
  const entries = new Map(buildCatalogue(catalogue).map(entry => [entry.key, entry]));
  const [products] = await conn.query(
    "SELECT * FROM catalogue_products WHERE company_id='ballenger-international' FOR UPDATE"
  );
  for (const row of products) {
    const features = typeof row.features === 'string' ? row.features : JSON.stringify(row.features);
    await conn.execute(
      "UPDATE catalogue_products SET company_id='fxc-sports',summary=?,description_html=?,features=?,manufacturer_source=? WHERE id=?",
      [rename(row.summary), rename(row.description_html), rename(features), rename(row.manufacturer_source), row.id]
    );
  }

  const [items] = await conn.query(
    `SELECT k.id,k.title,k.content,k.source_name,i.source_key
     FROM knowledge_items k LEFT JOIN knowledge_catalogue_imports i ON i.knowledge_id=k.id
     WHERE i.source_key LIKE 'product:ballenger-international/%'
        OR i.source_key='company:ballenger-international'
        OR k.id IN (SELECT knowledge_id FROM catalogue_products WHERE company_id='fxc-sports')
        OR k.source_name='SSSB website catalogue: Ballenger International (Sports)'
        OR (k.source_name='SSSB website company pages' AND k.content LIKE '%Ballenger International (Sports)%')
     FOR UPDATE`
  );
  for (const row of items) {
    const title = rename(row.title);
    const content = rename(row.content);
    const source = rename(row.source_name || '');
    if (title !== row.title || content !== row.content || source !== (row.source_name || '')) {
      await conn.execute('UPDATE knowledge_items SET title=?,content=?,source_name=? WHERE id=?',
        [title, content, source || row.source_name, row.id]);
      await indexChunks(conn, row.id, title + '\n' + content);
    }
    if (row.source_key && row.source_key.includes('ballenger-international')) {
      const key = rename(row.source_key);
      await conn.execute('UPDATE knowledge_catalogue_imports SET source_key=?,source_hash=COALESCE(?,source_hash) WHERE knowledge_id=?',
        [key, entries.get(key)?.hash || null, row.id]);
    }
  }
  return products.length;
}

async function main() {
  const pool = createPool();
  try {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const count = await migrate(conn);
      await conn.commit();
      console.log('Products moved to FXC (Sports):', count);
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally { conn.release(); }
  } finally { await pool.end(); }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
