'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const script = require('node:fs').readFileSync(require.resolve('../public/assets/js/analytics.js'), 'utf8');

function page(host, id = 'G-ABCDEFGHIJ') {
  return new JSDOM(`<main><h1 id="page-title" data-item-id="jfd/demo" data-brand="JFD" data-category="Diving">Demo</h1></main>
    <script data-id="${id}">${script}</script>`, {
    url: 'https://' + host + '/products/jfd/demo?private=secret#secret',
    referrer: 'https://example.org/secret', runScripts: 'dangerously'
  }).window;
}

test('GA4 skips staging, lookalikes and unconfigured sites', () => {
  for (const window of [page('test.semenanjungselatan.com'), page('semenanjungselatan.com.example.org'), page('semenanjungselatan.com', '')]) {
    assert.equal(window.dataLayer, undefined);
    assert.equal(window.document.querySelector('script[src]'), null);
    window.close();
  }
});

test('product and contact events exclude query strings, destinations and message details', () => {
  const w = page('www.semenanjungselatan.com');
  for (const href of ['mailto:secret@example.org', 'tel:123456789', 'https://wa.me/123456789?text=secret', 'https://wa.me.example.org/']) {
    const link = w.document.createElement('a');
    link.href = href;
    link.innerHTML = '<span>secret</span>';
    w.document.body.append(link);
    link.firstChild.dispatchEvent(new w.Event('click', { bubbles: true }));
  }
  for (const detail of ['chat', 'quotation', 'secret']) w.dispatchEvent(new w.CustomEvent('sssb-lead', { detail }));
  const events = w.dataLayer.slice(2);
  assert.equal(events[0][1], 'view_item');
  assert.equal(events[0][2].items[0].item_id, 'jfd/demo');
  assert.deepEqual(Array.from(events.slice(1), e => e[1] + ':' + e[2].method),
    ['contact_click:email','contact_click:phone','contact_click:whatsapp','generate_lead:chat','generate_lead:quotation']);
  assert.doesNotMatch(JSON.stringify(w.dataLayer), /secret|123456789/);
  w.close();
});
