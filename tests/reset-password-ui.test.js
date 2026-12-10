'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const publicDir = path.join(__dirname, '..', 'public');
const html = fs.readFileSync(path.join(publicDir, 'reset-password.html'), 'utf8');
const script = fs.readFileSync(path.join(publicDir, 'assets/js/reset-password.js'), 'utf8');
const token = 'a'.repeat(43);

function response(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body
  };
}

function createPage(hash, intercept) {
  const dom = new JSDOM(html, {
    url: `https://example.test/reset-password.html#token=${hash}`,
    runScripts: 'outside-only'
  });
  const { window } = dom;
  window.fetch = async (url, options = {}) => {
    if (url === '/api/csrf') return response({ csrfToken: 'test-token' });
    if (intercept) return intercept(url, options);
    return response({ ok: true });
  };
  window.document.getElementById('reset-form').reportValidity = () => true;
  window.eval(script);
  return window;
}

async function waitFor(predicate) {
  const deadline = Date.now() + 1000;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error('Timed out waiting for the reset page');
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

test('reset form cannot submit credentials as a GET query string', () => {
  const form = new JSDOM(html).window.document.getElementById('reset-form');
  assert.equal(form.getAttribute('method'), 'post');
  assert.equal(form.getAttribute('action'), '/reset-password.html');
  assert.equal(form.querySelector('.reset-submit').disabled, true);
});

test('reset page enables the form only for a valid token', () => {
  const valid = createPage(token);
  assert.equal(valid.document.querySelector('.reset-submit').disabled, false);
  assert.equal(valid.document.getElementById('reset-form').hidden, false);

  const invalid = createPage('short');
  assert.equal(invalid.document.querySelector('.reset-submit').disabled, true);
  assert.equal(invalid.document.getElementById('reset-form').hidden, true);
  assert.equal(invalid.document.getElementById('reset-invalid').hidden, false);
});

test('reset page clears password fields after a successful update', async () => {
  const window = createPage(token);
  const form = window.document.getElementById('reset-form');
  const password = window.document.getElementById('reset-password');
  const confirm = window.document.getElementById('reset-confirm');
  password.value = 'A sufficiently long password!';
  confirm.value = 'A sufficiently long password!';
  form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await waitFor(() => window.document.getElementById('reset-success').hidden === false);
  assert.equal(password.value, '');
  assert.equal(confirm.value, '');
  assert.equal(window.document.querySelector('.reset-submit').disabled, true);
  assert.equal(window.location.hash, '');
});
