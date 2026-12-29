'use strict';

const nodemailer = require('nodemailer');

const DEFAULT_FROM = 'Semenanjung Selatan <no-reply@semenanjungselatan.com>';

function transportOptions(host, port, secure, user, pass) {
  return {
    host,
    port,
    secure,
    requireTLS: !secure,
    auth: user ? { user, pass } : undefined,
    tls: { minVersion: 'TLSv1.2' },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000
  };
}

function decodeCredential(value) {
  try {
    return decodeURIComponent(value || '');
  } catch (error) {
    throw new Error('SMTP_URL contains invalid credentials');
  }
}

function smtpConfig(env) {
  const url = typeof env.SMTP_URL === 'string' ? env.SMTP_URL.trim() : '';
  if (url) {
    let parsed;
    try {
      parsed = new URL(url);
    } catch (error) {
      throw new Error('SMTP_URL must be a valid smtp:// or smtps:// URL');
    }
    if (parsed.protocol !== 'smtp:' && parsed.protocol !== 'smtps:') {
      throw new Error('SMTP_URL must use smtp:// or smtps://');
    }
    const host = parsed.hostname.replace(/^\[|\]$/g, '');
    if (!host) throw new Error('SMTP_URL must include a host');
    const port = Number(parsed.port || (parsed.protocol === 'smtps:' ? 465 : 587));
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error('SMTP_URL must include a valid port');
    }
    const user = decodeCredential(parsed.username);
    const pass = decodeCredential(parsed.password);
    if (!!user !== !!pass) throw new Error('SMTP_URL must include both username and password');
    const secureFlag = parsed.searchParams.get('secure');
    const secure = parsed.protocol === 'smtps:' || port === 465 || secureFlag === '1' || secureFlag === 'true';
    return transportOptions(host, port, secure, user, pass);
  }

  const host = typeof env.SMTP_HOST === 'string' ? env.SMTP_HOST.trim() : '';
  if (!host) return null;

  const port = Number(env.SMTP_PORT || 587);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('SMTP_PORT must be a valid port number');
  const user = typeof env.SMTP_USER === 'string' ? env.SMTP_USER.trim() : '';
  const pass = typeof env.SMTP_PASSWORD === 'string' ? env.SMTP_PASSWORD : '';
  if (!!user !== !!pass) throw new Error('SMTP_USER and SMTP_PASSWORD must be set together');
  const secure = env.SMTP_SECURE === '1' || env.SMTP_SECURE === 'true' || port === 465;

  return transportOptions(host, port, secure, user, pass);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function createMailer(env = process.env, logger = console) {
  const transportConfig = smtpConfig(env);
  const from = typeof env.MAIL_FROM === 'string' && env.MAIL_FROM.trim() ? env.MAIL_FROM.trim() : DEFAULT_FROM;
  const replyTo = typeof env.CONTACT_EMAIL === 'string' && env.CONTACT_EMAIL.trim() ? env.CONTACT_EMAIL.trim() : undefined;
  let transport = null;

  function getTransport() {
    if (!transportConfig) return null;
    if (!transport) transport = nodemailer.createTransport(transportConfig);
    return transport;
  }

  async function sendQuotation(request) {
    const smtp = getTransport();
    if (!smtp) throw new Error('Quotation SMTP is not configured');
    const { contact } = request;
    const fields = [
      ['Product', request.productName], ['Manufacturer', request.companyName],
      ['Quantity', request.quantity], ['Required by', request.requiredBy],
      ['Delivery location', request.deliveryLocation], ['Procurement route', request.procurementRouteLabel],
      ['Enquiry type', request.enquiryTypeLabel], ['Country', request.country],
      ['City', request.city], ['Postal code', request.postalCode],
      ['Navigation area', request.navigationArea], ['Region', request.region],
      ['Contact', contact.name], ['Organisation', contact.company],
      ['Email', contact.email], ['Phone', contact.phone], ['Message', request.message]
    ];
    const subject = 'New quotation request #' + request.id;
    const details = fields.filter(([, value]) => value != null && value !== '')
      .map(([label, value]) => label + ': ' + value);
    await smtp.sendMail({
      from,
      to: 'info@semenanjungselatan.com',
      replyTo: { address: contact.email },
      subject,
      text: [subject, '', ...details, '', 'Staff dashboard: https://www.semenanjungselatan.com/admin'].join('\n')
    });
  }

  async function sendPasswordReset({ to, resetUrl, expiresMinutes = 30 }) {
    const subject = 'Reset your Semenanjung Selatan chat password';
    const text = [
      'Hello,',
      '',
      'We received a request to reset the password for your Semenanjung Selatan chat account.',
      '',
      `Reset your password (valid for ${expiresMinutes} minutes):`,
      resetUrl,
      '',
      'If you did not request this, you can ignore this email. Your password will not change.'
    ].join('\n');
    const html = [
      '<!doctype html><html lang="en"><body style="margin:0;padding:0;background:#eef2ef;font-family:Arial,sans-serif;color:#172a30">',
      '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#eef2ef;padding:32px 16px">',
      '<tr><td align="center">',
      '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border:1px solid #d9e2dd">',
      '<tr><td style="padding:28px 32px;border-bottom:3px solid #f2c94c">',
      '<div style="font-size:13px;letter-spacing:2px;text-transform:uppercase;color:#7c2a0c;font-weight:700">Semenanjung Selatan</div>',
      '<h1 style="margin:10px 0 0;font-size:24px;line-height:1.25;color:#172a30">Reset your chat password</h1>',
      '</td></tr>',
      '<tr><td style="padding:28px 32px;font-size:16px;line-height:1.65">',
      '<p style="margin:0 0 16px">We received a request to reset the password for your Semenanjung Selatan chat account.</p>',
      '<p style="margin:0 0 24px">This link is valid for ' + escapeHtml(expiresMinutes) + ' minutes and can be used once.</p>',
      '<p style="margin:0 0 24px"><a href="' + escapeHtml(resetUrl) + '" style="display:inline-block;padding:13px 20px;background:#f2c94c;color:#172a30;text-decoration:none;font-weight:700">Choose a new password</a></p>',
      '<p style="margin:0 0 12px;font-size:14px;color:#52645e">If the button does not work, copy this address into your browser:</p>',
      '<p style="margin:0 0 24px;font-size:13px;line-height:1.6;word-break:break-all;color:#52645e">' + escapeHtml(resetUrl) + '</p>',
      '<p style="margin:0;font-size:14px;color:#52645e">If you did not request this, you can ignore this email. Your password will not change.</p>',
      '</td></tr>',
      '</table>',
      '</td></tr></table></body></html>'
    ].join('');

    const transportForMessage = getTransport();
    if (!transportForMessage) {
      if (env.NODE_ENV !== 'production') {
        logger.info(`Password reset link for ${to}: ${resetUrl}`);
        return { delivered: false, previewUrl: resetUrl };
      }
      logger.error('Password reset email was not sent because SMTP is not configured.');
      return { delivered: false };
    }

    await transportForMessage.sendMail({ from, replyTo, to, subject, text, html });
    return { delivered: true };
  }

  return {
    configured: Boolean(transportConfig),
    sendQuotation,
    sendPasswordReset
  };
}

module.exports = { createMailer, smtpConfig };
