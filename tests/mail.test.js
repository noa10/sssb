'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createMailer, smtpConfig } = require('../server/mail');

test('SMTP_URL is converted to hardened transport options', () => {
  const config = smtpConfig({ SMTP_URL: 'smtps://user:p%40ss@mail.example.com:465' });
  assert.equal(config.host, 'mail.example.com');
  assert.equal(config.port, 465);
  assert.equal(config.secure, true);
  assert.equal(config.requireTLS, false);
  assert.deepEqual(config.auth, { user: 'user', pass: 'p@ss' });
  assert.equal(config.tls.minVersion, 'TLSv1.2');
  assert.equal(config.connectionTimeout, 10000);
  assert.equal(config.greetingTimeout, 10000);
  assert.equal(config.socketTimeout, 15000);
});

test('SMTP_URL defaults to submission TLS when no port is supplied', () => {
  const config = smtpConfig({ SMTP_URL: 'smtp://user:pass@mail.example.com' });
  assert.equal(config.port, 587);
  assert.equal(config.secure, false);
  assert.equal(config.requireTLS, true);
});

test('SMTP_URL rejects unsupported schemes and partial credentials', () => {
  assert.throws(() => smtpConfig({ SMTP_URL: 'https://mail.example.com' }), /smtp:\/\/ or smtps:\/\//);
  assert.throws(() => smtpConfig({ SMTP_URL: 'smtp://user@mail.example.com' }), /both username and password/);
});

test('SMTP host configuration uses the same TLS and timeout policy', () => {
  const config = smtpConfig({
    SMTP_HOST: 'mail.example.com',
    SMTP_PORT: '2525',
    SMTP_SECURE: '1',
    SMTP_USER: 'user',
    SMTP_PASSWORD: 'pass'
  });
  assert.equal(config.host, 'mail.example.com');
  assert.equal(config.port, 2525);
  assert.equal(config.secure, true);
  assert.equal(config.requireTLS, false);
  assert.deepEqual(config.auth, { user: 'user', pass: 'pass' });
  assert.equal(config.tls.minVersion, 'TLSv1.2');
});

test('development mailer logs reset links when SMTP is absent', async () => {
  const logs = [];
  const errors = [];
  const mailer = createMailer(
    { NODE_ENV: 'development' },
    { info: (message) => logs.push(message), error: (message) => errors.push(message) }
  );
  assert.equal(mailer.configured, false);
  const result = await mailer.sendPasswordReset({
    to: 'alice@example.com',
    resetUrl: 'http://localhost:3000/reset-password.html#token=abc',
    expiresMinutes: 30
  });
  assert.deepEqual(result, {
    delivered: false,
    previewUrl: 'http://localhost:3000/reset-password.html#token=abc'
  });
  assert.match(logs[0], /Password reset link for alice@example\.com/);
  assert.equal(errors.length, 0);
});

test('production mailer reports a missing SMTP configuration', async () => {
  const logs = [];
  const errors = [];
  const mailer = createMailer(
    { NODE_ENV: 'production' },
    { info: (message) => logs.push(message), error: (message) => errors.push(message) }
  );
  const result = await mailer.sendPasswordReset({
    to: 'alice@example.com',
    resetUrl: 'https://example.com/reset-password.html#token=abc',
    expiresMinutes: 30
  });
  assert.deepEqual(result, { delivered: false });
  assert.equal(logs.length, 0);
  assert.match(errors[0], /SMTP is not configured/);
});
