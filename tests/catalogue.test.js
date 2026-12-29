'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const { buildCatalogue } = require('../server/catalogue');
const { inspectImport, importCatalogue } = require('../server/catalogue-import');
const catalogue = require('../public/assets/data/products.json');

function fakePool() {
  const state = { items: [], chunks: [], mappings: [], nextId: 1, failChunk: false };
  const locks = new Map();
  const columnNames = {
    knowledge_items: ['id', 'title', 'kind', 'content', 'source_name', 'status'],
    knowledge_chunks: ['id', 'knowledge_id', 'chunk_index', 'content'],
    knowledge_catalogue_imports: ['source_key', 'knowledge_id', 'source_hash', 'imported_at']
  };
  const columns = Object.entries(columnNames).flatMap(([table, names]) => names.map((name) => ({
    TABLE_NAME: table, COLUMN_NAME: name,
    COLUMN_TYPE: name === 'source_key' ? 'varchar(160)' : name === 'source_hash' ? 'char(64)' : name === 'knowledge_id' ? 'bigint(20) unsigned' : '',
    COLLATION_NAME: name === 'source_key' ? 'ascii_bin' : null
  })));
  async function execute(sql, params = []) {
    if (sql.includes('information_schema.TABLES')) return [Object.keys(columnNames).map((name) => ({ TABLE_NAME: name, ENGINE: 'InnoDB' }))];
    if (sql.includes('information_schema.COLUMNS')) return [columns];
    if (sql.includes('information_schema.STATISTICS')) return [[
      { INDEX_NAME: 'PRIMARY', NON_UNIQUE: 0, COLUMN_NAME: 'source_key' },
      { INDEX_NAME: 'knowledge_id', NON_UNIQUE: 0, COLUMN_NAME: 'knowledge_id' }
    ]];
    if (sql.includes('information_schema.KEY_COLUMN_USAGE')) return [[{ COLUMN_NAME: 'knowledge_id', REFERENCED_TABLE_NAME: 'knowledge_items', REFERENCED_COLUMN_NAME: 'id' }]];
    if (sql.startsWith('SELECT source_key,knowledge_id,source_hash')) return [[...state.mappings]];
    if (sql.startsWith('SELECT k.id,k.title,k.kind')) return [[...state.items.filter((item) => !state.mappings.some((mapping) => mapping.knowledge_id === item.id))]];
    if (sql.startsWith('SELECT knowledge_id FROM knowledge_catalogue_imports')) return [[...state.mappings.filter((mapping) => mapping.source_key === params[0])]];
    throw new Error(`Unexpected test query: ${sql}`);
  }
  return {
    state, execute,
    async getConnection() {
      const pending = { items: [], chunks: [], mappings: [], keys: [] };
      function releaseLocks() {
        for (const key of pending.keys) {
          const release = locks.get(key);
          locks.delete(key);
          release();
        }
        pending.keys = [];
      }
      return {
        async beginTransaction() {},
        async execute(sql, params = []) {
          if (sql.startsWith('INSERT INTO knowledge_items')) {
            const item = { id: state.nextId++, title: params[0], kind: params[1], content: params[2], source_name: params[3], status: 'published' };
            pending.items.push(item);
            return [{ insertId: item.id }];
          }
          if (sql.startsWith('DELETE FROM knowledge_chunks')) return [{ affectedRows: 0 }];
          if (sql.startsWith('INSERT INTO knowledge_chunks')) {
            if (state.failChunk) throw new Error('Simulated indexing failure');
            pending.chunks.push({ knowledge_id: params[0], chunk_index: params[1], content: params[2] });
            return [{ affectedRows: 1 }];
          }
          if (sql.startsWith('INSERT INTO knowledge_catalogue_imports')) {
            while (locks.has(params[0])) await new Promise((resolve) => {
              const previous = locks.get(params[0]);
              locks.set(params[0], () => { previous(); resolve(); });
            });
            if (state.mappings.some((mapping) => mapping.source_key === params[0])) {
              const error = new Error('Duplicate key');
              error.code = 'ER_DUP_ENTRY';
              throw error;
            }
            locks.set(params[0], () => {});
            pending.keys.push(params[0]);
            pending.mappings.push({ source_key: params[0], knowledge_id: params[1], source_hash: params[2] });
            return [{ affectedRows: 1 }];
          }
          return execute(sql, params);
        },
        async commit() {
          state.items.push(...pending.items);
          state.chunks.push(...pending.chunks);
          state.mappings.push(...pending.mappings);
          releaseLocks();
        },
        async rollback() { releaseLocks(); },
        release() {}
      };
    }
  };
}

