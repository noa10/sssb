'use strict';

const path = require('node:path');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const ejs = require('ejs');
const createRenderer = require('../public/assets/js/catalogue');
const { productPath, pagePath, productSlug } = createRenderer({}, true);
const detail = ejs.compile(fs.readFileSync(path.join(__dirname, 'views/product.ejs'), 'utf8'));

function address(streetAddress, postalCode, addressLocality, addressRegion) {
  return { '@type': 'PostalAddress', streetAddress, postalCode, addressLocality, addressRegion, addressCountry: 'MY' };
}

function render(html, origin, route, catalogue, company, product, optimize) {
  const { JSDOM } = require('jsdom');
  const dom = new JSDOM(html, { url: origin + route });
  const { document } = dom.window;
  try {
    const renderer = createRenderer(dom.window, true);
    for (const asset of document.querySelectorAll('script[src*="/catalogue.js?"], script[src*="/site.js?"], link[href*="/products.css?"]')) {
      const attr = asset.hasAttribute('src') ? 'src' : 'href';
      asset.setAttribute(attr, asset.getAttribute(attr) + '&seo=1');
    }
    const canonical = origin + route;
    const graph = [{
      '@type': 'Organization', '@id': origin + '/#organization',
      name: 'Semenanjung Selatan Sdn Bhd', alternateName: 'SSSB', url: origin + '/',
      email: 'info@semenanjungselatan.com', telephone: '+6072352330',
      address: address('1 Jalan Lurah Utama, Kempas Baru', '81200', 'Johor Bahru', 'Johor')
    }];
    if (route === '/contact') {
      graph[0].location = [
        {
          '@type': 'LocalBusiness', '@id': canonical + '#hq', name: graph[0].name,
          address: graph[0].address, telephone: graph[0].telephone, url: canonical,
          openingHoursSpecification: {
            '@type': 'OpeningHoursSpecification', dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
            opens: '09:00', closes: '17:00'
          }
        },
        { '@type': 'Place', name: 'Shah Alam', address: address('52 Jalan Subang Permai U6/6, Desa Subang Permai', '40150', 'Shah Alam', 'Selangor') },
        { '@type': 'Place', name: 'Seri Manjung', address: address('4 Jalan SM1A/15, Fasa 1C4', '32040', 'Seri Manjung', 'Perak') }
      ];
      graph.push({ '@type': 'ContactPage', url: canonical, mainEntity: { '@id': graph[0]['@id'] } });
    }
    if (product) {
      // Keep the brand page header, footer and scripts, but skip its multi-product grid.
      document.body.removeAttribute('data-company');
      document.querySelector('script[src*="product-comparison.js"]')?.remove();
      const category = catalogue.categories.find(item => item.id === company.category);
      const crumbs = [
        { name: 'Home', path: '/' }, { name: 'Products', path: '/products' },
        { name: category.name, path: pagePath(category.url) },
        { name: company.name, path: pagePath(company.url) }, { name: product.name, path: route }
      ];
      const card = renderer.productArticle(product, company, 0);
      const heading = card.querySelector('h3');

      const h2 = document.createElement('h2');
      h2.id = heading.id;
      h2.textContent = product.name;
      heading.replaceWith(h2);
      card.querySelector('img')?.setAttribute('loading', 'eager');
      card.querySelector('img')?.setAttribute('fetchpriority', 'high');
      const index = company.products.indexOf(product);
      const alternatives = company.products.slice(index + 1).concat(company.products.slice(0, index));
      const peers = alternatives.filter(item => item.category === product.category);
      const related = [...new Set([...peers.slice(0, 2), ...alternatives])].slice(0, 3);
      document.querySelector('main').innerHTML = detail({
        company, product, crumbs, related, productPath, article: card.outerHTML
      });
      for (const el of document.querySelectorAll('[href], [src]')) {
        for (const attr of ['href', 'src']) {
          const value = el.getAttribute(attr);
          if (value && /^[a-z0-9-]+[./]/i.test(value)) el.setAttribute(attr, '/' + value);
        }
      }
      const brand = company.name.split(' (')[0];
      const model = product.name.toLowerCase().startsWith(brand.toLowerCase())
        ? product.name : brand + ' ' + product.name;
      const context = product.type || product.category || company.categoryName;
      const label = model.toLowerCase().includes(context.toLowerCase()) ? model : model + ' | ' + context;
      const shortLabel = label.length <= 54 ? label : model;
      document.title = shortLabel + ' | SSSB Malaysia';
      const summary = (product.summary || '').replace(/\s+/g, ' ').trim();
      const first = summary.split(/(?<=[.?!])\s+(?=[A-Z])/)[0];
      const snippet = first.toLowerCase().includes(product.name.toLowerCase()) ? first : model + ' — ' + first;
      const enquiry = ' Request a quote from SSSB Malaysia.';
      const fallback = label.replace(' | ', ' — ') + '.';
      const description = first && snippet.length + enquiry.length <= 160 ? snippet : fallback;
      document.querySelector('meta[name="description"]').content = description.length + enquiry.length <= 160
        ? description + enquiry : shortLabel + ' — specifications and enquiries from SSSB Malaysia.';
      graph.push({
        '@type': 'Product', name: product.name, url: canonical, description: product.summary,
        brand: { '@type': 'Brand', name: company.name },
        image: product.imageUrl ? new URL(product.imageUrl, origin).href : undefined,
        additionalProperty: product.specs.map(s => ({ '@type': 'PropertyValue', name: s.label, value: s.value }))
      }, {
        '@type': 'BreadcrumbList',
        itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: origin + c.path }))
      });
    }
    renderer.hydrate(catalogue);
    for (const link of document.querySelectorAll('a[href]')) {
      const href = link.getAttribute('href');
      link.setAttribute('href', href.replace(/^\/?([a-z0-9-]+\.html)(?=[?#]|$)/, (_, file) => pagePath(file)));
    }
    if (route === '/') document.querySelector('main img[src*="hero-beach"]')?.setAttribute('fetchpriority', 'high');
    for (const image of document.querySelectorAll('footer img, main img[loading="lazy"]')) {
      image.setAttribute('loading', 'lazy');
      image.setAttribute('decoding', 'async');
    }
    const link = document.createElement('link');
    link.rel = 'canonical';
    link.href = canonical;
    document.head.append(link);
    const schema = document.createElement('script');
    schema.type = 'application/ld+json';
    schema.textContent = JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replaceAll('<', '\\u003c');
    document.head.append(schema);
    optimize(document);
    return dom.serialize();
  } finally {
    dom.window.close();
  }
}

module.exports = function publicPages(app, performance, { appOrigin: origin, publicDir, ga4, production }, pages) {
  const reset = 'reset-password.html';
  const routes = [...pages].filter(page => page !== reset && page !== 'other-tradings.html')
    .map(pagePath);
  const templatesByRoute = new Map([...pages].filter(file => file !== reset && file !== 'other-tradings.html')
    .map(file => [pagePath(file), file]));
  function redirect(req, res, target) {
    const query = new URLSearchParams(req.query);
    query.delete('page_id');
    return res.redirect(301, target + (query.size ? '?' + query : ''));
  }
  const oldPages = new Map([['11', 'about'], ['19', 'contact'], ['423', 'parachute-systems'], ['428', 'diving-equipments'],
    ['430', 'inflatable-boats'], ['432', 'products'], ['15', 'our-policy']]);
  app.get('/', (req, res, next) => {
    const page = oldPages.get(req.query.page_id);
    if (page) return redirect(req, res, pagePath(page + '.html'));
    next();
  });
  for (const [from, to] of [['about-us', 'about'], ['diving-equipments', 'diving-equipments'],
    ['inflatable-boats', 'inflatable-boats'], ['other-tradings.html', 'products'], ['other-tradings', 'products'],
    ['our-projects', 'about'], ['our-products', 'products'], ['parachute-systems', 'parachute-systems']]) {
    app.get('/' + from, (req, res) => redirect(req, res, pagePath(to + '.html')));
  }
  app.get('/robots.txt', (req, res) => res.type('text').send(
    'User-agent: *\nAllow: /\n' + (res.locals.noIndex ? '' : 'Sitemap: ' + origin + '/sitemap.xml\n')
  ));
  app.get('/sitemap.xml', async (req, res) => {
    if (res.locals.noIndex) return res.sendStatus(404);
    const { companies } = await performance.catalogue();
    const paths = routes.concat(companies.flatMap(c => c.products.map(p => productPath(c, p))));
    res.type('application/xml').send('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
      paths.map(url => '<url><loc>' + ejs.escapeXML(origin + url) + '</loc></url>').join('\n') + '</urlset>');
  });
  app.get(['/' + reset, '/__ssr/' + reset], (req, res) => res.set('X-Robots-Tag', 'noindex').sendFile(path.join(publicDir, reset)));

  // Bound the cache and invalidate on published content changes, ignoring the request timestamp.
  const cache = new Map();
  let revision;
  let lastCatalogue;
  const templates = new Map();
  const popular = new Set(['/', '/products', '/marine-craft-systems', '/diving-systems', '/airborne-system', '/contact', '/zodiac-nautic']);
  const directory = path.resolve(publicDir, '../tmp/public-pages');
  const manifest = path.resolve(publicDir, '../.optimized/manifest.json');
  let build;
  if (production && fs.existsSync(manifest)) {
    const digest = createHash('sha256').update(origin);
    for (const file of [manifest, __filename, require.resolve('./performance'), require.resolve('../public/assets/js/catalogue')]) {
      digest.update(fs.readFileSync(file));
    }
    build = digest.digest('hex');
  }

  function renderPage(page, html, route, catalogue, company, product) {
    const generate = () => render(html, origin, route, catalogue, company, product, performance.optimize);
    if (!build || !popular.has(route)) return generate();
    const file = path.join(directory, page);
    const prefix = createHash('sha256').update(build + revision + route + html).digest('hex') + '\n';
    try {
      const saved = fs.readFileSync(file, 'utf8');
      if (saved.startsWith(prefix)) return saved.slice(prefix.length);
    } catch (error) {
      if (error.code !== 'ENOENT') return generate();
    }
    const output = generate();
    const temporary = file + '.' + process.pid;
    try {
      fs.mkdirSync(directory, { recursive: true });
      fs.writeFileSync(temporary, prefix + output, { mode: 0o600 });
      fs.renameSync(temporary, file);
    } catch {
      // A read-only deployment can still serve the in-memory page.
    }
    return output;
  }
  // Web servers can forward existing HTML files here without changing the public URL.
  app.get(['/', '/:page', '/products/:company/:slug', '/__ssr/:page'], async (req, res, next) => {
    const { company: key, slug } = req.params;
    const clean = templatesByRoute.get(req.path.replace(/\/$/, ''));
    let page = clean || req.params.page || 'index.html';
    if (page === 'other-tradings.html') return redirect(req, res, '/products');
    if (!pages.has(page) || page === reset) return next();
    if (!slug && req.path !== pagePath(page) && req.path !== '/__ssr/index.html') {
      return redirect(req, res, pagePath(page));
    }
    let catalogue;
    try {
      catalogue = await performance.catalogue();
    } catch (error) {
      if (slug) return res.status(503).set('Retry-After', '60').send('Catalogue temporarily unavailable');
      return res.set('Cache-Control', 'no-store').sendFile(path.join(publicDir, page));
    }
    const company = catalogue.companies.find(c => c.key === key);
    const product = company?.products.find(p => p.key === slug || productSlug(key, p.key) === slug);
    if (slug && !product) return next();
    if (product) page = company.url;
    const route = product ? productPath(company, product) : pagePath(page);
    if (product && req.path !== route) return redirect(req, res, route);
    if (lastCatalogue !== catalogue) {
      const hash = createHash('sha256').update(JSON.stringify(catalogue.companies)).digest('hex');
      if (revision !== hash) cache.clear();
      revision = hash;
      lastCatalogue = catalogue;
    }
    if (!cache.has(route)) {
      if (!templates.has(page)) templates.set(page, fs.readFileSync(path.join(publicDir, page), 'utf8'));
      const html = templates.get(page);
      if (cache.size >= 128) cache.delete(cache.keys().next().value);
      cache.set(route, renderPage(page, html, route, catalogue, company, product));
    }
    let output = cache.get(route);
    // Keep host-specific directives outside the shared page cache.
    if (res.locals.noIndex) {
      output = output.replace('</head>', '<meta name="robots" content="noindex, nofollow"></head>');
    } else if (ga4 && req.hostname === new URL(origin).hostname) {
      output = output.replace('</head>', '<script defer src="/assets/js/analytics.js" data-id="' + ga4 + '"></script></head>');
    }
    res.send(output);
  });
};
