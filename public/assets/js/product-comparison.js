(function () {
  'use strict';
  var routes = {
    jfd: 'jfd.html', seacraft: 'seacraft.html', 'seacraft-military': 'seacraft-military.html',
    'shark-marine': 'shark-marine.html', fxc: 'fxc.html',
    'zodiac-nautic': 'zodiac-nautic.html', 'safe-at-sea': 'safe-at-sea.html'
  };
  var page = document.body.dataset.page;
  var brand = document.body.dataset.company;
  var hero = document.querySelector('main > .page-hero');
  if (!hero || (brand ? !Object.hasOwn(routes, brand) : !['products', 'diving', 'parachute', 'boats'].includes(page))) return;
  var live = false;
  function el(tag, text, cls) {
    var n = document.createElement(tag);
    if (text !== undefined) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  }
  function count(n) { return n + (n === 1 ? ' product' : ' products'); }
  function imageUrl(value) {
    return typeof value === 'string' && (/^\/(?:assets\/img|media\/products)\//.test(value) || /^assets\/img\//.test(value)) ? value : '';
  }
  function groupBy(items, key) {
    var groups = new Map();
    items.forEach(function (item) {
      var value = key(item);
      if (!groups.has(value)) groups.set(value, []);
      groups.get(value).push(item);
    });
    return groups;
  }
  function scooterSeries(product) {
    if (product.category !== 'Scooters') return '';
    if (/^ghost/i.test(product.name)) return 'Ghost';
    if (/^future\b/i.test(product.name) || /^air-travel\b/i.test(product.name)) return 'Future';
    if (/^go!?$/i.test(product.name)) return 'GO';
    return '';
  }
  function render(catalogue, fromLive) {
    if (!catalogue || !Array.isArray(catalogue.companies) || !Array.isArray(catalogue.categories)) return;
    var categories = new Map(catalogue.categories.map(function (c) { return [c.id, c.name]; }));
    var entries = [];
    var seen = new Set();
    catalogue.companies.forEach(function (c) {
      if (!c || !Object.hasOwn(routes, c.key) || !Array.isArray(c.products) ||
        !(brand ? c.key === brand : page === 'products' || c.category === page)) return;
      c.products.forEach(function (p) {
        if (!p || typeof p.name !== 'string' || !p.name.trim() || typeof p.key !== 'string' ||
          !/^[a-z0-9-]+$/.test(p.key)) return;
        var id = c.key + '/' + p.key;
        if (seen.has(id)) return;
        seen.add(id);
        entries.push({ company: c, product: p, category: categories.get(c.category) || c.category || 'Other',
          family: p.category || 'Other products', series: c.key === 'seacraft' ? scooterSeries(p) : '' });
      });
    });
    if (fromLive) live = true;
    var previous = document.getElementById('product-directory');
    var expanded = new Set(previous ? Array.from(previous.querySelectorAll('details[open]')).map(function (d) { return d.dataset.category; }) : []);
    var section = el('section', undefined, 'product-directory');
    section.id = 'product-directory';
    section.setAttribute('aria-labelledby', 'product-directory-title');
    var wrap = el('div', undefined, 'wrap');
    var title = el('h2', 'Product directory');
    title.id = 'product-directory-title';
    wrap.append(title, el('p', count(entries.length) + ' · Browse by category and select a product for its details.', 'product-directory-intro'));
    var seriesOrder = ['Ghost', 'Future', 'GO'];
    function cardList(rows) {
        var list = el('ul', undefined, 'product-directory-list');
        rows.forEach(function (e) {
          var li = el('li');
          var a = el('a', undefined, 'product-directory-card');
          a.href = routes[e.company.key] + '#' + encodeURIComponent(e.product.key);
          a.setAttribute('aria-label', e.company.name + ' ' + e.product.name);
          var media = el('div', undefined, 'product-directory-thumb');
          var thumb = imageUrl(e.product.imageUrl);
          if (thumb) {
            var img = el('img', undefined, e.product.photo ? 'product-directory-thumb-photo' : undefined);
            if (e.product.srcset) {
              img.sizes = 'auto, 360px';
              img.srcset = e.product.srcset;
            }
            img.src = thumb;
            img.setAttribute('alt', '');
            img.setAttribute('loading', 'lazy');
            img.setAttribute('decoding', 'async');
            img.width = 720;
            img.height = 450;
            media.append(img);
          }
          a.append(media, el('span', e.product.name, 'product-directory-name'));
          li.append(a);
          var displayType = e.company.key === 'seacraft' && e.product.key === 'enc3' && e.product.name.toLowerCase().includes((e.product.type || '').toLowerCase()) ? '' : e.product.type;
          var meta = [brand ? '' : e.company.name, displayType].filter(Boolean).join(' · ');
          if (meta) a.append(el('span', meta, 'product-directory-meta'));
          list.append(li);
        });
        return list;
    }
    function families(items, parent, level) {
      groupBy(items, function (e) { return e.family; }).forEach(function (rows, name) {
        var block = el('div', undefined, 'product-directory-family');
        block.append(el(level, name + ' · ' + count(rows.length)));
        if (rows.some(function (e) { return e.series; })) {
          var grouped = groupBy(rows.filter(function (e) { return e.series; }), function (e) { return e.series; });
          var names = seriesOrder.filter(function (s) { return grouped.has(s); })
            .concat(Array.from(grouped.keys()).filter(function (s) { return !seriesOrder.includes(s); }));
          names.forEach(function (seriesName) {
            var subRows = grouped.get(seriesName);
            var sub = el('section', undefined, 'product-directory-series');
            sub.append(el('h4', seriesName + ' · ' + count(subRows.length)), cardList(subRows));
            block.append(sub);
          });
          var ungrouped = rows.filter(function (e) { return !e.series; });
          if (ungrouped.length) block.append(cardList(ungrouped));
        } else {
          block.append(cardList(rows));
        }
        parent.append(block);
      });
    }
    if (brand) families(entries, wrap, 'h3');
    else groupBy(entries, function (e) { return e.category; }).forEach(function (items, name) {
      var category = el('details', undefined, 'product-directory-category');
      category.dataset.category = name;
      category.open = previous ? expanded.has(name) : page !== 'products';
      category.append(el('summary', name + ' · ' + count(items.length)));
      families(items, category, 'h3');
      wrap.append(category);
    });
    if (!entries.length) wrap.append(el('p', 'No listed products.'));
    section.append(wrap);
    if (previous) previous.replaceWith(section);
    else hero.insertAdjacentElement('afterend', section);
    if (brand && window.location.hash) {
      try {
        var card = document.getElementById(decodeURIComponent(window.location.hash.slice(1)));
        if (card && typeof card.scrollIntoView === 'function') card.scrollIntoView();
      } catch (error) { /* Ignore malformed fragments. */ }
    }
  }
  function staticCatalogue(data) {
    if (!data || !data.companies || !data.company_profiles) return;
    render({ categories: data.categories, companies: Object.entries(data.companies).map(function (pair) {
      var profile = data.company_profiles[pair[0]];
      return { key: pair[0], name: profile.name, category: profile.category,
        products: pair[1].map(function (p) {
          return { key: p.id, name: p.name, category: p.category, type: p.type, photo: Boolean(p.photo),
            imageUrl: p.image ? 'assets/img/products/' + p.image : (profile.logo ? 'assets/img/companies/' + profile.logo : '') };
        }) };
    }) }, false);
  }
  document.addEventListener('sssb:catalogue', function (event) { render(event.detail, true); });
  // Only use the static directory when live hydration fails; never replace a live result.
  document.addEventListener('sssb:catalogue-unavailable', function () {
    if (!live && typeof fetch === 'function') fetch('assets/data/products.json?v=20261224-epjs-update')
      .then(function (r) { if (!r.ok) throw new Error('Directory unavailable'); return r.json(); })
      .then(function (data) { if (!live) staticCatalogue(data); })
      .catch(function () { /* Existing static cards remain available. */ });
  });
})();