test('catalogue conversion preserves product details and source attribution', () => {
  const entries = buildCatalogue(catalogue);
  assert.equal(entries.filter((entry) => entry.kind === 'product').length, 94);
  assert.equal(entries.filter((entry) => entry.kind === 'company').length, 7);
  assert.equal(new Set(entries.map((entry) => entry.key)).size, 101);
  const model = entries.find((entry) => entry.key === 'product:seacraft/future-1000');
  assert.match(model.content, /15\.75 kg/);
  assert.match(model.content, /Specification note:/);
  assert.match(model.content, /Manufacturer source: https:\/\//);
  assert.match(model.content, /\/seacraft\.html#future-1000/);
  assert.match(model.content, /2026-12-07/);
  assert.match(model.content, /Product category: Scooters/);
  const model12000 = entries.find((entry) => entry.key === 'product:fxc/model-12000');
  assert.equal(model12000.title, 'FXC (Military & Sports) 12000-25');
  assert.match(model12000.content, /Product: 12000-25/);
  assert.match(model12000.content, /The Model 12000-25 uses/);
  const epjs = entries.find((entry) => entry.key === 'product:fxc/extraction-parachute-jettison-system');
  assert.equal(epjs.title, 'FXC (Military & Sports) Extraction Parachute Jettison System (EPJS)');
  assert.match(epjs.content, /Product: Extraction Parachute Jettison System \(EPJS\)/);
  assert.match(epjs.content, /- Platform: Type V/);
  const tc1000 = entries.find((entry) => entry.key === 'product:jfd/tc1000-transport-chamber');
  assert.match(tc1000.content, /JFD Cowan two-person transport chamber/);
  assert.match(tc1000.content, /60 MSW/);
  const etac = entries.find((entry) => entry.key === 'product:shark-marine/e-tac');
  assert.match(etac.content, /Maximum operating depth: 50 m/);
  assert.match(etac.content, /Manufacturer source: https:\/\/www\.sharkmarine\.com\/e-tac/);
  assert.match(etac.content, /\/shark-marine\.html#e-tac/);
  assert.match(entries.find((entry) => entry.key === 'product:shark-marine/floating-gps').content, /fixes at the surface/);
});

test('homepage logos show the matching Products page name and description', () => {
  const page = file => new JSDOM(fs.readFileSync(path.join(__dirname, '../public', file), 'utf8')).window.document;
  const cards = page('products.html').querySelectorAll('.company-card');
  const brands = page('index.html').querySelectorAll('.catalogue-brand-strip a');
  assert.equal(brands.length, cards.length);
  for (const card of cards) {
    const link = Array.from(brands).find(brand => brand.href === card.href);
    assert.ok(link, card.href);
    assert.equal(link.querySelector('img + span').textContent, card.querySelector('h3').textContent);
    const description = link.querySelector('img + span').nextElementSibling;
    assert.ok(description.classList.contains('brand-description'));
    assert.equal(description.textContent, card.querySelector('p').textContent);
  }
  for (const [id, profile] of Object.entries(catalogue.company_profiles)) {
    const card = Array.from(cards).find(c => c.getAttribute('href') === profile.url);
    assert.ok(card, id);
    assert.equal(card.querySelector('p').textContent, profile.summary);
    for (const file of [profile.category === 'diving' ? 'diving-equipments.html' : profile.category === 'parachute' ? 'parachute-systems.html' : 'inflatable-boats.html']) {
      const doc = page(file);
      const localCard = Array.from(doc.querySelectorAll('.company-card')).find(c => c.getAttribute('href') === profile.url);
      assert.ok(localCard, `${file} ${id}`);
      assert.equal(localCard.querySelector('p').textContent, profile.summary);
    }
  }
});

test('category descriptions and tags match the products listed in each category', () => {
  const page = file => new JSDOM(fs.readFileSync(path.join(__dirname, '../public', file), 'utf8')).window.document;
  const home = page('index.html');
  const products = page('products.html');
  for (const category of catalogue.categories) {
    const homeCard = home.querySelector(`.cap-card[href="${category.url}"]`);
    assert.ok(homeCard, category.id);
    assert.equal(homeCard.querySelector('.cap-desc').textContent, category.summary);
    assert.deepEqual(
      Array.from(homeCard.querySelectorAll('.cap-tags .tag')).map(tag => tag.textContent),
      category.tags
    );
    assert.equal(products.querySelector(`#${category.id} .catalogue-group-heading p`).textContent, category.summary);
    assert.equal(page(category.url).querySelector('.directory-hero-copy p').textContent, category.summary);
  }
});

test('FXC (Military & Sports) combines military and sport parachute systems with enquiry links', () => {
  const profile = catalogue.company_profiles.fxc;
  assert.equal(profile.name, 'FXC (Military & Sports)');
  assert.equal(profile.product_categories.includes('Sport parachute systems'), true);
  assert.equal(catalogue.company_profiles['fxc-sports'], undefined);
  assert.equal(catalogue.companies['fxc-sports'], undefined);
  assert.equal(fs.existsSync(path.join(__dirname, '../public/fxc-sports.html')), false);
  assert.deepEqual(catalogue.categories.find(category => category.id === 'parachute').companies, ['fxc']);
  const document = new JSDOM(fs.readFileSync(path.join(__dirname, '../public', profile.url), 'utf8')).window.document;
  assert.equal(document.body.dataset.company, 'fxc');
  assert.equal(document.querySelector('h1#page-title').textContent, 'FXC (Military & Sports)');
  const ids = ['tandem', 'student', 'accuracy', 'rw', 'cfs'];
  const fxProducts = catalogue.companies.fxc;
  assert.equal(fxProducts.length, 19);
  for (const id of ids) {
    const product = fxProducts.find(item => item.id === id);
    assert.ok(product, id);
    assert.equal(product.category, 'Sport parachute systems');
    const links = Array.from(document.getElementById(id).querySelectorAll('a'), link => link.getAttribute('href'));
    assert.ok(links.includes(`contact.html?company=fxc&product=${id}#enquiry`));
  }
});

test('every catalogue product is assigned to a company category', () => {
  for (const [companyId, products] of Object.entries(catalogue.companies)) {
    const categories = catalogue.company_profiles[companyId].product_categories || [];
    if (!categories.length) {
      assert.ok(products.every((product) => !product.category),
        `${companyId} has products with categories but no product_categories list`);
      continue;
    }
    for (const product of products) {
      assert.ok(categories.includes(product.category), `${companyId}/${product.id} has no valid category`);
    }
  }
});

test('TC1150 capacity and its manufacturer reference agree across the seed, static page and knowledge', () => {
  const product = catalogue.companies.jfd.find((item) => item.id === 'tc1150-transport-chamber');
  const entry = buildCatalogue(catalogue).find((item) => item.key === 'product:jfd/tc1150-transport-chamber');
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'jfd.html'), 'utf8');
  const dom = new JSDOM(html);
  try {
    const card = dom.window.document.querySelector('#tc1150-transport-chamber');
    assert.match(product.type, /two-person/i);
    assert.match(product.summary, /two divers or a patient and a seated attendant/i);
    assert.equal(card.querySelector('.product-detail-type').textContent.replace(/^\d+\s*\/\s*/, ''), product.type);
    assert.equal(card.querySelector('.product-detail-summary').textContent, product.summary);
    assert.equal(card.querySelector('.product-detail-actions .text-link').href, product.source);
    assert.equal(product.source, 'https://www.jfdglobal.com/media/z0fkcjec/tc-mds-751_r1.pdf');
    assert.match(entry.content, /Product type: JFD Cowan two-person mobile transport chamber/i);
    assert.match(entry.content, /two divers or a patient and a seated attendant/i);
    assert.ok(entry.content.includes(product.source));
  } finally {
    dom.window.close();
  }
});

test('catalogue conversion rejects malformed or duplicate product IDs', () => {
  const invalid = structuredClone(catalogue);
  const target = invalid.companies.jfd.find((product) => product.id === 'shadow');
  target.id = 'enforcer';
  assert.throws(() => buildCatalogue(invalid), /Duplicate product ID/);
  target.id = 'bad id';
  assert.throws(() => buildCatalogue(invalid), /Invalid product ID/);
  target.id = 'shadow-source-test';
  target.source = 'javascript:alert(1)';
  assert.throws(() => buildCatalogue(invalid), /Invalid manufacturer source/);
});

test('repeat imports preserve staff edits, status, and changed source records', async () => {
  const pool = fakePool();
  const entries = buildCatalogue(catalogue).slice(0, 2);
  assert.equal((await importCatalogue(pool, entries)).inserted, 2);
  assert.equal(pool.state.chunks.length, 2);
  pool.state.items[0].content = 'Staff-edited content';
  pool.state.items[0].status = 'retired';
  const changed = entries.map((entry, index) => index ? entry : { ...entry, hash: 'f'.repeat(64) });
  const inspection = await inspectImport(pool, changed);
  assert.equal(inspection.changed.length, 1);
  assert.equal((await importCatalogue(pool, changed)).inserted, 0);
  assert.equal(pool.state.items.length, 2);
  assert.equal(pool.state.items[0].content, 'Staff-edited content');
  assert.equal(pool.state.items[0].status, 'retired');
});

test('import rejects missing source keys and matching untracked staff records', async () => {
  const entries = buildCatalogue(catalogue).slice(0, 2);
  const pool = fakePool();
  await importCatalogue(pool, entries);
  await assert.rejects(importCatalogue(pool, entries.slice(0, 1)), /keys are missing/);
  const other = fakePool();
  other.state.items.push({ id: 100, kind: entries[0].kind, title: entries[0].title });
  await assert.rejects(importCatalogue(other, entries, { acknowledgeUnmapped: true }), /match catalogue titles/);
  assert.equal(other.state.mappings.length, 0);
});

test('indexing failures roll back the entire item', async () => {
  const pool = fakePool();
  pool.state.failChunk = true;
  await assert.rejects(importCatalogue(pool, buildCatalogue(catalogue).slice(0, 1)), /Simulated indexing failure/);
  assert.equal(pool.state.items.length, 0);
  assert.equal(pool.state.chunks.length, 0);
  assert.equal(pool.state.mappings.length, 0);
});

test('concurrent imports keep one item for each source key', async () => {
  const pool = fakePool();
  const entries = buildCatalogue(catalogue).slice(0, 1);
  const results = await Promise.all([importCatalogue(pool, entries), importCatalogue(pool, entries)]);
  assert.equal(results.reduce((sum, result) => sum + result.inserted, 0), 1);
  assert.equal(pool.state.items.length, 1);
  assert.equal(pool.state.chunks.length, 1);
  assert.equal(pool.state.mappings.length, 1);
});
