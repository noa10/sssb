const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const publicDir = path.join(__dirname, '..', 'public');
const siteScript = fs.readFileSync(path.join(publicDir, 'assets/js/site.js'), 'utf8');
const catalogueScript = fs.readFileSync(path.join(publicDir, 'assets/js/catalogue.js'), 'utf8');
const customer = { name: 'Test Customer', email: 'test@example.test', phone: '0123456789', company: 'Example' };
const previousId = '11111111-1111-4111-8111-111111111111';
const welcome = { id: '1', role: 'assistant', content: 'Welcome', status: 'answered' };
const jfdHtml = fs.readFileSync(path.join(publicDir, 'jfd.html'), 'utf8');

function clickProduct(chat, selector = '#shadow .product-detail-actions a') {
  const event = new chat.window.MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
  assert.equal(chat.find(selector).dispatchEvent(event), false);
}

function response(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(body), json: async () => body };
}

async function waitFor(predicate) {
  const deadline = Date.now() + 2000;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error('Timed out waiting for the chat UI');
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

function createChat(url = 'https://example.test/contact.html?company=jfd&product=shadow', options = {}) {
  const dom = new JSDOM(options.html || '<!doctype html><html><head></head><body data-page="contact"><input id="outside-chat"></body></html>', {
    url,
    runScripts: 'outside-only'
  });
  const { window } = dom;
  const state = options.state || { conversation: { id: previousId }, messages: [welcome], failNextCurrent: false };
  state.requests ||= [];
  for (const [key, value] of Object.entries(options.storage || {})) window.sessionStorage.setItem(key, value);
  if (options.focusOutside) window.document.querySelector('#outside-chat').focus();
  if (options.scrollHeight) {
    Object.defineProperty(window.HTMLElement.prototype, 'scrollHeight', { configurable: true, get() { return options.scrollHeight; } });
  }
  if (options.storageBlocked) {
    Object.defineProperty(window, 'sessionStorage', { get() { throw new Error('Storage blocked'); } });
  }
  window.matchMedia = () => ({ matches: true, addListener() {}, removeListener() {} });
  window.fetch = async (url, requestOptions = {}) => {
    state.requests.push({ url, method: requestOptions.method || 'GET' });
    if (options.intercept) {
      const intercepted = options.intercept(url, requestOptions);
      if (intercepted !== undefined) return intercepted;
    }
    if (url === '/api/public/config') return response({});
    if (url === '/api/csrf') return response({ csrfToken: 'test-token' });
    if (url === '/api/customer/conversations') {
      const activeConversation = state.conversation ? [{
        id: state.conversation.id, active: true, createdAt: new Date().toISOString(),
        lastMessage: state.messages.at(-1)?.content || null, lastRole: 'assistant'
      }] : [];
      return response({ conversations: [...activeConversation, ...(state.archived || [])] });
    }
    if (url.startsWith('/api/customer/conversations/')) {
      const id = decodeURIComponent(url.slice('/api/customer/conversations/'.length));
      const archived = (state.archived || []).find((item) => item.id === id);
      return archived ? response(archived) : response({ error: 'Not found' }, 404);
    }
    if (url === '/api/chat/current') {
      if (state.failNextCurrent) {
        state.failNextCurrent = false;
        return response({ error: 'Unavailable' }, 503);
      }
      if (state.signedIn === false) return response({ active: false, customer: null });
      return state.conversation
        ? response({ active: true, customer, conversation: state.conversation, messages: state.messages })
        : response({ active: false, customer });
    }
    if (url === '/api/chat/start') {
      const payload = JSON.parse(requestOptions.body);
      assert.equal(payload.previousConversationId, previousId);
      state.conversation = { id: payload.requestId };
      state.messages = [welcome, { id: '2', role: 'user', content: payload.message, status: 'failed' }];
      state.failNextCurrent = true;
      return response({ saved: true, error: 'Your message was saved, but the assistant could not respond.' }, 503);
    }
    throw new Error(`Unexpected request: ${url}`);
  };
  window.eval(siteScript);
  return { dom, window, state, find: (selector) => window.document.querySelector(selector) };
}

function savedStorage(chat) {
  return Object.fromEntries(Object.keys(chat.window.sessionStorage).map((key) => [key, chat.window.sessionStorage.getItem(key)]));
}

async function openChat(chat) {
  chat.find('.chat-launcher').click();
  await waitFor(() => !chat.find('.chat-archive-ask').disabled && chat.find('.chat-archive-list button'));
}

test('a product enquiry opens the existing chat on the same page without sending', async (t) => {
  const chat = createChat('https://example.test/jfd.html', { html: jfdHtml });
  t.after(() => chat.dom.window.close());
  clickProduct(chat);
  await waitFor(() => chat.find('#sssb-chat-message').value === 'I would like to enquire about JFD (Military) Shadow.');
  assert.equal(chat.window.location.pathname, '/jfd.html');
  assert.equal(chat.find('.chat-panel').hidden, false);
  assert.equal(chat.find('.chat-conversation').hidden, false);
  assert.match(chat.find('.chat-messages').textContent, /Welcome/);
  assert.equal(chat.state.conversation.id, previousId);
  assert.equal(chat.state.requests.some((request) => request.method === 'POST'), false);
});

test('product enquiries preserve existing active and new-chat drafts', async (t) => {
  const chat = createChat('https://example.test/jfd.html', { html: jfdHtml });
  t.after(() => chat.dom.window.close());
  await openChat(chat);
  chat.find('.chat-archive-list button').click();
  const input = chat.find('#sssb-chat-message');
  input.value = 'My existing question';
  clickProduct(chat);
  assert.equal(input.value, 'My existing question\n\nI would like to enquire about JFD (Military) Shadow.');
  clickProduct(chat);
  assert.equal(input.value, 'My existing question\n\nI would like to enquire about JFD (Military) Shadow.');

  chat.find('.chat-conversation-back').click();
  await waitFor(() => chat.find('.chat-archive-list button'));
  chat.find('.chat-archive-ask').click();
  input.value = 'My new-chat draft';
  clickProduct(chat, '#enforcer .product-detail-actions a');
  assert.equal(input.value, 'My new-chat draft\n\nI would like to enquire about JFD (Military) Enforcer.');
  assert.equal(chat.state.requests.some((request) => request.method === 'POST'), false);
});

test('an unsigned visitor sees a prefilled welcome without creating a chat', async (t) => {
  const state = { conversation: null, messages: [], signedIn: false };
  const chat = createChat('https://example.test/jfd.html', { html: jfdHtml, state });
  t.after(() => chat.dom.window.close());
  clickProduct(chat);
  await waitFor(() => chat.find('#sssb-chat-message').value.includes('JFD (Military) Shadow'));
  assert.equal(chat.find('.chat-conversation').hidden, false);
  assert.match(chat.find('.chat-messages').textContent, /Hello! I’m Haji/);
  assert.equal(state.requests.some((request) => request.method === 'POST'), false);
});

test('dynamically published products open their own prefilled enquiry', async (t) => {
  const catalogue = {
    companies: [{ key: 'jfd', name: 'JFD (Military)', url: 'jfd.html', productCount: 1, products: [{
      key: 'new-product', name: 'New Product', type: 'Equipment', summary: 'Published product', specs: [], features: [],
      enquiryUrl: '/contact.html?company=jfd&product=new-product#enquiry'
    }] }],
    categories: [], totals: { categories: 0, companies: 1, products: 1 }
  };
  const chat = createChat('https://example.test/jfd.html', {
    html: jfdHtml, intercept: (url) => url === '/api/catalogue' ? response(catalogue) : undefined
  });
  t.after(() => chat.dom.window.close());
  chat.window.eval(catalogueScript);
  await waitFor(() => chat.find('#new-product .product-detail-actions a'));
  clickProduct(chat, '#new-product .product-detail-actions a');
  await waitFor(() => chat.find('#sssb-chat-message').value === 'I would like to enquire about JFD (Military) New Product.');
  assert.equal(chat.window.location.pathname, '/jfd.html');
  assert.equal(chat.state.requests.some((request) => request.method === 'POST'), false);
});

test('a product enquiry waits for the current chat and uses the latest selection', async (t) => {
  let finishCurrent;
  const current = new Promise((resolve) => { finishCurrent = resolve; });
  const chat = createChat('https://example.test/jfd.html', {
    html: jfdHtml, intercept: (url) => url === '/api/chat/current' ? current : undefined
  });
  t.after(() => chat.dom.window.close());
  clickProduct(chat);
  clickProduct(chat, '#enforcer .product-detail-actions a');
  finishCurrent(response({ active: true, customer, conversation: { id: previousId }, messages: [welcome] }));
  await waitFor(() => chat.find('#sssb-chat-message').value.includes('JFD (Military) Enforcer'));
  assert.equal(chat.find('#sssb-chat-message').value, 'I would like to enquire about JFD (Military) Enforcer.');
  assert.equal(chat.state.requests.some((request) => request.method === 'POST'), false);
});

test('closing a product enquiry while the chat loads cancels opening it later', async (t) => {
  let finishCurrent;
  const current = new Promise((resolve) => { finishCurrent = resolve; });
  const chat = createChat('https://example.test/jfd.html', {
    html: jfdHtml, intercept: (url) => url === '/api/chat/current' ? current : undefined
  });
  t.after(() => chat.dom.window.close());
  clickProduct(chat);
  chat.find('.chat-archive-close').click();
  finishCurrent(response({ active: true, customer, conversation: { id: previousId }, messages: [welcome] }));
  await waitFor(() => !chat.find('.chat-archive-ask').disabled);
  assert.equal(chat.find('.chat-panel').hidden, true);
  assert.equal(chat.find('#sssb-chat-message').value, '');
});

test('a product enquiry is restored after retrying a failed chat load', async (t) => {
  const state = { conversation: { id: previousId }, messages: [welcome], failNextCurrent: true };
  const chat = createChat('https://example.test/jfd.html', { html: jfdHtml, state });
  t.after(() => chat.dom.window.close());
  clickProduct(chat);
  await waitFor(() => !chat.find('.chat-refresh').hidden && !chat.find('.chat-refresh').disabled);
  chat.find('.chat-refresh').click();
  await waitFor(() => chat.find('#sssb-chat-message').value.includes('JFD (Military) Shadow'));
  assert.equal(chat.find('.chat-conversation').hidden, false);
});

test('quotation requests retain the product selected by an enquiry', async (t) => {
  const catalogue = { companies: [{ key: 'jfd', name: 'JFD (Military)', products: [{ key: 'shadow', name: 'Shadow' }] }] };
  const chat = createChat('https://example.test/jfd.html', {
    html: jfdHtml, intercept: (url) => url === '/api/catalogue' ? response(catalogue) : undefined
  });
  t.after(() => chat.dom.window.close());
  clickProduct(chat);
  await waitFor(() => chat.find('#sssb-chat-message').value.includes('JFD (Military) Shadow'));
  chat.find('.chat-quotation-open').click();
  await waitFor(() => chat.find('#sssb-quotation-product').value === 'jfd/shadow');
  assert.equal(chat.state.requests.some((request) => request.method === 'POST'), false);
});

test('an enquiry does not preselect its product for an unrelated conversation', async (t) => {
  const catalogue = { companies: [{ key: 'jfd', name: 'JFD (Military)', products: [
    { key: 'shadow', name: 'Shadow' }, { key: 'enforcer', name: 'Enforcer' }
  ] }] };
  const state = { conversation: { id: previousId }, messages: [welcome] };
  const chat = createChat('https://example.test/jfd.html', {
    html: jfdHtml, state, intercept: (url) => url === '/api/catalogue' ? response(catalogue) : undefined
  });
  t.after(() => chat.dom.window.close());
  clickProduct(chat);
  await waitFor(() => chat.find('#sssb-chat-message').value.includes('JFD (Military) Shadow'));
  state.conversation = { id: '22222222-2222-4222-8222-222222222222' };
  state.messages = [welcome, { id: '2', role: 'assistant', content: 'Enforcer details', status: 'answered', products: [{ name: 'JFD (Military) Enforcer' }] }];
  chat.window.dispatchEvent(new chat.window.PageTransitionEvent('pageshow', { persisted: true }));
  await waitFor(() => chat.find('.chat-messages').textContent.includes('Enforcer details'));
  chat.find('.chat-quotation-open').click();
  await waitFor(() => !chat.find('#sssb-quotation-product').disabled);
  assert.equal(chat.find('#sssb-quotation-product').value, 'jfd/enforcer');
});

test('an enquiry product is cleared when the signed-in account changes', async (t) => {
  const catalogue = { companies: [{ key: 'jfd', name: 'JFD (Military)', products: [
    { key: 'shadow', name: 'Shadow' }, { key: 'enforcer', name: 'Enforcer' }
  ] }] };
  const state = { conversation: { id: previousId }, messages: [welcome], customer };
  const chat = createChat('https://example.test/jfd.html', {
    html: jfdHtml, state, intercept: (url) => {
      if (url === '/api/catalogue') return response(catalogue);
      if (url === '/api/chat/current') return response({ active: true, customer: state.customer, conversation: state.conversation, messages: state.messages });
    }
  });
  t.after(() => chat.dom.window.close());
  clickProduct(chat);
  await waitFor(() => chat.find('#sssb-chat-message').value.includes('JFD (Military) Shadow'));
  state.customer = { ...customer, email: 'other@example.test' };
  state.messages = [welcome, { id: '2', role: 'assistant', content: 'Enforcer details', status: 'answered', products: [{ name: 'JFD (Military) Enforcer' }] }];
  chat.window.dispatchEvent(new chat.window.PageTransitionEvent('pageshow', { persisted: true }));
  await waitFor(() => chat.find('.chat-messages').textContent.includes('Enforcer details'));
  chat.find('.chat-quotation-open').click();
  await waitFor(() => !chat.find('#sssb-quotation-product').disabled);
  assert.equal(chat.find('#sssb-quotation-product').value, 'jfd/enforcer');
});

for (const published of [true, false]) {
  test(`a newer enquiry ${published ? 'selects the product after a catalogue refresh' : 'asks for a selection when the product is unavailable'}`, async (t) => {
    const catalogue = { companies: [{ key: 'jfd', name: 'JFD (Military)', products: [{ key: 'shadow', name: 'Shadow' }] }] };
    const chat = createChat('https://example.test/jfd.html', {
      html: jfdHtml, intercept: (url) => url === '/api/catalogue' ? response(catalogue) : undefined
    });
    t.after(() => chat.dom.window.close());
    clickProduct(chat);
    await waitFor(() => chat.find('#sssb-chat-message').value.includes('JFD (Military) Shadow'));
    chat.find('.chat-quotation-open').click();
    await waitFor(() => chat.find('#sssb-quotation-product').value === 'jfd/shadow');
    chat.find('.chat-quotation-actions .chat-quotation-back').click();
    if (published) catalogue.companies[0].products.push({ key: 'enforcer', name: 'Enforcer' });
    clickProduct(chat, '#enforcer .product-detail-actions a');
    chat.find('.chat-quotation-open').click();
    await waitFor(() => !chat.find('#sssb-quotation-product').disabled);
    assert.equal(chat.find('#sssb-quotation-product').value, published ? 'jfd/enforcer' : '');
    if (!published) assert.match(chat.find('.chat-quotation-catalogue-status').textContent, /select|choose/i);
    const select = chat.find('#sssb-quotation-product');
    select.value = 'other';
    select.dispatchEvent(new chat.window.Event('change', { bubbles: true }));
    chat.find('.chat-quotation-actions .chat-quotation-back').click();
    chat.find('.chat-quotation-open').click();
    await waitFor(() => !select.disabled);
    assert.equal(select.value, 'other');
  });
}

test('an enquiry product follows its draft into the saved conversation', async (t) => {
  const catalogue = { companies: [{ key: 'jfd', name: 'JFD (Military)', products: [{ key: 'shadow', name: 'Shadow' }] }] };
  const state = { conversation: { id: previousId }, messages: [welcome] };
  const chat = createChat('https://example.test/jfd.html', {
    html: jfdHtml, state, intercept: (url, requestOptions) => {
      if (url === '/api/catalogue') return response(catalogue);
      if (url === '/api/chat/start') {
        const payload = JSON.parse(requestOptions.body);
        state.conversation = { id: payload.requestId };
        state.messages = [welcome, { id: '2', role: 'user', content: payload.message, status: 'answered' }];
        return response({ ok: true, status: 'answered' });
      }
    }
  });
  t.after(() => chat.dom.window.close());
  await openChat(chat);
  chat.find('.chat-archive-ask').click();
  clickProduct(chat);
  assert.match(chat.find('#sssb-chat-message').value, /JFD \(Military\) Shadow/);
  chat.find('.chat-message-form').dispatchEvent(new chat.window.Event('submit', { bubbles: true, cancelable: true }));
  await waitFor(() => !chat.find('.chat-quotation-open').disabled && chat.find('.chat-messages').textContent.includes('JFD (Military) Shadow'));
  chat.find('.chat-quotation-open').click();
  await waitFor(() => !chat.find('#sssb-quotation-product').disabled);
  assert.equal(chat.find('#sssb-quotation-product').value, 'jfd/shadow');
});

test('enquiry products remain separate when switching between an active chat and a draft', async (t) => {
  const catalogue = { companies: [{ key: 'jfd', name: 'JFD (Military)', products: [
    { key: 'shadow', name: 'Shadow' }, { key: 'enforcer', name: 'Enforcer' }
  ] }] };
  const state = { conversation: { id: previousId }, messages: [welcome] };
  const chat = createChat('https://example.test/jfd.html', {
    html: jfdHtml, state, intercept: (url, requestOptions) => {
      if (url === '/api/catalogue') return response(catalogue);
      if (url === '/api/chat/start') {
        const payload = JSON.parse(requestOptions.body);
        state.conversation = { id: payload.requestId };
        state.messages = [welcome, { id: '2', role: 'user', content: payload.message, status: 'answered' }];
        return response({ ok: true, status: 'answered' });
      }
    }
  });
  t.after(() => chat.dom.window.close());
  clickProduct(chat);
  await waitFor(() => chat.find('#sssb-chat-message').value.includes('JFD (Military) Shadow'));
  chat.find('.chat-quotation-open').click();
  await waitFor(() => chat.find('#sssb-quotation-product').value === 'jfd/shadow');
  chat.find('.chat-quotation-actions .chat-quotation-back').click();
  chat.find('.chat-conversation-back').click();
  await waitFor(() => chat.find('.chat-archive-list button'));
  chat.find('.chat-archive-ask').click();
  clickProduct(chat, '#enforcer .product-detail-actions a');
  chat.find('.chat-conversation-back').click();
  await waitFor(() => chat.find('.chat-archive-list button'));
  chat.find('.chat-archive-list button').click();
  chat.find('.chat-quotation-open').click();
  await waitFor(() => !chat.find('#sssb-quotation-product').disabled);
  assert.equal(chat.find('#sssb-quotation-product').value, 'jfd/shadow');
  chat.find('.chat-quotation-actions .chat-quotation-back').click();
  chat.find('.chat-conversation-back').click();
  await waitFor(() => chat.find('.chat-archive-list button'));
  chat.find('.chat-archive-ask').click();
  chat.find('.chat-message-form').dispatchEvent(new chat.window.Event('submit', { bubbles: true, cancelable: true }));
  await waitFor(() => !chat.find('.chat-quotation-open').disabled && chat.find('.chat-messages').textContent.includes('JFD (Military) Enforcer'));
  chat.find('.chat-quotation-open').click();
  await waitFor(() => !chat.find('#sssb-quotation-product').disabled);
  assert.equal(chat.find('#sssb-quotation-product').value, 'jfd/enforcer');
});

test('an unsigned enquiry retains its product through sign-in and chat creation', async (t) => {
  const catalogue = { companies: [{ key: 'jfd', name: 'JFD (Military)', products: [{ key: 'shadow', name: 'Shadow' }] }] };
  const state = { conversation: null, messages: [], signedIn: false };
  const chat = createChat('https://example.test/jfd.html', {
    html: jfdHtml, state, intercept: (url, requestOptions) => {
      if (url === '/api/catalogue') return response(catalogue);
      if (url === '/api/customer/login') {
        state.signedIn = true;
        return response({ authenticated: true, customer });
      }
      if (url === '/api/chat/start') {
        const payload = JSON.parse(requestOptions.body);
        assert.equal(payload.previousConversationId, null);
        state.conversation = { id: payload.requestId };
        state.messages = [welcome, { id: '2', role: 'user', content: payload.message, status: 'answered' }];
        return response({ ok: true, status: 'answered' });
      }
    }
  });
  t.after(() => chat.dom.window.close());
  clickProduct(chat);
  await waitFor(() => chat.find('#sssb-chat-message').value.includes('JFD (Military) Shadow'));
  chat.find('.chat-message-form').dispatchEvent(new chat.window.Event('submit', { bubbles: true, cancelable: true }));
  chat.find('.chat-account-login').click();
  chat.find('#sssb-account-email').value = customer.email;
  chat.find('#sssb-account-password').value = 'test-password';
  chat.find('.chat-account-form').dispatchEvent(new chat.window.Event('submit', { bubbles: true, cancelable: true }));
  await waitFor(() => state.conversation && !chat.find('.chat-quotation-open').disabled);
  chat.find('.chat-quotation-open').click();
  await waitFor(() => !chat.find('#sssb-quotation-product').disabled);
  assert.equal(chat.find('#sssb-quotation-product').value, 'jfd/shadow');
});

test('forgot password mode sends a recovery request and returns to sign-in', async (t) => {
  const state = { signedIn: false, conversation: null, messages: [] };
  let forgotPayload = null;
  const message = 'If an account exists for that email, a password reset link has been sent. Check your inbox and spam folder.';
  const chat = createChat('https://example.test/contact.html', {
    state,
    intercept: (url, requestOptions) => {
      if (url === '/api/customer/password/forgot') {
        forgotPayload = JSON.parse(requestOptions.body);
        return response({ ok: true, message });
      }
    }
  });
  t.after(() => chat.dom.window.close());

  chat.find('.chat-launcher').click();
  await waitFor(() => !chat.find('[data-chat-tab="account"]').disabled);
  chat.find('[data-chat-tab="account"]').click();
  await waitFor(() => !chat.find('.chat-account-login').disabled);
  chat.find('.chat-account-login').click();
  assert.equal(chat.find('.chat-account-forgot').hidden, false);
  chat.find('.chat-account-forgot').click();

  assert.equal(chat.find('.chat-account-heading').textContent, 'Reset your password');
  assert.equal(chat.find('.chat-account-submit').textContent, 'Send reset link');
  assert.equal(chat.find('#sssb-account-password').closest('label').hidden, true);
  assert.equal(chat.find('.chat-account-confirm-label').hidden, true);
  chat.find('#sssb-account-email').value = ' Test@Example.com ';
  chat.find('.chat-account-form').dispatchEvent(new chat.window.Event('submit', { bubbles: true, cancelable: true }));

  await waitFor(() => forgotPayload && chat.find('.chat-account-heading').textContent === 'Sign in');
  assert.deepEqual(forgotPayload, { email: 'Test@Example.com' });
  assert.equal(chat.find('.chat-status').hidden, false);
  assert.equal(chat.find('.chat-status').textContent, message);
  assert.equal(chat.state.requests.some((request) => request.url === '/api/customer/login' && request.method === 'POST'), false);
});

test('signing out clears contact-page enquiry context before another account signs in', async (t) => {
  const catalogue = { companies: [{ key: 'jfd', name: 'JFD (Military)', products: [
    { key: 'shadow', name: 'Shadow' }, { key: 'enforcer', name: 'Enforcer' }
  ] }] };
  const state = { signedIn: true, customer, conversation: { id: previousId }, messages: [welcome] };
  const chat = createChat('https://example.test/contact.html?company=jfd&product=shadow', {
    state, intercept: (url) => {
      if (url === '/api/catalogue') return response(catalogue);
      if (url === '/api/chat/current') return state.signedIn
        ? response({ active: true, customer: state.customer, conversation: state.conversation, messages: state.messages })
        : response({ active: false, customer: null });
      if (url === '/api/customer/logout') {
        state.signedIn = false;
        return response({ ok: true });
      }
      if (url === '/api/customer/login') {
        state.signedIn = true;
        state.customer = { ...customer, email: 'other@example.test' };
        state.conversation = { id: '22222222-2222-4222-8222-222222222222' };
        state.messages = [welcome, { id: '2', role: 'assistant', content: 'Enforcer details', status: 'answered', products: [{ name: 'JFD (Military) Enforcer' }] }];
        return response({ authenticated: true, customer: state.customer });
      }
    }
  });
  t.after(() => chat.dom.window.close());
  await openChat(chat);
  assert.match(chat.find('#sssb-chat-message').value, /JFD \(Military\) Shadow/);
  chat.find('[data-chat-tab="account"]').click();
  chat.find('.chat-account-logout').click();
  await waitFor(() => !chat.find('.chat-account-login').hidden && !chat.find('.chat-account-login').disabled);
  chat.find('.chat-account-login').click();
  chat.find('#sssb-account-email').value = 'other@example.test';
  chat.find('#sssb-account-password').value = 'test-password';
  chat.find('.chat-account-form').dispatchEvent(new chat.window.Event('submit', { bubbles: true, cancelable: true }));
  await waitFor(() => chat.find('.chat-account-email').textContent === 'other@example.test' && !chat.find('[data-chat-tab="messages"]').disabled);
  chat.find('[data-chat-tab="messages"]').click();
  await waitFor(() => chat.find('.chat-archive-list button'));
  chat.find('.chat-archive-list button').click();
  chat.find('.chat-quotation-open').click();
  await waitFor(() => !chat.find('#sssb-quotation-product').disabled);
  assert.equal(chat.find('#sssb-quotation-product').value, 'jfd/enforcer');
});

test('a contact-page enquiry does not preselect its product in a later unrelated chat', async (t) => {
  const catalogue = { companies: [{ key: 'jfd', name: 'JFD (Military)', products: [
    { key: 'shadow', name: 'Shadow' }, { key: 'enforcer', name: 'Enforcer' }
  ] }] };
  const state = { conversation: { id: previousId }, messages: [welcome] };
  const chat = createChat('https://example.test/contact.html?company=jfd&product=shadow', {
    state, intercept: (url) => url === '/api/catalogue' ? response(catalogue) : undefined
  });
  t.after(() => chat.dom.window.close());
  await openChat(chat);
  assert.match(chat.find('#sssb-chat-message').value, /JFD \(Military\) Shadow/);
  state.conversation = { id: '22222222-2222-4222-8222-222222222222' };
  state.messages = [welcome, { id: '2', role: 'assistant', content: 'Enforcer details', status: 'answered', products: [{ name: 'JFD (Military) Enforcer' }] }];
  chat.window.dispatchEvent(new chat.window.PageTransitionEvent('pageshow', { persisted: true }));
  await waitFor(() => chat.find('.chat-messages').textContent.includes('Enforcer details'));
  chat.find('.chat-quotation-open').click();
  await waitFor(() => !chat.find('#sssb-quotation-product').disabled);
  assert.equal(chat.find('#sssb-quotation-product').value, 'jfd/enforcer');
});

test('a late contact-page catalogue response cannot restore context in an unrelated chat', async (t) => {
  const catalogue = { companies: [
    { key: 'example', name: 'Example', products: [{ key: 'new', name: 'New Product' }] },
    { key: 'jfd', name: 'JFD (Military)', products: [{ key: 'enforcer', name: 'Enforcer' }] }
  ] };
  const state = { conversation: { id: previousId }, messages: [welcome] };
  const chat = createChat('https://example.test/contact.html?company=example&product=new', {
    state, intercept: (url) => url === '/api/catalogue' ? response(catalogue) : undefined
  });
  t.after(() => chat.dom.window.close());
  await openChat(chat);
  assert.equal(chat.find('#sssb-chat-message').value, '');
  state.conversation = { id: '22222222-2222-4222-8222-222222222222' };
  state.messages = [welcome, { id: '2', role: 'assistant', content: 'Enforcer details', status: 'answered', products: [{ name: 'JFD (Military) Enforcer' }] }];
  chat.window.dispatchEvent(new chat.window.PageTransitionEvent('pageshow', { persisted: true }));
  await waitFor(() => chat.find('.chat-messages').textContent.includes('Enforcer details'));
  chat.window.document.dispatchEvent(new chat.window.CustomEvent('sssb:catalogue', { detail: catalogue }));
  assert.equal(chat.find('#sssb-chat-message').value, '');
  chat.find('.chat-quotation-open').click();
  await waitFor(() => !chat.find('#sssb-quotation-product').disabled);
  assert.equal(chat.find('#sssb-quotation-product').value, 'jfd/enforcer');
});

test('a catalogue update does not restore contact context a visitor cleared', async (t) => {
  const chat = createChat();
  t.after(() => chat.dom.window.close());
  await openChat(chat);
  const input = chat.find('#sssb-chat-message');
  input.value = '';
  input.dispatchEvent(new chat.window.Event('input', { bubbles: true }));
  chat.window.document.dispatchEvent(new chat.window.CustomEvent('sssb:catalogue', { detail: {
    companies: [{ key: 'jfd', name: 'JFD (Military)', products: [{ key: 'shadow', name: 'Shadow' }] }]
  } }));
  assert.equal(input.value, '');
});

test('a product enquiry remains available in a new chat while both drafts are preserved', async (t) => {
  const chat = createChat();
  t.after(() => chat.dom.window.close());
  await openChat(chat);
  const input = chat.find('#sssb-chat-message');
  assert.equal(input.value, 'I would like to enquire about JFD (Military) Shadow.');

  chat.find('.chat-archive-ask').click();
  assert.equal(input.value, 'I would like to enquire about JFD (Military) Shadow.');
  input.value = 'Draft for the new chat';
  chat.find('.chat-conversation-back').click();
  await waitFor(() => chat.find('.chat-archive-list button'));
  chat.find('.chat-archive-list button').click();
  assert.equal(input.value, 'I would like to enquire about JFD (Military) Shadow.');
  input.value = 'Draft for the existing chat';
  chat.find('.chat-conversation-back').click();
  chat.find('.chat-archive-ask').click();
  assert.equal(input.value, 'Draft for the new chat');
  input.value = '';
  chat.find('.chat-conversation-back').click();
  chat.find('.chat-archive-ask').click();
  assert.equal(input.value, '');
});

test('a new-chat draft receives a product added by a later catalogue response', async (t) => {
  const chat = createChat('https://example.test/contact.html?company=example&product=new');
  t.after(() => chat.dom.window.close());
  await openChat(chat);
  chat.find('.chat-archive-ask').click();
  const input = chat.find('#sssb-chat-message');
  assert.equal(input.value, '');
  chat.window.document.dispatchEvent(new chat.window.CustomEvent('sssb:catalogue', { detail: {
    companies: [{ key: 'example', name: 'Example', products: [{ key: 'new', name: 'New Product' }] }]
  } }));
  assert.equal(input.value, 'I would like to enquire about Example New Product.');
  chat.find('.chat-conversation-back').click();
  chat.find('.chat-archive-ask').click();
  assert.equal(input.value, 'I would like to enquire about Example New Product.');
});

test('direct chamber enquiry links retain the product when the catalogue API is unavailable', async (t) => {
  for (const model of ['TC650', 'TC1000', 'TC1150']) {
    for (const signedIn of [true, false]) {
      const slug = `${model.toLowerCase()}-transport-chamber`;
      const state = { conversation: signedIn ? { id: previousId } : null, messages: signedIn ? [welcome] : [], signedIn };
      const chat = createChat(`https://example.test/contact.html?company=jfd&product=${slug}#enquiry`, {
        state, intercept: (url) => url === '/api/catalogue' ? response({ error: 'Unavailable' }, 503) : undefined
      });
      t.after(() => chat.dom.window.close());
      chat.window.eval(catalogueScript);
      await waitFor(() => !chat.find('.chat-archive-ask').disabled);
      chat.find('.chat-archive-ask').click();
      assert.equal(chat.find('#sssb-chat-message').value, `I would like to enquire about JFD (Military) ${model} Transport Chamber.`);
      assert.equal(state.requests.some((request) => request.url === '/api/catalogue'), true);
      assert.equal(state.requests.some((request) => request.method === 'POST'), false);
    }
  }
});

test('a saved first message is restored after the immediate reload fails', async (t) => {
  const chat = createChat();
  t.after(() => chat.dom.window.close());
  await openChat(chat);
  chat.find('.chat-archive-ask').click();
  const input = chat.find('#sssb-chat-message');
  input.value = 'A saved first question';
  chat.find('.chat-message-form').dispatchEvent(new chat.window.Event('submit', { bubbles: true, cancelable: true }));
  await waitFor(() => !chat.find('.chat-refresh').hidden && !chat.find('.chat-refresh').disabled);
  assert.equal(input.value, 'A saved first question');
  assert.match(chat.find('.chat-status').textContent, /message was saved/i);

  chat.find('.chat-refresh').click();
  await waitFor(() => chat.find('.chat-messages .chat-message--user .chat-message-status'));
  const message = chat.find('.chat-messages .chat-message--user');
  assert.match(message.textContent, /A saved first question/);
  assert.match(message.textContent, /saved, but the AI response is unavailable/i);
  assert.equal(input.value, '');
  assert.equal(input.disabled, false);
});

test('open chat restores the latest active message after reload and page navigation', async (t) => {
  const first = createChat();
  t.after(() => first.dom.window.close());
  first.state.messages.push({ id: '2', role: 'assistant', content: 'The latest answer', status: 'answered' });
  await openChat(first);
  assert.deepEqual(savedStorage(first), { 'sssb-chat-open': '1' });

  for (const url of ['https://example.test/contact.html', 'https://example.test/about.html']) {
    const chat = createChat(url, { state: first.state, storage: savedStorage(first), focusOutside: true, scrollHeight: 900 });
    t.after(() => chat.dom.window.close());
    await waitFor(() => !chat.find('.chat-conversation').hidden && chat.find('.chat-messages').textContent.includes('The latest answer'));
    assert.equal(chat.find('.chat-panel').hidden, false);
    assert.equal(chat.find('.chat-history').scrollTop, 900);
    assert.equal(chat.window.document.activeElement.id, 'outside-chat');
  }
  assert.equal(first.state.requests.some((request) => request.method === 'POST'), false);

  first.find('.chat-archive-close').click();
  const closed = createChat('https://example.test/about.html', { state: first.state, storage: savedStorage(first) });
  t.after(() => closed.dom.window.close());
  assert.equal(closed.find('.chat-panel').hidden, true);
  assert.deepEqual(savedStorage(closed), { 'sssb-chat-open': '0' });
});

test('restores the latest available archived transcript when there is no active chat', async (t) => {
  const state = {
    conversation: null,
    messages: [],
    archived: [
      { id: 'expired', createdAt: '2026-01-01T00:00:00Z', lastMessage: 'Expired', messagesExpired: true, messages: [] },
      { id: 'available', createdAt: '2026-01-01T00:00:00Z', lastMessage: 'Last archived answer', messagesExpired: false,
        messages: [welcome, { id: '2', role: 'assistant', content: 'Last archived answer' }] }
    ]
  };
  const chat = createChat('https://example.test/about.html', {
    state, storage: { 'sssb-chat-open': '1' }, focusOutside: true, scrollHeight: 800
  });
  t.after(() => chat.dom.window.close());
  await waitFor(() => chat.find('.chat-archive-messages').textContent.includes('Last archived answer'));
  assert.equal(chat.find('.chat-archive-transcript').hidden, false);
  assert.equal(chat.find('.chat-archive-transcript').scrollTop, 800);
  assert.equal(chat.window.document.activeElement.id, 'outside-chat');
  assert.equal(state.requests.some((request) => request.url.endsWith('/expired')), false);
  assert.equal(state.requests.some((request) => request.method === 'POST'), false);
});

test('restoring without a saved conversation shows Messages without creating a chat', async (t) => {
  for (const signedIn of [true, false]) {
    const state = { conversation: null, messages: [], signedIn };
    const chat = createChat('https://example.test/about.html', { state, storage: { 'sssb-chat-open': '1' } });
    t.after(() => chat.dom.window.close());
    await waitFor(() => !chat.find('.chat-archive-empty').hidden);
    assert.equal(chat.find('.chat-conversation').hidden, true);
    assert.match(chat.find('.chat-archive-empty-detail').textContent, signedIn ? /appear here/i : /sign in/i);
    assert.equal(state.requests.some((request) => request.method === 'POST'), false);
    if (!signedIn) assert.equal(state.requests.some((request) => request.url === '/api/customer/conversations'), false);
  }
});

test('a failed restore can be retried without creating a conversation', async (t) => {
  const state = { conversation: { id: previousId }, messages: [welcome], failNextCurrent: true };
  const chat = createChat('https://example.test/about.html', { state, storage: { 'sssb-chat-open': '1' } });
  t.after(() => chat.dom.window.close());
  await waitFor(() => !chat.find('.chat-refresh').hidden && !chat.find('.chat-refresh').disabled);
  assert.match(chat.find('.chat-status').textContent, /could not load/i);
  chat.find('.chat-refresh').click();
  await waitFor(() => !chat.find('.chat-conversation').hidden);
  assert.match(chat.find('.chat-messages').textContent, /Welcome/);
  assert.equal(state.requests.some((request) => request.method === 'POST'), false);
});

test('closing during restore prevents an in-flight response from reopening the panel', async (t) => {
  let finishCurrent;
  const current = new Promise((resolve) => { finishCurrent = resolve; });
  const chat = createChat('https://example.test/about.html', {
    storage: { 'sssb-chat-open': '1' },
    intercept: (url) => url === '/api/chat/current' ? current : undefined
  });
  t.after(() => chat.dom.window.close());
  chat.find('.chat-archive-close').click();
  finishCurrent(response({ active: true, customer, conversation: { id: previousId }, messages: [welcome] }));
  await waitFor(() => !chat.find('.chat-archive-ask').disabled);
  assert.equal(chat.find('.chat-panel').hidden, true);
  assert.equal(savedStorage(chat)['sssb-chat-open'], '0');
});

test('a navigation choice during archived-history loading is respected', async (t) => {
  let finishHistory;
  const history = new Promise((resolve) => { finishHistory = resolve; });
  const state = { conversation: null, messages: [] };
  const chat = createChat('https://example.test/about.html', {
    state, storage: { 'sssb-chat-open': '1' },
    intercept: (url) => url === '/api/customer/conversations' ? history : undefined
  });
  t.after(() => chat.dom.window.close());
  await waitFor(() => state.requests.some((request) => request.url === '/api/customer/conversations'));
  chat.find('[data-chat-tab="help"]').click();
  finishHistory(response({ conversations: [{ id: 'older', lastMessage: 'Old message' }] }));
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(chat.find('.chat-help').hidden, false);
  assert.equal(state.requests.some((request) => request.url === '/api/customer/conversations/older'), false);
});

test('browser history restores an open chat and honors a later close without stealing focus', async (t) => {
  const chat = createChat('https://example.test/about.html', { focusOutside: true, scrollHeight: 600 });
  t.after(() => chat.dom.window.close());
  chat.window.sessionStorage.setItem('sssb-chat-open', '1');
  chat.window.dispatchEvent(new chat.window.PageTransitionEvent('pageshow', { persisted: true }));
  await waitFor(() => !chat.find('.chat-conversation').hidden);
  assert.equal(chat.find('.chat-history').scrollTop, 600);
  assert.equal(chat.window.document.activeElement.id, 'outside-chat');

  chat.window.sessionStorage.setItem('sssb-chat-open', '0');
  chat.window.dispatchEvent(new chat.window.PageTransitionEvent('pageshow', { persisted: true }));
  assert.equal(chat.find('.chat-panel').hidden, true);
  assert.equal(chat.window.document.activeElement.id, 'outside-chat');
});

test('browser history retains an unsent draft while showing the current conversation', async (t) => {
  const chat = createChat();
  t.after(() => chat.dom.window.close());
  await openChat(chat);
  chat.find('.chat-archive-ask').click();
  chat.find('#sssb-chat-message').value = 'An unsent draft';
  chat.window.dispatchEvent(new chat.window.PageTransitionEvent('pageshow', { persisted: true }));
  await waitFor(() => !chat.find('.chat-conversation').hidden && chat.find('.chat-messages').textContent.includes('Welcome'));
  chat.find('.chat-conversation-back').click();
  await waitFor(() => chat.find('.chat-archive-list button'));
  chat.find('.chat-archive-ask').click();
  assert.equal(chat.find('#sssb-chat-message').value, 'An unsent draft');
});

test('restoring over a draft keeps checking for a pending reply', async (t) => {
  const chat = createChat();
  t.after(() => chat.dom.window.close());
  await openChat(chat);
  chat.find('.chat-archive-ask').click();
  chat.find('#sssb-chat-message').value = 'An unsent draft';
  let pendingPolls = 0;
  const setTimeout = chat.window.setTimeout.bind(chat.window);
  chat.window.setTimeout = (callback, delay, ...args) => {
    if (delay === 4000) pendingPolls += 1;
    return setTimeout(callback, delay, ...args);
  };
  chat.state.messages.push({ id: '2', role: 'user', content: 'Waiting for a response', status: 'pending' });
  chat.window.dispatchEvent(new chat.window.PageTransitionEvent('pageshow', { persisted: true }));
  await waitFor(() => chat.find('.chat-messages').textContent.includes('Waiting for a response'));
  assert.equal(chat.find('#sssb-chat-message').disabled, true);
  assert.equal(pendingPolls, 1);
  assert.match(chat.find('.chat-status').textContent, /waiting for an AI response/i);
});

test('contact enquiry links still open the chat on a fresh page', async (t) => {
  const chat = createChat('https://example.test/contact.html#enquiry');
  t.after(() => chat.dom.window.close());
  await waitFor(() => chat.find('.chat-archive-list button'));
  assert.equal(chat.find('.chat-panel').hidden, false);
  assert.equal(chat.find('.chat-archive-list-view').hidden, false);
});

test('chat remains usable if session storage is unavailable', async (t) => {
  const chat = createChat('https://example.test/about.html', { storageBlocked: true });
  t.after(() => chat.dom.window.close());
  await openChat(chat);
  chat.window.dispatchEvent(new chat.window.PageTransitionEvent('pageshow', { persisted: true }));
  await waitFor(() => !chat.find('.chat-archive-ask').disabled);
  assert.equal(chat.find('.chat-panel').hidden, false);
  chat.find('.chat-archive-close').click();
  assert.equal(chat.find('.chat-panel').hidden, true);
});

test('Shark Marine seed products match the page and published catalogue rendering', async (t) => {
  const seed = require('../public/assets/data/products.json');
  const products = seed.companies['shark-marine'];
  const html = fs.readFileSync(path.join(publicDir, 'shark-marine.html'), 'utf8');
  const dom = new JSDOM(html, { url: 'https://example.test/shark-marine.html', runScripts: 'outside-only' });
  t.after(() => dom.window.close());
  const { document } = dom.window;
  assert.equal(document.querySelectorAll('.company-products-grid article').length, products.length);
  for (const product of products) {
    const article = document.getElementById(product.id);
    assert.ok(article, product.id);
    assert.equal(article.querySelector('img').getAttribute('src'), `assets/img/products/${product.image}`);
    assert.ok(fs.existsSync(path.join(publicDir, 'assets/img/products', product.image)));
    assert.equal(article.querySelector('.product-detail-actions a').getAttribute('href'),
      `contact.html?company=shark-marine&product=${product.id}#enquiry`);
  }
  const published = products.map((product) => ({
    key: product.id, name: product.name, type: product.type, summary: product.summary,
    imageUrl: `/assets/img/products/${product.image}`, photo: product.photo,
    specs: product.specs.map(([label, value]) => ({ label, value })),
    specNote: product.spec_note || '', features: product.features, sourceUrl: product.source,
    enquiryUrl: `/contact.html?company=shark-marine&product=${product.id}#enquiry`
  }));
  dom.window.fetch = async () => response({
    companies: [{ key: 'shark-marine', name: 'Shark Marine (Military)', url: 'shark-marine.html', productCount: published.length, products: published }],
    categories: [{ id: 'diving', companyCount: 4, productCount: 38 }], totals: { categories: 3, companies: 7, products: 97 }
  });
  dom.window.eval(catalogueScript);
  await waitFor(() => document.querySelector('#floating-gps .product-detail-actions a').getAttribute('href').startsWith('/contact.html'));
  assert.equal(document.querySelectorAll('.company-products-grid article').length, products.length);
  assert.match(document.querySelector('#floating-gps .product-spec-note').textContent, /fixes at the surface/);
  assert.equal(document.querySelector('#e-tac .product-detail-actions a').getAttribute('href'),
    '/contact.html?company=shark-marine&product=e-tac#enquiry');
});

test('company pages index categories when grouped and products when flat', async (t) => {
  const seed = require('../public/assets/data/products.json');
  for (const [companyId, profile] of Object.entries(seed.company_profiles)) {
    const products = seed.companies[companyId].map((product) => ({
      key: product.id, name: product.name, type: product.type, summary: product.summary,
      imageUrl: `/assets/img/products/${product.image}`, photo: product.photo,
      specs: product.specs.map(([label, value]) => ({ label, value })),
      specNote: product.spec_note || '', features: product.features, sourceUrl: product.source,
      enquiryUrl: `/contact.html?company=${companyId}&product=${product.id}#enquiry`,
      category: product.category
    }));
    const html = fs.readFileSync(path.join(publicDir, profile.url), 'utf8');
    const dom = new JSDOM(html, { url: `https://example.test/${profile.url}`, runScripts: 'outside-only' });
    t.after(() => dom.window.close());
    const { document } = dom.window;
    const categories = profile.product_categories || [];
    const categoryHrefs = categories.map((_, index) => `#product-category-${index}`);
    const hasCategories = categories.length > 0;
    const expectedStaticNames = hasCategories
      ? categories
      : products.map((product) => product.name);
    const expectedStaticHrefs = hasCategories
      ? categoryHrefs
      : products.map((product) => `#${product.key}`);

    const staticLinks = [...document.querySelectorAll('.company-product-index a')];
    assert.deepEqual(staticLinks.map((link) => link.textContent), expectedStaticNames, companyId);
    assert.deepEqual(staticLinks.map((link) => link.getAttribute('href')), expectedStaticHrefs, companyId);
    // The static index stays hidden until hydration so its fallback anchors are never dead links.
    assert.equal(document.querySelector('.company-product-index').hidden, true, companyId);

    dom.window.fetch = async () => response({
      companies: [{
        key: companyId, name: profile.name, url: profile.url, productCount: products.length,
        productCategories: categories, products
      }],
      categories: [], totals: { categories: 0, companies: 1, products: products.length }
    });
    dom.window.eval(catalogueScript);
    await waitFor(() => document.querySelector('.company-product-index').hidden === false
      && document.querySelectorAll('.company-products-grid article').length === products.length);

    const nav = document.querySelector('.company-product-index');
    const links = [...nav.querySelectorAll('.company-product-index-track a')];
    const grouped = categories.flatMap((name) => {
      const categoryProducts = products.filter((product) => product.category === name);
      if (companyId !== 'seacraft' || name !== 'Scooters') return categoryProducts;
      const seriesOf = (product) => /^ghost/i.test(product.name) ? 'Ghost'
        : (/^future\b/i.test(product.name) || /^air-travel\b/i.test(product.name) ? 'Future' : 'GO');
      return ['Ghost', 'Future', 'GO'].flatMap((series) => categoryProducts.filter((product) => seriesOf(product) === series));
    });
    const ordered = [...grouped, ...products.filter((product) => !grouped.includes(product))];
    assert.equal(nav.hidden, false, companyId);
    if (hasCategories) {
      assert.deepEqual(links.map((link) => link.querySelector('.company-product-index-name').textContent),
        categories, companyId);
      assert.deepEqual(links.map((link) => link.getAttribute('href')), categoryHrefs, companyId);
      const menuLinks = [...nav.querySelectorAll('.company-product-index-menu-link')];
      assert.deepEqual(menuLinks.map((link) => link.textContent), ordered.map((product) => product.name), companyId);
      assert.deepEqual(menuLinks.map((link) => link.getAttribute('href')),
        ordered.map((product) => `#${product.key}`), companyId);
      assert.equal(nav.getAttribute('aria-label'), `${profile.name} product categories`, companyId);
    } else {
      assert.deepEqual(links.map((link) => link.querySelector('.company-product-index-name').textContent),
        ordered.map((product) => product.name), companyId);
      assert.deepEqual(links.map((link) => link.getAttribute('href')), ordered.map((product) => `#${product.key}`), companyId);
      assert.equal(nav.querySelector('.company-product-index-jump'), null, companyId);
      assert.equal(nav.getAttribute('aria-label'), `${profile.name} products`, companyId);
    }
  }
});

test('category pages show their matching split category banner in the hero', () => {
  const pages = {
    'diving-equipments.html': {
      src: 'assets/img/category-banners/diving-systems-banner.webp',
      alt: /JFD Stealth Multi Role.*Seacraft Ghost/i
    },
    'parachute-systems.html': {
      src: 'assets/img/category-banners/aerial-delivery-banner.webp',
      alt: /FXC MACH V.*FXC tandem/i
    },
    'inflatable-boats.html': {
      src: 'assets/img/category-banners/inflatable-systems-banner.webp?v=20261209-tic-twc-jet-ski',
      alt: /Zodiac PRO 5\.5.*grey Tactical Water Craft \(TWC\) jet ski/i
    }
  };

  for (const [page, expected] of Object.entries(pages)) {
    const html = fs.readFileSync(path.join(publicDir, page), 'utf8');
    const dom = new JSDOM(html, { url: `https://example.test/${page}` });
    const { document } = dom.window;
    const figure = document.querySelector('.directory-hero-media');
    assert.ok(figure, page);
    const image = figure.querySelector('img');
    assert.equal(image.getAttribute('src'), expected.src, page);
    assert.match(image.getAttribute('alt'), expected.alt, page);
    assert.ok(fs.existsSync(path.join(publicDir, expected.src.split('?')[0])), expected.src);
    assert.equal(figure.querySelector('figcaption'), null, page);
    dom.window.close();
  }
});

test('homepage uses the split category banners in the capability cards', () => {
  const html = fs.readFileSync(path.join(publicDir, 'index.html'), 'utf8');
  const dom = new JSDOM(html, { url: 'https://example.test/index.html' });
  const { document } = dom.window;
  const expected = [
    {
      src: 'assets/img/category-banners/diving-systems-banner.webp',
      alt: /JFD Stealth Multi Role.*Seacraft Ghost/i
    },
    {
      src: 'assets/img/category-banners/aerial-delivery-banner.webp',
      alt: /FXC MACH V.*FXC tandem/i
    },
    {
      src: 'assets/img/category-banners/inflatable-systems-banner.webp?v=20261209-tic-twc-jet-ski',
      alt: /Zodiac PRO 5\.5.*grey Tactical Water Craft \(TWC\) jet ski/i
    }
  ];

  const cardImages = [...document.querySelectorAll('.cap-card .cap-media img')];
  assert.equal(cardImages.length, expected.length);

  for (const [index, item] of expected.entries()) {
    assert.equal(cardImages[index].getAttribute('src'), item.src);
    assert.match(cardImages[index].getAttribute('alt'), item.alt);
    assert.ok(fs.existsSync(path.join(publicDir, item.src.split('?')[0])), item.src);
  }

  dom.window.close();
});

test('catalogue page links use the split category banners', () => {
  const pages = ['about.html', 'contact.html', 'our-policy.html'];
  const expected = [
    {
      href: 'diving-equipments.html',
      src: 'assets/img/category-banners/diving-systems-banner.webp',
      alt: /JFD Stealth Multi Role.*Seacraft Ghost/i
    },
    {
      href: 'parachute-systems.html',
      src: 'assets/img/category-banners/aerial-delivery-banner.webp',
      alt: /FXC MACH V.*FXC tandem/i
    },
    {
      href: 'inflatable-boats.html',
      src: 'assets/img/category-banners/inflatable-systems-banner.webp?v=20261209-tic-twc-jet-ski',
      alt: /Zodiac PRO 5\.5.*grey Tactical Water Craft \(TWC\) jet ski/i
    }
  ];

  for (const page of pages) {
    const html = fs.readFileSync(path.join(publicDir, page), 'utf8');
    const dom = new JSDOM(html, { url: `https://example.test/${page}` });
    const { document } = dom.window;
    const cards = [...document.querySelectorAll('.catalogue-page-link-grid a')];
    assert.equal(cards.length, expected.length, page);

    for (const [index, item] of expected.entries()) {
      const card = cards[index];
      assert.equal(card.getAttribute('href'), item.href, page);
      assert.ok(card.querySelector('.catalogue-page-link-body'), `${page} ${item.href}`);
      const image = card.querySelector('.catalogue-page-link-media img');
      assert.ok(image, `${page} ${item.href}`);
      assert.equal(image.getAttribute('src'), item.src, page);
      assert.match(image.getAttribute('alt'), item.alt, page);
      assert.ok(fs.existsSync(path.join(publicDir, item.src.split('?')[0])), item.src);
    }

    dom.window.close();
  }
});

test('the privacy page loads catalogue counts into its navigation', async (t) => {
  const html = fs.readFileSync(path.join(publicDir, 'privacy.html'), 'utf8');
  const dom = new JSDOM(html, { url: 'https://example.test/privacy.html', runScripts: 'outside-only' });
  t.after(() => dom.window.close());
  assert.ok(dom.window.document.querySelector('script[src^="assets/js/catalogue.js"]'));
  dom.window.fetch = async () => response({
    companies: [], categories: [{ id: 'diving', companyCount: 2, productCount: 3 }], totals: {}
  });
  dom.window.eval(catalogueScript);
  const label = dom.window.document.querySelector('.dropdown-link[data-nav="diving"] small');
  await waitFor(() => label.textContent === '02 companies · 03 products');
});

test('catalogue cards hydrate live counts without replacing the arrow', async () => {
  for (const page of ['contact', 'about', 'our-policy']) {
    const html = fs.readFileSync(path.join(publicDir, page + '.html'), 'utf8');
    const catalogue = { companies: [], categories: [{ url: 'diving-equipments.html', productCount: 37 }], totals: { products: 37 } };
    const chat = createChat('https://example.test/' + page + '.html', {
      html, intercept: (url) => url === '/api/catalogue' ? response(catalogue) : undefined
    });
    try {
      const label = chat.find('.catalogue-page-link-grid [data-product-count]');
      const arrow = label.querySelector('svg');
      assert.ok(arrow);
      chat.window.eval(catalogueScript);
      await waitFor(() => label.textContent.trim() === '37 individual products');
      assert.equal(label.querySelector('svg'), arrow);
    } finally {
      chat.window.close();
    }
  }
});

test('every seed product has a direct enquiry draft during a catalogue outage', async () => {
  const { companies } = require('../public/assets/data/products.json');
  for (const [company, products] of Object.entries(companies)) {
    for (const product of products) {
      const query = new URLSearchParams({ company, product: product.id });
      const chat = createChat('https://example.test/contact.html?' + query + '#enquiry', {
        state: { conversation: null, messages: [], signedIn: false },
        intercept: (url) => url === '/api/catalogue' ? response({}, 503) : undefined
      });
      try {
        chat.window.eval(catalogueScript);
        await waitFor(() => !chat.find('.chat-archive-ask').disabled);
        chat.find('.chat-archive-ask').click();
        assert.ok(chat.find('#sssb-chat-message').value.startsWith('I would like to enquire about '), query.toString());
      } finally {
        chat.window.close();
      }
    }
  }
});
