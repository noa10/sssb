'use strict';
// Local display-name correction only. Never import/reset existing catalogue records.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createPool, databaseConfig } = require('../server/db');
const { buildCatalogue } = require('../server/catalogue');
const { indexChunks } = require('../server/knowledge');
const data = require('../public/assets/data/products.json');
const changes = [["future-1000","FUTURE 1000","Future BX1000"],["ghost-2000","GHOST 2000","Ghost BX2000"],["enc3","ENC3","ENC3 \u2013 Electronic Navigation Console"]];
const hash = rows => crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex');
const oldSeed = structuredClone(data);
for (const [id, old, name] of changes) {
  const p = oldSeed.companies.seacraft.find(x=>x.id===id);
  assert.equal(p.name,name); p.name=old;
}
const ghostOldRef = 'existing Ghost 2000 card';
const ghostNewRef = 'existing Ghost BX2000 card';
const ghostSeed = oldSeed.companies.seacraft.find(p=>p.id==='ghost-bx1500');
assert.ok(ghostSeed.summary.includes(ghostNewRef));
ghostSeed.summary=ghostSeed.summary.replace(ghostNewRef,ghostOldRef);
const seed = d => buildCatalogue({...d,companies:{seacraft:d.companies.seacraft},company_profiles:{seacraft:d.company_profiles.seacraft}}).filter(e=>e.key.startsWith('product:seacraft/')||e.key==='company:seacraft');
const oldEntries=seed(oldSeed),newEntries=seed(data);
const without=(row,fields)=>Object.fromEntries(Object.entries(row).filter(([key])=>!fields.includes(key)));
const profilePrefix='Products in the SSSB website catalogue: ';
function correctedProfile(content) {
  const lines=content.split('\n');
  const i=lines.findIndex(l=>l.startsWith(profilePrefix));
  assert.ok(i>=0,'Company catalogue reference missing');
  const list=lines[i].slice(profilePrefix.length);
  const suffix=list.endsWith('\r')?'\r':'';
  const raw=list.trimEnd();
  assert.ok(raw.endsWith('.'),'Unexpected company list format');
  const names=raw.slice(0,-1).split(', ');
  const map=new Map(changes.map(([,old,name])=>[old,name]));
  lines[i]=profilePrefix+names.map(n=>map.get(n)||n).join(', ')+'.'+suffix;
  return lines.join('\n');
}
async function main(){
 const args=process.argv.slice(2);
 if(args.length>1||args.some(a=>!['--check','--apply'].includes(a)))throw Error('Use --check or --apply');
 const apply=args[0]==='--apply',config=databaseConfig();
 if(config.host!=='127.0.0.1'||config.database!=='sssb')throw Error('Refusing non-local/non-SSSB database');
 const pool=createPool();let conn;
 try{
  conn=await pool.getConnection();await conn.beginTransaction();
  const [products]=await conn.execute('SELECT * FROM catalogue_products ORDER BY id FOR UPDATE');
  const [knowledge]=await conn.execute('SELECT * FROM knowledge_items ORDER BY id FOR UPDATE');
  const [mappings]=await conn.execute('SELECT * FROM knowledge_catalogue_imports ORDER BY source_key FOR UPDATE');
  const expectedProducts=new Map(),expectedKnowledge=new Map(),expectedMappings=new Map();
  let planned=0,actual=0,cleanHashes=0,preservedHashes=0,profileChanged=false;
  for(const [id,old,name] of changes){
    const ps=products.filter(p=>p.company_id==='seacraft'&&p.slug===id);
    assert.equal(ps.length,1,id);const p=ps[0];
    assert.ok(p.name===old||p.name===name,'Unexpected display name: '+id);
    const key='product:seacraft/'+id,entry=newEntries.find(e=>e.key===key),prior=oldEntries.find(e=>e.key===key);
    const m=mappings.find(x=>x.source_key===key);assert.ok(m&&String(m.knowledge_id)===String(p.knowledge_id),'Provenance mismatch: '+id);
    const k=knowledge.find(x=>String(x.id)===String(p.knowledge_id));assert.ok(k,'Knowledge missing: '+id);
    const oldTitle=prior.title,newTitle=entry.title;
    assert.ok(k.title===oldTitle||k.title===newTitle,'Unexpected linked title: '+id);
    const oldLine='Product: '+old,newLine='Product: '+name;
    const lines=k.content.split('\n');
    const ix=lines.findIndex(l=>l.trimEnd()===oldLine||l.trimEnd()===newLine);
    assert.ok(ix>=0,'Linked model label missing: '+id);
    lines[ix]=newLine+(lines[ix].endsWith('\r')?'\r':'');
    const content=lines.join('\n');
    const needs=p.name!==name||k.title!==newTitle||k.content!==content;
    // A hash mismatch is prior staff/source drift: preserve its provenance rather than pretending it matched the old seed.
    if(m.source_hash===prior.hash&&k.title===oldTitle&&k.content===prior.content){
      expectedMappings.set(m.source_key,{...m,source_hash:entry.hash});cleanHashes++;
    }else if(m.source_hash!==entry.hash){preservedHashes++;}
    expectedProducts.set(String(p.id),{...p,name});
    expectedKnowledge.set(String(k.id),{...k,title:newTitle,content});
    if(!needs)continue;
    planned++;
    if(!apply)continue;
    if(p.name!==name){const [r]=await conn.execute('UPDATE catalogue_products SET name=? WHERE id=? AND name=?',[name,p.id,p.name]);assert.equal(r.affectedRows,1);}
    if(k.title!==newTitle||k.content!==content){
      const [r]=await conn.execute('UPDATE knowledge_items SET title=?,content=? WHERE id=?',[newTitle,content,k.id]);assert.equal(r.affectedRows,1);
      await indexChunks(conn,k.id,newTitle+'\n'+content);
    }
    actual++;
  }
  // Correct the one historical cross-reference without changing the dated listing's scope.
  const ghostRows=products.filter(p=>p.company_id==='seacraft'&&p.slug==='ghost-bx1500');
  assert.equal(ghostRows.length,1);
  const gp=ghostRows[0],gkey='product:seacraft/ghost-bx1500';
  const gprior=oldEntries.find(e=>e.key===gkey),gentry=newEntries.find(e=>e.key===gkey);
  const gm=mappings.find(m=>m.source_key===gkey);
  assert.ok(gm&&String(gm.knowledge_id)===String(gp.knowledge_id),'Ghost listing provenance mismatch');
  const gk=knowledge.find(k=>String(k.id)===String(gp.knowledge_id));
  assert.ok(gk&&gk.title===gentry.title&&gp.name==='Ghost BX1500');
  function replaceReference(text){
    const oldCount=text.split(ghostOldRef).length-1,newCount=text.split(ghostNewRef).length-1;
    assert.equal(oldCount+newCount,1,'Unexpected Ghost family reference');
    return text.replace(ghostOldRef,ghostNewRef);
  }
  const summary=replaceReference(gp.summary),gcontent=replaceReference(gk.content);
  const gneeds=summary!==gp.summary||gcontent!==gk.content;
  expectedProducts.set(String(gp.id),{...gp,summary});
  expectedKnowledge.set(String(gk.id),{...gk,content:gcontent});
  if(gm.source_hash===gprior.hash&&gk.content===gprior.content){
    expectedMappings.set(gkey,{...gm,source_hash:gentry.hash});cleanHashes++;
  }else if(gm.source_hash!==gentry.hash){preservedHashes++;}
  if(gneeds){
    planned++;
    if(apply){
      if(summary!==gp.summary){const [r]=await conn.execute('UPDATE catalogue_products SET summary=? WHERE id=? AND summary=?',[summary,gp.id,gp.summary]);assert.equal(r.affectedRows,1);}
      if(gcontent!==gk.content){const [r]=await conn.execute('UPDATE knowledge_items SET content=? WHERE id=?',[gcontent,gk.id]);assert.equal(r.affectedRows,1);await indexChunks(conn,gk.id,gk.title+'\n'+gcontent);}
      actual++;
    }
  }
  const profileMapping=mappings.find(m=>m.source_key==='company:seacraft');assert.ok(profileMapping);
  const profile=knowledge.find(k=>String(k.id)===String(profileMapping.knowledge_id));assert.ok(profile);
  const profileContent=correctedProfile(profile.content);
  expectedKnowledge.set(String(profile.id),{...profile,content:profileContent});
  if(profileContent!==profile.content){
    profileChanged=true;
    if(apply){const [r]=await conn.execute('UPDATE knowledge_items SET content=? WHERE id=?',[profileContent,profile.id]);assert.equal(r.affectedRows,1);await indexChunks(conn,profile.id,profile.title+'\n'+profileContent);}
  }
  for(const [key,m] of expectedMappings){
    if(apply){const [r]=await conn.execute('UPDATE knowledge_catalogue_imports SET source_hash=? WHERE source_key=?',[m.source_hash,key]);assert.equal(r.affectedRows,1);}
  }
  const [after]=await conn.execute('SELECT * FROM catalogue_products ORDER BY id');
  const [ak]=await conn.execute('SELECT * FROM knowledge_items ORDER BY id');
  const [am]=await conn.execute('SELECT * FROM knowledge_catalogue_imports ORDER BY source_key');
  for(const [before,now,expected,key] of [[products,after,expectedProducts,'id'],[knowledge,ak,expectedKnowledge,'id'],[mappings,am,expectedMappings,'source_key']]){
    assert.equal(now.length,before.length);
    assert.deepEqual(now.map(x=>String(x[key])),before.map(x=>String(x[key])));
    const permitted=apply?expected:new Map();
    for(let i=0;i<before.length;i++){
      const e=permitted.get(String(before[i][key]));
      assert.deepEqual(e?without(now[i],['updated_at']):now[i],e?without(e,['updated_at']):before[i],String(before[i][key]));
    }
  }
  if(apply){
    assert.equal(after.filter(p=>p.status==='published').length,103);
    const models=after.filter(p=>p.status==='published'&&p.company_id==='seacraft');
    assert.equal(models.length,10);assert.deepEqual(Object.fromEntries(models.map(p=>[p.slug,p.name])),Object.fromEntries(data.companies.seacraft.map(p=>[p.id,p.name])));
    await conn.commit();
  }else await conn.rollback();
  console.log(JSON.stringify({mode:apply?'applied':'preview',planned,updated:actual,profileReferenceUpdate:profileChanged,cleanSourceHashes:cleanHashes,preservedDriftedSourceHashes:preservedHashes,total:after.length,seacraft:after.filter(p=>p.company_id==='seacraft').length,onlyNameAndNameReferenceFieldsChanged:true,unrelatedRecordsUnchanged:true}));
 }catch(e){if(conn)await conn.rollback();throw e}finally{if(conn)conn.release();await pool.end();}
}
main().catch(e=>{console.error(e.code||e.message);process.exitCode=1});
