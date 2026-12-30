'use strict';

const fs = require('node:fs');
const path = require('node:path');
const compression = require('compression');
const { publicCatalogue } = require('./catalogue-products');

const output = path.resolve(__dirname, '../.optimized');
const immutable = { root: output, maxAge: '1y', immutable: true };

function install(app, settings, pool) {
  const file = path.join(output, 'manifest.json');
  const manifest = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { images: {}, files: {} };
  const variants = new Map();
  const sets = new Map();
  for (const [url, { id, variants: widths }] of Object.entries(manifest.images)) {
    const candidates = [];
    const stem = url.startsWith('/assets/img/products/')
      ? path.parse(url).name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
      : '';
    for (const [width, formats] of Object.entries(widths)) {
      const name = id + '-' + width;
      const variant = { name, url, formats: Object.keys(formats).sort((a, b) => formats[a] - formats[b]) };
      variants.set(name, variant);
      const publicName = stem ? stem + '-' + name : name;
      if (stem) variants.set(publicName, variant);
      candidates.push('/optimized/' + publicName + ' ' + width + 'w');
    }
    if (candidates.length) sets.set(url, candidates.join(', '));
  }
  // Compress public content only. Account responses can include private tokens.
  app.use(compression({ filter(req, res) {
    return (!req.path.startsWith('/api/') || req.path === '/api/catalogue') && compression.filter(req, res);
  } }));
  const files = new Set(Object.values(manifest.files));
  app.get('/optimized/:name', (req, res, next) => {
    const { name } = req.params;
    if (files.has(name)) return res.sendFile(name, immutable);
    const variant = variants.get(name);
    if (!variant) return next();
    res.vary('Accept');
    const accept = (req.get('Accept') || '').split(',').map(type => type.split(';')[0].trim());
    const type = variant.formats.find(fmt => accept.includes('image/' + fmt) && req.accepts('image/' + fmt));
    if (!type) return res.sendFile(path.join(settings.publicDir, variant.url));
    res.sendFile(variant.name + '.' + type, immutable);
  });

  function optimize(document) {
    const avatar = manifest.images['/assets/img/haji-avatar2.png'];
    if (avatar?.variants[96]) document.body.dataset.chatAvatar = '/optimized/' + avatar.id + '-96';
    for (const el of document.querySelectorAll('script[src], link[rel="stylesheet"], img[src], picture source[srcset]')) {
      const attr = el.tagName === 'LINK' ? 'href' : el.tagName === 'SOURCE' ? 'srcset' : 'src';
      const value = el.getAttribute(attr);
      if (!/^\/?assets\//.test(value)) continue;
      const url = '/' + value.split('?')[0].replace(/^\//, '');
      if (manifest.files[url]) el.setAttribute(attr, '/optimized/' + manifest.files[url]);
      if (!sets.has(url)) continue;
      el.setAttribute('srcset', sets.get(url));
      const product = el.closest('.product-detail-media');
      let sizes = product && document.body.dataset.company ? '(min-width: 1024px) 50vw, 100vw' : '100vw';
      if (el.matches('.brand-mark, .hero-proof-badge, .hero-proof-nato img')) sizes = '42px';
      el.setAttribute('sizes', el.loading === 'lazy' || el.getAttribute('loading') === 'lazy' ? 'auto, ' + sizes : sizes);
    }
  }

  // Coalesce simultaneous reads and retain a short production snapshot across SSR and hydration.
  let pending;
  let expires = 0;
  function catalogue() {
    if (!pending || Date.now() >= expires) {
      expires = Infinity;
      const read = publicCatalogue(pool).then(data => {
        for (const company of data.companies) {
          for (const product of company.products) {
            const set = sets.get('/' + String(product.imageUrl).replace(/^\//, ''));
            if (set) product.srcset = set;
          }
        }
        if (pending === read) expires = Date.now() + (settings.production ? 30000 : 0);
        return data;
      }).catch(error => {
        if (pending === read) pending = null;
        throw error;
      });
      pending = read;
    }
    return pending;
  }
  return { optimize, catalogue, invalidate() { pending = null; } };
}
module.exports = { install };
