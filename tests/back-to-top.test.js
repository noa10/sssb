const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const publicDir = path.join(__dirname, '..', 'public');
const script = fs.readFileSync(path.join(publicDir, 'assets/js/back-to-top.js'), 'utf8');

function mount(file) {
  const html = fs.readFileSync(path.join(publicDir, file), 'utf8');
  assert.match(html, /back-to-top\.js\?v=20261225-back-to-top/);
  assert.match(html, /styles\.css\?v=20261225-back-to-top/);
  const dom = new JSDOM(html, { url: `https://example.test/${file}`, runScripts: 'outside-only' });
  const { window } = dom;
  window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
  window.requestAnimationFrame = (callback) => { callback(); return 1; };
  const state = { scrollTarget: null };
  window.scrollTo = (options) => { state.scrollTarget = options; };
  window.eval(script);
  return { window, state };
}

test('back-to-top button is wired on every public HTML page and works when scrolling', async (t) => {
  const pages = fs.readdirSync(publicDir).filter((file) => file.endsWith('.html'));
  assert.ok(pages.length >= 17);
  for (const file of pages) {
    const html = fs.readFileSync(path.join(publicDir, file), 'utf8');
    assert.equal((html.match(/back-to-top\.js\?v=20261225-back-to-top/g) || []).length, 1, file);
    assert.equal((html.match(/styles\.css\?v=20261225-back-to-top/g) || []).length, 1, file);
  }

  const { window, state } = mount('index.html');
  t.after(() => window.close());
  const button = window.document.querySelector('button.back-to-top');
  assert.ok(button);
  assert.equal(button.getAttribute('aria-label'), 'Back to top');
  assert.equal(button.hidden, true);

  Object.defineProperty(window, 'pageYOffset', { configurable: true, value: 900 });
  window.dispatchEvent(new window.Event('scroll'));
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(button.hidden, false);

  button.click();
  assert.equal(state.scrollTarget?.top, 0);
  assert.ok(['smooth', 'auto'].includes(state.scrollTarget?.behavior));

  const panel = window.document.createElement('div');
  panel.className = 'chat-panel';
  window.document.body.appendChild(panel);
  Object.defineProperty(window, 'pageYOffset', { configurable: true, value: 1200 });
  window.dispatchEvent(new window.Event('scroll'));
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(button.hidden, true);
  panel.remove();
  window.dispatchEvent(new window.Event('scroll'));
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(button.hidden, false);
});
