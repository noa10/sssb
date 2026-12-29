'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { JSDOM } = require('jsdom');
const { createApp } = require('../server/app');

test('public HTML and sitemap track published catalogue changes without client JS', async () => {
  const origin = 'https://example.org';
  const route = '/products/seacraft/demo';
  const rows = [{ company_id: 'seacraft', slug: 'demo', name: 'Demo & Test', product_type: 'Scooter',
    summary: 'New </script><script>bad()</script>', specs: [['Range', '42 km']] }];
  const aliases = [['jfd','stealth-cc','stealth-cdlse'], ['seacraft','future-1000','future-bx1000'],
    ['seacraft','ghost-2000','ghost-bx2000'], ['fxc','model-12000','12000-25'], ['safe-at-sea','grx','guardrunnerx']];
  const pool = { execute: async () => [rows] };
  const app = createApp({ pool, env: { NODE_ENV: 'test', APP_ORIGIN: origin } });
  const get = url => request(app).get(url).set('Host', 'wrong.example');
  await get('/robots.txt').expect(200, /https:\/\/example.org\/sitemap.xml/);
  const sitemap = (await get('/sitemap.xml').expect(200)).text;
  assert.ok(sitemap.includes(origin + route));
  assert.doesNotMatch(sitemap, /reset-password|admin|index\.html|other-tradings|wrong.example/);
  await get('/other-tradings.html').expect(301).expect('Location', '/products');
  for (const [source, target] of [
    ['/?page_id=428', 'diving-systems'], ['/?page_id=430', 'marine-craft-systems'],
    ['/?page_id=432', 'products'], ['/?page_id=15', 'our-policy'],
    ['/our-policy/', 'our-policy'], ['/parachute-systems/', 'airborne-system'],
    ['/our-projects/', 'about'], ['/our-products/', 'products'], ['/other-tradings/', 'products']
  ]) {
    await get(source).expect(301).expect('Location', '/' + target);
    await get('/' + target).expect(200);
  }
  await get('/?page_id=423').expect(301).expect('Location', '/airborne-system');
  await get('/diving-equipments/').expect(301).expect('Location', '/diving-systems');
  await get('/__ssr/products.html').expect(301).expect('Location', '/products');
  await get('/index.html').expect(301).expect('Location', '/');
  await get('/contact.html?company=jfd&product=xbs').expect(301).expect('Location', '/contact?company=jfd&product=xbs');
  assert.doesNotMatch(sitemap, /\.html/);
  await get('/__ssr/index.html').expect(200)
    .expect('Content-Type', /text\/html/).expect(/rel="canonical" href="https:\/\/example\.org\/"/);
  await get('/__ssr/other-tradings.html').expect(301).expect('Location', '/products');
  await get('/__ssr/reset-password.html').expect('X-Robots-Tag', 'noindex').expect(200);
  await get('/__ssr/missing.html').expect(404);
  const titles = new Set();
  const descriptions = new Set();
  for (const [, url] of sitemap.matchAll(/<loc>(.*?)<\/loc>/g)) {
    const response = await get(new URL(url).pathname).expect(200);
    const title = response.text.match(/<title>(.*?)<\/title>/)?.[1];
    const description = response.text.match(/<meta name="description" content="([^"]+)"/)?.[1];
    assert.ok(title && !titles.has(title), url);
    assert.ok(description && !descriptions.has(description), url);
    titles.add(title);
    descriptions.add(description);
    assert.ok(response.text.includes('rel="canonical" href="' + url + '"'), url);
    if (url.endsWith('/contact')) {
      const contact = new JSDOM(response.text);
      const document = contact.window.document;
      const graph = JSON.parse(document.querySelector('script[type="application/ld+json"]').textContent)['@graph'];
      const organization = graph.find(item => item['@type'] === 'Organization');
      assert.equal(graph.find(item => item['@type'] === 'ContactPage').mainEntity['@id'], organization['@id']);
      assert.ok(document.querySelector('a[href="tel:' + organization.telephone + '"]'));
      assert.ok(document.querySelector('a[href="mailto:' + organization.email + '"]'));
      const offices = [...document.querySelectorAll('address')];
      assert.equal(organization.location.length, offices.length);
      for (const { address } of organization.location) {
        assert.ok(offices.some(node => node.textContent.includes(address.postalCode + ' ' + address.addressLocality)));
      }
      contact.window.close();
    }
    if (url.endsWith('/seacraft')) {
      assert.ok(response.text.includes('href="' + route + '"'));
      assert.ok(!response.text.includes('id="ghost-bx1500"'));
    }
  }
  const dom = new JSDOM((await get(route)).text);
  const doc = dom.window.document;
  assert.match(doc.title, /Seacraft Demo & Test .*Scooter.*Malaysia/);
  assert.equal(doc.querySelector('h1').textContent, rows[0].name);
  assert.ok(doc.querySelector('.breadcrumb a[href="/diving-systems"]'));
  assert.equal(doc.querySelector('dd').textContent, '42 km');
  assert.ok(doc.querySelector('a[href^="/contact?company=seacraft"]'));
  assert.equal(doc.querySelectorAll('script[src^="assets/"]').length, 0);
  const graph = JSON.parse(doc.querySelector('script[type="application/ld+json"]').textContent)['@graph'];
  assert.equal(graph.find(item => item['@type'] === 'Product').description, rows[0].summary);
  assert.ok(graph.some(item => item['@type'] === 'BreadcrumbList'));
  dom.window.close();
  rows[0].summary = 'Updated summary';
  await get(route).expect(200, /Updated summary/);
  rows.pop();
  await get(route).expect(404);
  assert.ok(!(await get('/sitemap.xml')).text.includes(route));
  await get('/admin').expect('X-Robots-Tag', 'noindex');
  for (const [company, old, current] of aliases) {
    rows.push({ ...rows[0], company_id: company, slug: old, name: current });
    const prefix = '/products/' + company + '/';
    await get(prefix + old).expect(301).expect('Location', prefix + current);
    await get(prefix + current).expect(200);
  }
  await get('/reset-password.html').expect('X-Robots-Tag', 'noindex');
});

