'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const root = path.join(__dirname,'..','public');
const source = fs.readFileSync(path.join(root,'assets/js/product-comparison.js'),'utf8');
const data = require('../public/assets/data/products.json');
const profiles = data.company_profiles;
const payload = {
  categories: data.categories.map(({id,name})=>({id,name})),
  companies:Object.entries(data.companies).map(([key,records])=>({key,name:profiles[key].name,category:profiles[key].category,products:records.map(({id,name,category,type,image,photo})=>({key:id,name,category,type,photo:Boolean(photo),imageUrl:'/assets/img/products/'+image}))}))
};
const routes = ['products.html',...data.categories.map(c=>c.url),...Object.values(profiles).map(p=>p.url)];
function mount(file) {
  const dom = new JSDOM(fs.readFileSync(path.join(root,file),'utf8'),{url:'http://sssb.test/'+file,runScripts:'outside-only'});
  const d=dom.window.document;
  dom.window.eval(source);
  return {dom,d,update:(value)=>d.dispatchEvent(new dom.window.CustomEvent('sssb:catalogue',{detail:value}))};
}
function entries(d){return [...d.querySelectorAll('#product-directory .product-directory-list a')];}
function expectLinks(d,file){
  const page=d.body.dataset.page,brand=d.body.dataset.company;
  const expected=payload.companies.filter(c=>brand?c.key===brand:page==='products'||c.category===page)
    .flatMap(c=>c.products.map(p=>'/'+c.key+'#'+p.key));
  const links=entries(d);
  assert.deepEqual(links.map(a=>a.getAttribute('href')).sort(),expected.sort(),file);
  assert.equal(new Set(links.map(a=>a.getAttribute('href'))).size,links.length);
  for(const a of links){
    assert.ok(a.getAttribute('aria-label'),file);
    const [f,id]=a.getAttribute('href').split('#');
    const html=fs.readFileSync(path.join(root,profiles[f.slice(1)].url),'utf8');
    assert.ok(html.includes('id="'+id+'"'),a.href);
  }
}
test('all eleven routes render only a grouped directory and retain existing main content',()=>{
  assert.equal(routes.length,11);
  assert.equal(Object.values(data.companies).flat().length,94);
  for(const file of routes){
    const {dom,d,update}=mount(file);
    const baseline=d.querySelector('main').innerHTML;
    update(payload);
    const section=d.getElementById('product-directory');
    assert.ok(section,file);
    assert.equal(d.querySelector('main > .page-hero').nextElementSibling,section);
    assert.equal(section.querySelectorAll('table').length,0);
    assert.equal(d.getElementById('product-comparison'),null);
    expectLinks(d,file);
    const thumbs=section.querySelectorAll('.product-directory-list a.product-directory-card > .product-directory-thumb > img');
    assert.equal(thumbs.length,entries(d).length,file);
    for(const img of thumbs){
      assert.equal(img.getAttribute('alt'),'');
      assert.equal(img.getAttribute('loading'),'lazy');
      assert.match(img.getAttribute('src'),/^\/assets\/img\/products\//);
    }
    if(d.body.dataset.company){
      assert.equal(section.querySelectorAll('details').length,0);
      assert.ok(section.querySelector('.product-directory-family h3'));
    }else{
      const cats=[...section.querySelectorAll('.product-directory-category')].map(e=>e.dataset.category);
      const expected=data.categories.filter(c=>d.body.dataset.page==='products'||c.id===d.body.dataset.page).map(c=>c.name);
      assert.deepEqual(cats.sort(),expected.sort());
      for(const a of entries(d)){
        const [f,id]=a.getAttribute('href').split('#');
        const company=payload.companies.find(c=>'/'+c.key===f);
        const product=company.products.find(p=>p.key===id);
        assert.equal(a.querySelector('.product-directory-meta'),a.lastElementChild);
        const meta=a.querySelector('.product-directory-meta');
        assert.ok(meta.textContent.startsWith(company.name));
        if(company.key==='seacraft'&&id==='enc3') assert.equal(meta.textContent,company.name);
        else assert.ok(meta.textContent.includes(product.type));
      }
    }
    update(payload);
    assert.equal(d.querySelectorAll('#product-directory').length,1);
    d.getElementById('product-directory').remove();
    assert.equal(d.querySelector('main').innerHTML,baseline);
    dom.window.close();
  }
});
test('data validation suppresses malformed model identifiers and duplicate links',()=>{
   const {dom,d,update}=mount('seacraft.html');
   const c=payload.companies.find(c=>c.key==='seacraft');
   update({...payload,companies:[{...c,products:[...c.products,c.products[0],{key:'bad#fragment',name:'Bad'},{key:'blank',name:' '}] }]});
   assert.equal(entries(d).length,10);dom.window.close();
});
test('failed API falls back to the static directory and live data wins',async()=>{
  const {dom,d,update}=mount('seacraft.html');
  dom.window.fetch=async()=>({ok:true,json:async()=>data});
  d.dispatchEvent(new dom.window.CustomEvent('sssb:catalogue-unavailable'));
  await new Promise(r=>setTimeout(r,20));expectLinks(d,'seacraft.html');
  update({...payload,companies:payload.companies.map(c=>c.key==='seacraft'?{...c,products:c.products.slice(0,1)}:c)});
  assert.equal(entries(d).length,1);
  d.dispatchEvent(new dom.window.CustomEvent('sssb:catalogue-unavailable'));
  await new Promise(r=>setTimeout(r,20));
  assert.equal(entries(d).length,1);dom.window.close();
});
test('four dated model cards and images exist in the static recreational page',()=>{
  const {dom,d,update}=mount('seacraft.html');
  const rows=data.companies.seacraft;
  assert.equal(rows.length,10);
  assert.deepEqual(rows.map(p=>p.id),['go','future-bx750','future-1000','air-travel-600','air-travel-800','ghost-bx1500','ghost-2000','enc3','enc3-pro','surveyor']);
  assert.deepEqual([...d.querySelectorAll('.company-products-grid--category > .product-detail-card')].map(c=>c.id),[
    'ghost-bx1500','ghost-2000','future-bx750','future-1000','air-travel-600','air-travel-800','go','enc3','enc3-pro','surveyor'
  ]);
  assert.equal(d.querySelectorAll('.product-detail-card').length,10);
  for(const id of ['future-bx750','air-travel-600','air-travel-800','ghost-bx1500']){
    const p=rows.find(p=>p.id===id),card=d.getElementById(id);
    assert.ok(p&&card);
    assert.match(card.textContent,/2023/);
    assert.equal(card.querySelector('.product-detail-summary').textContent,p.summary);
    assert.match(p.summary,/confirm current availability/i);
    assert.ok(fs.existsSync(path.join(root,'assets/img/products',p.image)));
    assert.equal(card.querySelector('.product-detail-actions a').getAttribute('href'),'contact.html?company=seacraft&product='+id+'#enquiry');
  }
  const ghost=rows.find(p=>p.id==='ghost-bx1500');
  assert.match(ghost.summary,/Ghost BX1500/);
  assert.ok(rows.some(p=>p.id==='ghost-2000'));
  assert.equal(ghost.specs.length,22);
  assert.equal(Object.fromEntries(ghost.specs)['Li-ion battery capacity'],'1500 Wh');
  update(payload);
  assert.deepEqual(entries(d).map(a=>a.getAttribute('href').split('#')[1]).sort(),rows.map(p=>p.id).slice().sort());
  dom.window.close();
});
test('all route assets have a new version; unrelated routes have no directory assets',()=>{
  for(const file of fs.readdirSync(root).filter(f=>f.endsWith('.html'))){
    const html=fs.readFileSync(path.join(root,file),'utf8');
    if(routes.includes(file)){
      assert.equal((html.match(/product-comparison\.js\?v=20261225-seacraft-series/g)||[]).length,1,file);
      assert.equal((html.match(/product-comparison\.css\?v=20261225-seacraft-series/g)||[]).length,1,file);
      assert.ok(html.indexOf('assets/js/product-comparison.js')<html.indexOf('assets/js/catalogue.js'),file);
    } else assert.doesNotMatch(html,/product-comparison\.(?:js|css)/,file);
  }
});

test('Seacraft brochure names agree with stable card headings, directory links and fallback enquiry labels',()=>{
  const names={"future-1000":"Future BX1000","ghost-2000":"Ghost BX2000","ghost-bx1500":"Ghost BX1500","go":"GO!","future-bx750":"Future BX750","air-travel-600":"Air-Travel 600","air-travel-800":"Air-Travel 800","enc3-pro":"ENC3-PRO","enc3":"ENC3 \u2013 Electronic Navigation Console","surveyor":"The Surveyor"};
  const {dom,d,update}=mount('seacraft.html');
  assert.deepEqual(Object.fromEntries(data.companies.seacraft.map(p=>[p.id,p.name])),names);
  const fallbacks=fs.readFileSync(path.join(root,'assets/js/site.js'),'utf8');
  for(const [id,name] of Object.entries(names)){
    const article=d.getElementById(id);
    assert.equal(article.querySelector('h3').textContent,name);
    assert.equal(article.querySelector('.product-detail-actions a').getAttribute('href'),'contact.html?company=seacraft&product='+id+'#enquiry');
    assert.ok(article.querySelector('.product-detail-actions a').getAttribute('aria-label').includes(name));
    assert.ok(fallbacks.split('\n').some(line=>line.includes('"seacraft/'+id+'":')&&line.includes(name)),id);
  }
  update(payload);
  for(const [id,name] of Object.entries(names)){
    const a=entries(d).find(a=>a.getAttribute('href')==='/seacraft#'+id);
    assert.equal(a.querySelector('.product-directory-name').textContent,name);
    assert.ok(a.getAttribute('aria-label').includes(name));
  }
  assert.doesNotMatch(d.querySelector('#enc3 .product-detail-type').textContent,/Electronic navigation console/i);
  assert.doesNotMatch(entries(d).find(a=>a.getAttribute('href')==='/seacraft#enc3').querySelector('.product-directory-meta')?.textContent||'',/Electronic navigation console/i);
  dom.window.close();
});

test('Seacraft recreational scooters are grouped into Ghost, Future and GO series without new categories',()=>{
  const {dom,d,update}=mount('seacraft.html');
  update(payload);
  const scooterFamily=[...d.querySelectorAll('#product-directory .product-directory-family')].find(f=>f.querySelector('h3').textContent.startsWith('Scooters'));
  assert.ok(scooterFamily);
  assert.deepEqual([...scooterFamily.querySelectorAll(':scope > .product-directory-series > h4')].map(h=>h.textContent),[
    'Ghost · 2 products','Future · 4 products','GO · 1 product'
  ]);
  const subs=[...scooterFamily.querySelectorAll(':scope > .product-directory-series')].map(s=>[...s.querySelectorAll('a')].map(a=>a.getAttribute('href').split('#')[1]));
  assert.deepEqual(subs,[['ghost-bx1500','ghost-2000'],['future-bx750','future-1000','air-travel-600','air-travel-800'],['go']]);
  assert.deepEqual(data.company_profiles.seacraft.product_categories,['Scooters','Navigation']);
  assert.ok(data.companies.seacraft.filter(p=>p.category==='Scooters').every(p=>p.category==='Scooters'));
  assert.equal(d.querySelectorAll('#product-directory .product-directory-family').length,2);
  dom.window.close();
});

test('recreational brochure cards match scoped dated seed rows without adding comparison tables',()=>{
  const ids=['ghost-2000','ghost-bx1500','go','future-1000','future-bx750','air-travel-600','air-travel-800','enc3','enc3-pro','surveyor'];
  const {dom,d,update}=mount('seacraft.html');
  for(const id of ids){
    const p=data.companies.seacraft.find(p=>p.id===id),card=d.getElementById(id);
    const specs=[...card.querySelectorAll('.product-specs > div')].map(div=>[div.querySelector('dt').textContent,div.querySelector('dd').textContent]);
    assert.deepEqual(specs,p.specs,id);
    assert.equal(card.querySelector('.product-spec-note').textContent,p.spec_note);
    assert.match(card.querySelector('.product-spec-note').textContent+' '+card.querySelector('.product-specs').textContent,/2023/);
    assert.deepEqual([...card.querySelectorAll('.product-features li')].map(li=>li.textContent),p.features,id);
    assert.equal(card.querySelector('h3').textContent,p.name);
    assert.equal(card.querySelector('.product-detail-actions a').getAttribute('href'),'contact.html?company=seacraft&product='+id+'#enquiry');
  }
  assert.equal(data.companies.seacraft.find(p=>p.id==='go').specs.length,17);
  assert.equal(data.companies.seacraft.find(p=>p.id==='future-1000').specs.length,22);
  assert.match(data.companies.seacraft.find(p=>p.id==='future-1000').spec_note,/15\.75 kg/);
  for(const [id,count] of Object.entries({'enc3':6,'enc3-pro':6,surveyor:4})) assert.equal(data.companies.seacraft.find(p=>p.id===id).specs.length,count);
  update(payload);assert.equal(entries(d).length,10);assert.equal(d.querySelector('#product-directory').querySelectorAll('table').length,0);dom.window.close();
});
