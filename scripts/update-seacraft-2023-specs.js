'use strict';
// Seacraft 2023 recreational cards. Accept the intermediate accessory listings as well as the original records.
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const {createPool,databaseConfig}=require('../server/db');
const {buildCatalogue}=require('../server/catalogue');
const {indexChunks}=require('../server/knowledge');
const data=require('../public/assets/data/products.json');
const manifest={
  "go": {
    "oldFieldsHash": "4131b8eb306cfb7c66d24dd617498a4f6800ca9d9b5a2bbcdc5e5cc377536efa",
    "oldBlockHash": "8163ce2c1b9df029e01f0f7e36d2e2b6e4660df5eb13df2220f7c87de271d51e",
    "oldSeedHash": "0783acb6d0912903d77461cb57e8d4375d0dc78f55b2c873576493ba051cf145",
    "oldContentMatches": false,
    "oldMappingMatches": false,
    "oldHashExpected": "2dcac9ce484b049f51d8358be7495ba5a4a51c2b648ac2b0f38c3b4698825ccd",
    "newFieldsHash": "65aba3d4f8fb00fa666c44fef9b862a7613d1832ea7c54392524bd799dfd31e2"
  },
  "future-1000": {
    "oldFieldsHash": "5e6354695916416d30eaf4ab7a3efd010798b83c980807f5881cfeb157563b3f",
    "oldBlockHash": "c895cd1f80963c0053bf47032383f8b1369c6dd4227b87e4717b271d3858c890",
    "oldSeedHash": "6817fd731b5e9913945a9216bb00fd05e035072dcb1051853c9e4de635e09719",
    "oldContentMatches": false,
    "oldMappingMatches": false,
    "oldHashExpected": "dc216f845595f5ed420cb470903e5ed8f516645102c7fa61698a1d00063a4ca1",
    "newFieldsHash": "eb46e5fc86866fd03b3460c9abb6a8ad9a30d8afa55566ebbb1ea00113982687"
  },
  "future-bx750": {
    "oldFieldsHash": "967f15d294b243d09cf8975e399780587af88204b017dd62cfae9045abf11290",
    "oldBlockHash": "c3a0e0b38fd24427696724436c57e0c12af93234d13da33091e73e48ebe9fb91",
    "oldSeedHash": "bd4d8a9003b0d8df102b28e4556e875c68ab5ace90c99878fe3f9dbda43f0265",
    "oldContentMatches": true,
    "oldMappingMatches": true,
    "oldHashExpected": "bd4d8a9003b0d8df102b28e4556e875c68ab5ace90c99878fe3f9dbda43f0265",
    "newFieldsHash": "3dbafe4b0881c4d703fc4695b8fbb957c9eeead6962c3435d4f4275b618259c4"
  },
  "air-travel-600": {
    "oldFieldsHash": "35e29c38888482e746f7e3983a889528d32da95faca6af707e6b92fde7a34418",
    "oldBlockHash": "a75fcd2f86852f24515ca9432dee7af8c7d4ddae275350599aa83f67fcd7503d",
    "oldSeedHash": "8127ad2e623219d8d0cb5e56ddb03f98cfa7d57d474cff2d2504afe8fd167e43",
    "oldContentMatches": true,
    "oldMappingMatches": true,
    "oldHashExpected": "8127ad2e623219d8d0cb5e56ddb03f98cfa7d57d474cff2d2504afe8fd167e43",
    "newFieldsHash": "3e84886857f39e377eba3d31b30e06a95a8d4f4fcae04f1ef2d4b27c476942dd"
  },
  "air-travel-800": {
    "oldFieldsHash": "a1ac1e2b83763c1878de107271c2b01a5319023a063d212cc43ab7940de5ecde",
    "oldBlockHash": "91501f82e6942a6ede59ae52f872dd2fbe799bfb5a110e288da4e461eb2ae854",
    "oldSeedHash": "f583a8872ba9f35a1696628d9b4633b98fee23a7bb2830907848cf89fd3df3f8",
    "oldContentMatches": true,
    "oldMappingMatches": true,
    "oldHashExpected": "f583a8872ba9f35a1696628d9b4633b98fee23a7bb2830907848cf89fd3df3f8",
    "newFieldsHash": "a49747f7a7197be69fc219351ddc10a9357c37b43fbfb455d749300e06a40e48"
  },
  "enc3": {
    "oldFieldsHash": "77c033935b7015bbcda52215e5f7b53a5b8ed9c7d003dad497552a1289106795",
    "oldBlockHash": "3a690ce93fa4aaa801afeb1439290c4a92e619cdcfd53e979f508655d6a6ab10",
    "oldSeedHash": "b4a218ed74b3f6e9cfabb7c12ab1ab2946e9cfba67d4746398e8f3bf5dcde04d",
    "oldContentMatches": true,
    "oldMappingMatches": true,
    "oldHashExpected": "b4a218ed74b3f6e9cfabb7c12ab1ab2946e9cfba67d4746398e8f3bf5dcde04d",
    "newFieldsHash": "3931da9d187d9cbd1e414cdf93d42566fc3a6a29476d831a2acfdaaa397d04f6",
    "interimFieldsHash": "6ca75ffcedbf47747f938be9f6704e910f0855285194eacf3dbe481691413462",
    "interimBlockHash": "89dd037d4ed60ead15eb426782dfb2e233c634df09481ed76aaabbb70fa20102",
    "interimSeedHash": "7c43ba9bafcacb22c19b0caeeb8ecd257f3d02a1ab494cb5699fdf3763fc4aae"
  },
  "enc3-pro": {
    "oldFieldsHash": "23af3a84e0782dd1183f26e6edcdaf146b46097d3f9fc85eee878e8402ce7548",
    "oldBlockHash": "eecfa886220978164764bc4c28954de934daf4888876653dae1e98277838bdf5",
    "oldSeedHash": "32e935ca2c9549445030df39c4a2e08d5f331bd66a8c3281cb6110a57ee1c18b",
    "oldContentMatches": false,
    "oldMappingMatches": false,
    "oldHashExpected": "dbc006183544983b1547423af9673db9d843c00d171d0f7c83592b2ce0f15c05",
    "newFieldsHash": "f987a6f7fe4635dda06f91ed9f4fd1964715141da766107b8f2e9f9ae58f0b3f",
    "interimFieldsHash": "b660913abdac151f662d3d151e1cc74ba8ee56a297797b47f90fb3e32ae99264",
    "interimBlockHash": "bbc1b4d6fe6775ccf614e9c4b4f9fc0f30bdef89f4bb6f333a5c2a49b78b42a4",
    "interimSeedHash": "ce2f9ddbe11d8596032819d4207177e8190fec359d7c277b61b1861141beca0b"
  },
  "surveyor": {
    "oldFieldsHash": "8aa9b1251ba10956acf9cc900df998f6f53ad26f23333a2131d53d63e6979a93",
    "oldBlockHash": "30647fe0a294c4b4172fb421563d5b19f9f207a9c9d7ab7d9e39d0ba9ae992a7",
    "oldSeedHash": "67ee2758b5747ab322c35bd3315021e90c2b0a525fdfbec7bb252ba2647239f4",
    "oldContentMatches": true,
    "oldMappingMatches": true,
    "oldHashExpected": "67ee2758b5747ab322c35bd3315021e90c2b0a525fdfbec7bb252ba2647239f4",
    "newFieldsHash": "90712278d92f7c8f3919f56379c10973bd50b789c7d14317c7b4ffe4918db13f",
    "interimFieldsHash": "6d165a10fc29bee7e01d0b600031777a84d68bc8d9ee57c56e4ec55a03bb8fa7",
    "interimBlockHash": "fa3584ad58b8ec8421d61602f6a1c31837fb31f55dfe8e2157ceccb081b6bdec",
    "interimSeedHash": "024f2ef2d267100bd6f6999acec5cc258e59499936c2380866c6ccdbeffe1868"
  },
  "ghost-2000": {
    "oldFieldsHash": "06fe7a2a9be6ebb9029791b32a460179cdce74f6d4b2cdf45881daa3566d8b17",
    "oldBlockHash": "7a2ff7e36a942bc80d2f3221f925ee93871b381b37349dc5090592dee1bb69a7",
    "oldSeedHash": "1d21b856b724220107c7a3d8e0927b403f7d17b3523e7e11fcd4484ea85d5244",
    "oldContentMatches": false,
    "oldMappingMatches": false,
    "oldHashExpected": "f46d6ab0aa9d92b32aa3ffccc0ed8538bb88189d9222b4f7dc9c800e7db36113",
    "newFieldsHash": "6b95cfb83d9a0f58ceef1186551fda75bb7b0819f80f6c598ba9bd43b0ead803"
  },
  "ghost-bx1500": {
    "oldFieldsHash": "74715c5cf2fb35a5baca30bffe94e599ea1dab98c89c1824edec10bff5ada666",
    "oldBlockHash": "f3c7fa2a51cd4590d5625bdf858eff9149b95f8f8a8e8e2a541982ec7e0ea4fe",
    "oldSeedHash": "db8dc58e42399cf3f47c224e56361f5d613bbf614839aa6a3e16c5e1d127c6dd",
    "oldContentMatches": true,
    "oldMappingMatches": true,
    "oldHashExpected": "db8dc58e42399cf3f47c224e56361f5d613bbf614839aa6a3e16c5e1d127c6dd",
    "newFieldsHash": "80575640a4c1028c07f54d645f610d1bfe7aa7b0a89b6280bce3c359e859bcab"
  }
};
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const fields=p=>({specs:p.specs,spec_note:p.spec_note||'',features:p.features});
const decoded=p=>({specs:(typeof p.specs==='string'?JSON.parse(p.specs):p.specs).map(x=>[x.label,x.value]),spec_note:p.spec_note||'',features:typeof p.features==='string'?JSON.parse(p.features):p.features});
const keys=Object.keys(manifest);
const entries=buildCatalogue({...data,companies:{seacraft:data.companies.seacraft},company_profiles:{seacraft:data.company_profiles.seacraft}});
function split(t,id){const start=t.indexOf('\n\nSpecifications:\n'),end=t.indexOf('\n\nSSSB product page:',start+1);assert.ok(start>=0&&end>start&&t.indexOf('\n\nSpecifications:\n',start+1)===-1,id+' knowledge section markers');return {before:t.slice(0,start),block:t.slice(start,end),after:t.slice(end)}}
const without=(r,names)=>Object.fromEntries(Object.entries(r).filter(([k])=>!names.includes(k)));
async function main(){
 const args=process.argv.slice(2);if(args.length>1||args.some(a=>!['--check','--apply'].includes(a)))throw Error('Use --check or --apply');
 const apply=args[0]==='--apply',cfg=databaseConfig();
 assert.equal(cfg.host,'127.0.0.1','Local-only host');assert.equal(cfg.database,'sssb','Local SSSB only');
 const pool=createPool();let conn;
 try{
  conn=await pool.getConnection();await conn.beginTransaction();
  const [products]=await conn.execute('SELECT * FROM catalogue_products ORDER BY id FOR UPDATE');
  const [maps]=await conn.execute('SELECT * FROM knowledge_catalogue_imports ORDER BY source_key FOR UPDATE');
  const [knowledge]=await conn.execute('SELECT id,title,kind,status,source_name,created_at,updated_at,SHA2(content,256) content_hash FROM knowledge_items ORDER BY id FOR UPDATE');
  const [chunks]=await conn.execute('SELECT knowledge_id,chunk_index,SHA2(content,256) content_hash FROM knowledge_chunks ORDER BY knowledge_id,chunk_index');
  assert.equal(products.length,103);assert.equal(products.filter(p=>p.company_id==='seacraft').length,10);
  const expectedProducts=new Map(),expectedKnowledge=new Map(),expectedMap=new Map();
  let changed=0,updated=0,advanced=0,drifted=0;const targets=new Set();
  for(const id of keys){
   const m=manifest[id],seed=data.companies.seacraft.find(p=>p.id===id);
   assert.ok(seed);assert.equal(hash(fields(seed)),m.newFieldsHash,id+' static target drift; stop, do not overwrite later edits');
   const rs=products.filter(p=>p.company_id==='seacraft'&&p.slug===id);assert.equal(rs.length,1,id);
   const p=rs[0],key='product:seacraft/'+id,mapping=maps.find(x=>x.source_key===key);
   assert.ok(mapping&&String(mapping.knowledge_id)===String(p.knowledge_id),id+' provenance');
   assert.equal(p.name,seed.name);assert.equal(p.status,'published');
   const [kr]=await conn.execute('SELECT id,title,content FROM knowledge_items WHERE id=? FOR UPDATE',[p.knowledge_id]);assert.equal(kr.length,1);
   const k=kr[0],entry=entries.find(e=>e.key===key);assert.equal(k.title,entry.title);targets.add(String(k.id));
   const current=decoded(p),currentHash=hash(current);
   assert.ok([m.oldFieldsHash,m.interimFieldsHash,m.newFieldsHash].includes(currentHash),id+' live staff data drift; refusing overwrite');
   const existing=split(k.content,id),wanted=split(entry.content,id),currentBlockHash=hash(existing.block),newBlockHash=hash(wanted.block);
   assert.ok([m.oldBlockHash,m.interimBlockHash,newBlockHash].includes(currentBlockHash),id+' knowledge block drift; refusing overwrite');
   const newContent=existing.before+wanted.block+existing.after;
   const newFields=fields(seed),productChange=currentHash!==m.newFieldsHash,knowledgeChange=k.content!==newContent;
   if(m.oldMappingMatches&&m.oldContentMatches){
     assert.ok([m.oldSeedHash,m.interimSeedHash,entry.hash].includes(mapping.source_hash),id+' source mapping drift');
     // If the historical record's untouched content later changed, preserve the historical hash.
     if(newContent===entry.content&&mapping.source_hash!==entry.hash){
       expectedMap.set(key,{...mapping,source_hash:entry.hash});advanced++;
     }else if(newContent!==entry.content){drifted++;}
   }else{assert.equal(mapping.source_hash,m.oldHashExpected,id+' historical source hash drift');drifted++;}
   if(productChange||knowledgeChange){
     changed++;
     if(apply){
      if(productChange){
       const specs=JSON.stringify(seed.specs.map(([label,value])=>({label,value}))),features=JSON.stringify(seed.features);
       const [r]=await conn.execute('UPDATE catalogue_products SET specs=?,spec_note=?,features=? WHERE id=?',[specs,seed.spec_note,features,p.id]);assert.equal(r.affectedRows,1);
       expectedProducts.set(String(p.id),{...p,specs,spec_note:seed.spec_note,features});
      }
      if(knowledgeChange){
       const [r]=await conn.execute('UPDATE knowledge_items SET content=? WHERE id=?',[newContent,k.id]);assert.equal(r.affectedRows,1);
       await indexChunks(conn,k.id,k.title+'\n'+newContent);expectedKnowledge.set(String(k.id),crypto.createHash('sha256').update(newContent).digest('hex'));
      }
      updated++;
     }
   }
  }
  if(apply)for(const [key,m] of expectedMap){const [r]=await conn.execute('UPDATE knowledge_catalogue_imports SET source_hash=? WHERE source_key=?',[m.source_hash,key]);assert.equal(r.affectedRows,1);}
  const [after]=await conn.execute('SELECT * FROM catalogue_products ORDER BY id');
  const [afterMaps]=await conn.execute('SELECT * FROM knowledge_catalogue_imports ORDER BY source_key');
  const [afterKnowledge]=await conn.execute('SELECT id,title,kind,status,source_name,created_at,updated_at,SHA2(content,256) content_hash FROM knowledge_items ORDER BY id');
  const [afterChunks]=await conn.execute('SELECT knowledge_id,chunk_index,SHA2(content,256) content_hash FROM knowledge_chunks ORDER BY knowledge_id,chunk_index');
  assert.equal(after.length,products.length);assert.equal(afterMaps.length,maps.length);assert.equal(afterKnowledge.length,knowledge.length);
  for(let i=0;i<products.length;i++){
    const e=expectedProducts.get(String(products[i].id));
    if(e){
      // MySQL can return JSON in a normalized representation; compare parsed scoped fields separately.
      assert.deepEqual(without(after[i],['updated_at','specs','features','spec_note']),without(e,['updated_at','specs','features','spec_note']),products[i].slug);
      assert.equal(hash(decoded(after[i])),manifest[products[i].slug].newFieldsHash,products[i].slug);
    }else assert.deepEqual(after[i],products[i],products[i].slug);
  }
  for(let i=0;i<maps.length;i++){const e=apply&&expectedMap.get(maps[i].source_key);assert.deepEqual(e?without(afterMaps[i],['updated_at']):afterMaps[i],e?without(e,['updated_at']):maps[i]);}
  for(let i=0;i<knowledge.length;i++){const e=expectedKnowledge.get(String(knowledge[i].id));assert.deepEqual(e?without(afterKnowledge[i],['updated_at']):afterKnowledge[i],e?without({...knowledge[i],content_hash:e},['updated_at']):knowledge[i]);}
  assert.deepEqual(afterChunks.filter(c=>!expectedKnowledge.has(String(c.knowledge_id))),chunks.filter(c=>!expectedKnowledge.has(String(c.knowledge_id))));
  if(apply){
    for(const id of keys){const p=after.find(p=>p.company_id==='seacraft'&&p.slug===id);assert.equal(hash(decoded(p)),manifest[id].newFieldsHash);}
    assert.equal(after.filter(p=>p.status==='published').length,103);
    await conn.commit();
  }else await conn.rollback();
  console.log(JSON.stringify({mode:apply?'applied':'preview',targets:keys.length,planned:changed,updated,matchedSourceHashesAdvanced:apply?advanced:0,divergentHistoricalHashesPreserved:drifted,total:after.length,seacraft:after.filter(p=>p.company_id==='seacraft').length,unrelatedRowsAndChunksUnchanged:true,onlyAllowlistedFieldsChanged:true}));
 }catch(e){if(conn)await conn.rollback();throw e}finally{if(conn)conn.release();await pool.end();}
}
main().catch(e=>{console.error(e.code||e.name, String(e.stack||" ").split("\n").find(l=>l.includes("at main"))||"");process.exitCode=1});
