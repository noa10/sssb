(function () {
  'use strict';
  if (!/^https:\/\/(www\.)?semenanjungselatan\.com$/.test(location.origin)) return;
  const id = document.currentScript.dataset.id;
  if (!/^G-[A-Z0-9]{6,16}$/.test(id || '')) return;
  const tag = document.createElement('script');
  tag.async = true;
  tag.src = 'https://www.googletagmanager.com/gtag/js?id=' + id;
  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  gtag('js', new Date());
  gtag('config', id, {
    page_location: location.origin + location.pathname,
    page_referrer: document.referrer ? new URL(document.referrer).origin : '',
    allow_google_signals: false,
    allow_ad_personalization_signals: false
  });
  const product = document.querySelector('main #page-title[data-item-id]');
  if (product) {
    gtag('event', 'view_item', { items: [{
      item_id: product.dataset.itemId,
      item_name: product.textContent.trim(),
      item_brand: product.dataset.brand,
      item_category: product.dataset.category
    }] });
  }
  document.addEventListener('click', function (event) {
    const link = event.target.closest?.('a[href]');
    if (!link || event.defaultPrevented) return;
    let method;
    if (link.protocol === 'mailto:') method = 'email';
    else if (link.protocol === 'tel:') method = 'phone';
    else if (link.protocol === 'https:' && ['wa.me', 'api.whatsapp.com', 'web.whatsapp.com'].includes(link.hostname)) method = 'whatsapp';
    if (method) gtag('event', 'contact_click', { method });
  });
  window.addEventListener('sssb-lead', function (event) {
    if (['chat', 'quotation'].includes(event.detail)) {
      gtag('event', 'generate_lead', { method: event.detail });
    }
  });
  document.head.append(tag);
})();