test('test domain stays excluded even when sharing the production cache', async () => {
  const host = 'semenanjungselatan.com';
  const stage = 'test.' + host;
  const build = domain => createApp({ pool: { execute: async () => [[]] },
    env: { NODE_ENV: 'test', APP_ORIGIN: 'https://' + domain, GA4_MEASUREMENT_ID: 'G-ABCDEFGHIJ' } });
  const app = build(host);
  const get = (domain, url) => request(app).get(url).set('Host', domain);
  await get(host, '/').expect(200, /analytics\.js/);
  await get(stage, '/').expect('X-Robots-Tag', /noindex/).expect(200, /name="robots" content="noindex/);
  await get(stage, '/robots.txt').expect(200, 'User-agent: *\nAllow: /\n');
  await get(stage, '/sitemap.xml').expect(404);
  await get(stage.toUpperCase() + ':443', '/products').expect('X-Robots-Tag', /noindex/);
  await get(stage, '/assets/js/site.js').expect('X-Robots-Tag', /noindex/);
  const prod = await get(host, '/').expect(200);
  assert.equal(prod.headers['x-robots-tag'], undefined);
  assert.doesNotMatch(prod.text, /noindex/);
  assert.match(prod.text, /data-id="G-ABCDEFGHIJ"/);
  await get(host, '/sitemap.xml').expect(200, /https:\/\/semenanjungselatan\.com\/products/);
  const testPage = await request(build(stage)).get('/').set('Host', host).expect('X-Robots-Tag', /noindex/);
  assert.doesNotMatch(testPage.text, /analytics\.js/);
});
