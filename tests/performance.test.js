'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { createApp } = require('../server/app');

test('public HTML supports gzip and Brotli, production reuses the catalogue', async () => {
  let reads = 0;
  const pool = { execute: async () => { reads++; return [[]]; } };
  const app = createApp({ pool, env: { NODE_ENV: 'production', APP_ORIGIN: 'https://example.org' } });
  for (const encoding of ['gzip', 'br']) {
    await request(app).get('/').set('Accept-Encoding', encoding).expect(200).expect('Content-Encoding', encoding);
  }
  await request(app).get('/api/catalogue').expect(200);
  assert.equal(reads, 1);
  await request(app).get('/assets/js/site.js').expect('Cache-Control', /max-age=3600/);
});

test('built assets negotiate formats and retain a fallback', {
  skip: !require('node:fs').existsSync(require('node:path').resolve(__dirname, '../.optimized/manifest.json'))
}, async () => {
  const app = createApp({ pool: { execute: async () => [[]] }, env: { NODE_ENV: 'test' } });
  const { text } = await request(app).get('/').expect(200);
  const path = text.match(/srcset="(\/optimized\/[a-f0-9]+-480) /)[1];
  for (const format of ['avif', 'webp']) {
    await request(app).get(path).set('Accept', 'image/' + format).expect(200)
      .expect('Content-Type', 'image/' + format).expect('Vary', /Accept/).expect('Cache-Control', /immutable/);
  }
  await request(app).get(path).set('Accept', '*/*').expect(200).expect('Content-Type', /image\/(jpeg|png|webp)/);
  for (const [, url] of text.matchAll(/(?:href|src)="(\/optimized\/\w+\.(?:css|js))"/g)) {
    const asset = await request(app).get(url).expect(200).expect('Cache-Control', /immutable/);
    assert.doesNotMatch(asset.text, /\.\.\/fonts\//);
  }
  await request(app).get('/optimized/manifest.json').expect(404);
  const image = require('../.optimized/manifest.json').images['/assets/img/products/jfd-enforcer.jpg'];
  const suffix = image.id + '-' + Object.keys(image.variants)[0];
  const original = await request(app).get('/optimized/' + suffix).set('Accept', 'image/webp').expect(200);
  const named = await request(app).get('/optimized/jfd-enforcer-' + suffix).set('Accept', 'image/webp').expect(200);
  assert.deepEqual(named.body, original.body);
  await request(app).get('/optimized/wrong-model-' + suffix).expect(404);
});
