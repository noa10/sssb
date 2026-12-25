'use strict';
// Local-only, additive import of four model listings from the supplied 2023 catalogue.
// Never invoke the full catalogue backfill, because that can rewrite existing staff ordering.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createPool, databaseConfig } = require('../server/db');
const { buildCatalogue } = require('../server/catalogue');
const { indexChunks } = require('../server/knowledge');
const data = require('../public/assets/data/products.json');
const ids = ['future-bx750','air-travel-600','air-travel-800','ghost-bx1500'];
function hash(rows) {
  return crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex');
}
async function main() {
  const args = process.argv.slice(2);
  if (args.length > 1 || args.some(a => !['--check','--apply'].includes(a))) throw new Error('Use --check or --apply');
  const apply = args[0] === '--apply';
  const config = databaseConfig();
  if (config.host !== '127.0.0.1' || config.database !== 'sssb') throw new Error('Refusing non-local/non-SSSB database');
  const modelRows = ids.map(id => {
    const row = data.companies.seacraft.find(p => p.id === id);
    assert.ok(row, id);
    return row;
  });
  const entries = buildCatalogue({
    verified_on: data.verified_on,
    categories: data.categories.filter(c => c.id === 'diving'),
    company_profiles: { seacraft: data.company_profiles.seacraft },
    companies: { seacraft: modelRows }
  }).filter(e => e.kind === 'product');
  assert.equal(entries.length, ids.length);
  const pool = createPool();
  let conn;
  try {
    conn = await pool.getConnection();
    await conn.beginTransaction();
    const [rows] = await conn.execute('SELECT * FROM catalogue_products ORDER BY id FOR UPDATE');
    const [known] = await conn.execute('SELECT * FROM knowledge_catalogue_imports ORDER BY source_key FOR UPDATE');
    const [knowledge] = await conn.execute("SELECT id,title,kind,status FROM knowledge_items ORDER BY id FOR UPDATE");
    let inserted = 0, existing = 0, nextOrder = Math.max(0,...rows.filter(r=>r.company_id==='seacraft').map(r=>Number(r.sort_order)||0));
    for (const p of modelRows) {
      const entry = entries.find(e=>e.key==='product:seacraft/'+p.id);
      const current = rows.find(r=>r.company_id==='seacraft'&&r.slug===p.id);
      const mapped = known.find(r=>r.source_key===entry.key);
      if (current || mapped) {
        if (!current || !mapped || String(current.knowledge_id)!==String(mapped.knowledge_id) || mapped.source_hash!==entry.hash || current.name!==p.name || current.status!=='published') throw new Error('Existing model or provenance conflict: '+p.id);
        existing++;
        continue;
      }
      if (knowledge.some(k=>k.kind==='product' && k.title.trim().toLowerCase()===entry.title.trim().toLowerCase())) throw new Error('Existing knowledge title conflict: '+p.id);
      if (!apply) { inserted++; continue; }
      const [saved] = await conn.execute("INSERT INTO knowledge_items (title,kind,content,source_name,status) VALUES (?,?,?,?,'published')",
        [entry.title,entry.kind,entry.content,entry.sourceName]);
      await indexChunks(conn,saved.insertId,entry.title+'\n'+entry.content);
      await conn.execute('INSERT INTO knowledge_catalogue_imports (source_key,knowledge_id,source_hash) VALUES (?,?,?)',[entry.key,saved.insertId,entry.hash]);
      await conn.execute(`INSERT INTO catalogue_products
        (knowledge_id,company_id,slug,name,product_type,summary,description_html,specs,spec_note,features,image_name,image_source,photo,manufacturer_source,status,sort_order,product_category)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'published',?,?)`,
        [saved.insertId,'seacraft',p.id,p.name,p.type,p.summary,'',JSON.stringify(p.specs.map(([label,value])=>({label,value}))),p.spec_note,JSON.stringify(p.features),p.image,'asset',0,p.source,++nextOrder,p.category]);
      inserted++;
    }
    const [after] = await conn.execute('SELECT * FROM catalogue_products ORDER BY id');
    const originals = new Set(rows.map(r=>String(r.id)));
    assert.equal(hash(after.filter(r=>originals.has(String(r.id)))),hash(rows),'Existing catalogue rows changed');
    assert.equal(after.length,rows.length+(apply?inserted:0));
    const [afterMappings] = await conn.execute('SELECT * FROM knowledge_catalogue_imports ORDER BY source_key');
    const originalKeys=new Set(known.map(r=>r.source_key));
    assert.equal(hash(afterMappings.filter(r=>originalKeys.has(r.source_key))),hash(known),'Existing provenance changed');
    const [afterKnowledge] = await conn.execute("SELECT id,title,kind,status FROM knowledge_items ORDER BY id");
    const originalKnowledge=new Set(knowledge.map(r=>String(r.id)));
    assert.equal(hash(afterKnowledge.filter(r=>originalKnowledge.has(String(r.id)))),hash(knowledge),'Existing knowledge headers changed');
    if (apply) await conn.commit();
    else await conn.rollback();
    console.log(JSON.stringify({mode:apply?'applied':'preview',before:rows.length,after:after.length,inserted:apply?inserted:0,wouldInsert:apply?0:inserted,existing,existingRowsUnchanged:true,existingProvenanceUnchanged:true,existingKnowledgeHeadersUnchanged:true,published:after.filter(r=>r.status==='published').length,seacraftPublished:after.filter(r=>r.status==='published'&&r.company_id==='seacraft').length}));
  } catch (e) {
    if (conn) await conn.rollback();
    throw e;
  } finally { if(conn) conn.release(); await pool.end(); }
}
main().catch(e=>{console.error(e.code||e.message);process.exitCode=1;});
