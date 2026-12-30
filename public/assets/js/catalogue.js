(function (createRenderer) {
  if (typeof module === 'object' && module.exports) module.exports = createRenderer;
  else createRenderer(window, false);
})(function (window, server) {
  'use strict';
  var document = window.document;

  function productAlt(company, product) {
    var family = /\/seacraft-(future|ghost)\.png(?:\?|$)/i.exec(product.imageUrl);
    if (family) return 'Seacraft ' + (family[1] === 'future' ? 'Future' : 'Ghost') + ' underwater scooter family illustration';
    var brand = company.name.split(' (')[0];
    if (/\/assets\/img\/companies\//.test(product.imageUrl)) return brand + ' logo';
    var model = product.name.toLowerCase().startsWith(brand.toLowerCase()) ? product.name : brand + ' ' + product.name;
    var type = (product.type || '').replace(/^JFD Cowan /, '');
    return !type || model.toLowerCase().includes(type.toLowerCase()) ? model : model + ' — ' + type;
  }

  function count(value) {
    var number = Number(value) || 0;
    return number < 10 ? '0' + number : String(number);
  }

  function plural(value, singular, many) {
    return count(value) + ' ' + (Number(value) === 1 ? singular : many);
  }

  function node(tag, className, text) {
    var element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function companyByPage(companies, href) {
    return companies.find(function (company) { return company.url === href || pagePath(company.url) === href; }) || null;
  }

  function categoryByPage(categories, href) {
    return categories.find(function (category) { return category.url === href || pagePath(category.url) === href; }) || null;
  }

  function updateHeaderCounts(catalogue) {
    catalogue.categories.forEach(function (category) {
      var label = plural(category.companyCount, 'company', 'companies') + ' · ' + plural(category.productCount, 'product', 'products');
      document.querySelectorAll('.dropdown-link[data-nav="' + category.id + '"] small').forEach(function (element) {
        element.textContent = label;
      });
    });
  }

  function updateStats(catalogue) {
    document.querySelectorAll('[data-catalogue-stat]').forEach(function (element) {
      var key = element.getAttribute('data-catalogue-stat');
      if (key === 'categories') element.textContent = count(catalogue.totals.categories);
      if (key === 'companies') element.textContent = count(catalogue.totals.companies);
      if (key === 'products') element.textContent = count(catalogue.totals.products);
    });
    var word = document.querySelector('[data-catalogue-product-word]');
    if (word) word.textContent = String(catalogue.totals.products);
  }

  function updateCompanyCards(catalogue) {
    document.querySelectorAll('a.company-card[href]').forEach(function (card) {
      var company = companyByPage(catalogue.companies, card.getAttribute('href'));
      if (!company) return;
      var heading = card.querySelector('h3');
      if (heading) heading.textContent = company.name;
      var label = card.querySelector('.catalogue-model-count');
      if (label) label.textContent = plural(company.productCount, 'individual product', 'individual products') + ' · View details';
    });
  }

  function updateCompanyNames(catalogue) {
    document.querySelectorAll('a[data-company]').forEach(function (element) {
      var company = catalogue.companies.find(function (item) { return item.key === element.getAttribute('data-company'); });
      if (company) element.textContent = company.name;
    });
    document.querySelectorAll('.catalogue-brand-strip a[href]').forEach(function (link) {
      var company = companyByPage(catalogue.companies, link.getAttribute('href'));
      var label = link.querySelector('span');
      if (company && label) label.textContent = company.name;
    });
  }

  function updateCategorySummaries(catalogue) {
    var page = document.body.getAttribute('data-page');
    if (page === 'products' || page === 'home' || !page) return;
    var category = catalogue.categories.find(function (item) { return item.id === page; });
    if (!category) return;
    document.querySelectorAll('.directory-heading .kicker, .directory-hero-copy .kicker, [data-category-summary]').forEach(function (element) {
      element.textContent = plural(category.companyCount, 'company', 'companies') + ' · ' + plural(category.productCount, 'individual product', 'individual products');
    });
  }

  function updateCataloguePageLinks(catalogue) {
    document.querySelectorAll('.catalogue-page-link-grid a[href]').forEach(function (link) {
      var category = categoryByPage(catalogue.categories, link.getAttribute('href'));
      if (!category) return;
      var label = link.querySelector('[data-product-count]');
      if (!label) return;
      var text = plural(category.productCount, 'individual product', 'individual products') + ' ';
      var first = label.firstChild;
      if (first && first.nodeType === 3) first.nodeValue = text;
      else label.prepend(text);
    });
  }

  function updateGroupHeadings(catalogue) {
    document.querySelectorAll('.catalogue-group-heading').forEach(function (heading) {
      var link = heading.querySelector('a[href]');
      var category = link ? categoryByPage(catalogue.categories, link.getAttribute('href')) : null;
      if (!category) return;
      var eyebrow = heading.querySelector('.eyebrow');
      if (!eyebrow) return;
      var index = catalogue.categories.indexOf(category);
      eyebrow.textContent = count(index + 1) + ' / ' + plural(category.companyCount, 'company', 'companies') + ' / ' + plural(category.productCount, 'product', 'products');
    });
  }

  function updateHomeCards(catalogue) {
    document.querySelectorAll('.cap-card[href]').forEach(function (card) {
      var category = categoryByPage(catalogue.categories, card.getAttribute('href'));
      if (!category) return;
      var topline = card.querySelector('.cap-topline .num');
      if (!topline) return;
      var index = catalogue.categories.indexOf(category);
      topline.textContent = count(index + 1) + ' / ' + plural(category.companyCount, 'company', 'companies');
    });
  }

  function productArticle(product, company, index) {
    var article = node('article', 'product-detail-card');
    article.id = product.key;
    article.setAttribute('aria-labelledby', product.key + '-title');

    var media = node('div', 'product-detail-media' + (product.photo ? ' product-detail-media--photo' : ''));
    if (product.imageUrl) {
      var image = document.createElement('img');
      if (product.srcset) {
        image.sizes = 'auto, (min-width: 1024px) 50vw, 100vw';
        image.srcset = product.srcset;
      }
      image.src = product.imageUrl;
      image.width = 720;
      image.height = 452;
      image.alt = productAlt(company, product);
      image.loading = 'lazy';
      image.decoding = 'async';
      media.append(image);
    } else {
      media.classList.add('product-detail-media--placeholder');
      media.append(node('span', '', company.name));
    }

    var body = node('div', 'product-detail-body');
    var displayType = company.key === 'seacraft' && product.key === 'enc3' && product.name.toLowerCase().includes(product.type.toLowerCase()) ? (product.category || 'Navigation') : product.type;
    body.append(node('span', 'product-detail-type', count(index + 1) + ' / ' + displayType));
    var title = node('h3');
    var link = node('a', 'product-permalink', product.name);
    link.href = productPath(company, product);
    title.append(link);
    title.id = product.key + '-title';
    body.append(title);
    body.append(node('p', 'product-detail-summary', product.summary));

    if (product.descriptionHtml) {
      var rich = node('div', 'product-rich-text');
      // The server sanitizes this HTML before it is stored and again before it is served.
      rich.innerHTML = product.descriptionHtml;
      body.append(rich);
    }

    if (product.specs.length) {
      var specs = node('dl', 'product-specs');
      product.specs.forEach(function (spec) {
        var row = document.createElement('div');
        row.append(node('dt', '', spec.label), node('dd', '', spec.value));
        specs.append(row);
      });
      body.append(specs);
    }
    if (product.specNote) body.append(node('p', 'product-spec-note', product.specNote));

    if (product.features.length) {
      body.append(node('p', 'product-features-title', 'Key features'));
      var features = node('ul', 'product-features');
      product.features.forEach(function (feature) { features.append(node('li', '', feature)); });
      body.append(features);
    }

    var actions = node('div', 'product-detail-actions');
    var enquiry = node('a', 'btn btn--outline', 'Product enquiry');
    enquiry.href = product.enquiryUrl;
    enquiry.setAttribute('aria-label', 'Enquire about ' + company.name + ' ' + product.name);
    actions.append(enquiry);
    if (product.sourceUrl) {
      var source = node('a', 'text-link', 'Manufacturer reference');
      source.href = product.sourceUrl;
      source.target = '_blank';
      source.rel = 'noopener noreferrer';
      actions.append(source);
    }
    body.append(actions);
    article.append(media, body);
    return article;
  }

  function productGroups(company) {
    var categories = Array.isArray(company.productCategories) ? company.productCategories : [];
    var groups = categories.map(function (name) {
      return {
        name: name,
        products: company.key === 'seacraft' && name === 'Scooters'
          ? orderScooterProducts(company.products.filter(function (product) { return product.category === name; }))
          : company.products.filter(function (product) { return product.category === name; })
      };
    }).filter(function (group) { return group.products.length; });
    if (!groups.length) return [];
    var groupedKeys = new Set(groups.reduce(function (keys, group) {
      return keys.concat(group.products.map(function (product) { return product.key; }));
    }, []));
    var remaining = company.products.filter(function (product) { return !groupedKeys.has(product.key); });
    if (remaining.length) groups.push({ name: 'Other products', products: remaining });
    return groups;
  }

  function scooterSeries(product) {
    if (product.category !== 'Scooters') return '';
    if (/^ghost/i.test(product.name)) return 'Ghost';
    if (/^future\b/i.test(product.name) || /^air-travel\b/i.test(product.name)) return 'Future';
    if (/^go!?$/i.test(product.name)) return 'GO';
    return '';
  }

  function scooterSeriesGroups(products) {
    var order = ['Ghost', 'Future', 'GO'];
    var subgroups = [];
    order.forEach(function (name) {
      var rows = products.filter(function (product) { return scooterSeries(product) === name; });
      if (rows.length) subgroups.push({ name: name, products: rows });
    });
    var rest = products.filter(function (product) { return !scooterSeries(product); });
    if (rest.length) subgroups.push({ name: '', products: rest });
    return subgroups;
  }

  function orderScooterProducts(products) {
    return scooterSeriesGroups(products).reduce(function (all, group) {
      return all.concat(group.products);
    }, []);
  }

  function scrollIndexLinkIntoView(track, link) {
    if (!track || !link || track.scrollWidth <= track.clientWidth) return;
    var linkRect = link.getBoundingClientRect();
    var trackRect = track.getBoundingClientRect();
    if (linkRect.left >= trackRect.left && linkRect.right <= trackRect.right) return;
    var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    track.scrollBy({
      left: linkRect.left - trackRect.left - 12,
      behavior: reduceMotion ? 'auto' : 'smooth'
    });
  }

  function wireProductIndex(nav, track, targets) {
    var links = Array.prototype.slice.call(track.querySelectorAll('[data-index-target]'));
    var current = '';

    function activate(targetId) {
      if (!targetId || targetId === current) return;
      current = targetId;
      links.forEach(function (link) {
        if (link.getAttribute('data-index-target') === targetId) {
          link.setAttribute('aria-current', 'location');
          scrollIndexLinkIntoView(track, link);
        } else {
          link.removeAttribute('aria-current');
        }
      });
    }

    links.forEach(function (link) {
      link.addEventListener('click', function () {
        activate(link.getAttribute('data-index-target'));
      });
    });

    if (!targets.length) return;
    activate(targets[0].id);
    var ticking = false;

    function update() {
      ticking = false;
      var threshold = nav.getBoundingClientRect().bottom + 56;
      var active = targets[0];
      targets.forEach(function (target) {
        if (target.getBoundingClientRect().top <= threshold) active = target;
      });
      activate(active.id);
    }

    function schedule() {
      if (ticking) return;
      ticking = true;
      if (window.requestAnimationFrame) window.requestAnimationFrame(update);
      else update();
    }

    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    update();
  }

  function buildProductIndex(nav, company, groups, orderedProducts) {
    nav.replaceChildren();
    nav.classList.toggle('company-product-index--grouped', groups.length > 0);

    var bar = node('div', 'company-product-index-bar');
    var label = node('div', 'company-product-index-label');
    label.append(
      node('span', 'company-product-index-kicker', groups.length ? 'Browse categories' : 'Browse products'),
      node('strong', 'company-product-index-title', groups.length
        ? plural(groups.length, 'category', 'categories')
        : plural(orderedProducts.length, 'product', 'products'))
    );
    bar.append(label);

    var track = node('div', 'company-product-index-track');
    var targetIds = [];
    if (groups.length) {
      groups.forEach(function (group, groupIndex) {
        var targetId = 'product-category-' + groupIndex;
        var link = node('a', 'company-product-index-link');
        link.href = '#' + targetId;
        link.setAttribute('data-index-target', targetId);
        link.append(
          node('span', 'company-product-index-number', count(groupIndex + 1)),
          node('span', 'company-product-index-name', group.name),
          node('span', 'company-product-index-count', count(group.products.length))
        );
        track.append(link);
        targetIds.push(targetId);
      });
      bar.append(track);

      var details = node('details', 'company-product-index-jump');
      var summary = node('summary', 'company-product-index-summary');
      summary.append(node('span', 'company-product-index-summary-label', 'All products'));
      details.append(summary);

      var menu = node('div', 'company-product-index-menu');
      groups.forEach(function (group) {
        var groupBlock = node('div', 'company-product-index-menu-group');
        var groupTitle = node('p', 'company-product-index-menu-title');
        groupTitle.append(
          node('span', '', group.name),
          node('span', '', count(group.products.length))
        );
        groupBlock.append(groupTitle);
        group.products.forEach(function (product) {
          var productLink = node('a', 'company-product-index-menu-link');
          productLink.href = '#' + product.key;
          productLink.setAttribute('data-index-target', product.key);
          productLink.append(node('span', '', product.name));
          groupBlock.append(productLink);
        });
        menu.append(groupBlock);
      });
      details.append(menu);
      bar.append(details);
      nav.append(bar);

      details.addEventListener('click', function (event) {
        if (event.target.closest('a')) details.open = false;
      });
      document.addEventListener('click', function (event) {
        if (details.open && !details.contains(event.target)) details.open = false;
      });
    } else {
      orderedProducts.forEach(function (product, productIndex) {
        var link = node('a', 'company-product-index-link company-product-index-link--product');
        link.href = '#' + product.key;
        link.setAttribute('data-index-target', product.key);
        link.append(
          node('span', 'company-product-index-number', count(productIndex + 1)),
          node('span', 'company-product-index-name', product.name)
        );
        track.append(link);
        targetIds.push(product.key);
      });
      bar.append(track);
      nav.append(bar);
    }

    nav.setAttribute('aria-label', company.name + (groups.length ? ' product categories' : ' products'));
    var targets = targetIds.map(function (targetId) {
      return document.getElementById(targetId);
    }).filter(Boolean);
    if (!server) wireProductIndex(nav, track, targets);
  }

  function compareBoats(company, section) {
    var previous = section.querySelector('[data-boat-comparison]');
    if (previous) previous.remove();
    var comparison = node('p', 'boat-comparison');
    comparison.setAttribute('data-boat-comparison', '');
    var countModels = 0;
    ['open-55', 'pro-55', 'pro-65'].forEach(function (key) {
      var model = company.products.find(function (product) { return product.key === key; });
      if (!model) return;
      var specs = new Map(model.specs.map(function (spec) { return [spec.label, spec.value]; }));
      var capacity = specs.get('Maximum persons') || specs.get('Maximum capacity');
      var power = specs.get('Maximum power');
      var tank = specs.get('Fuel tank');
      if (!capacity || !power || !tank) return;
      var link = node('a', '', model.name);
      link.href = productPath(company, model);
      if (countModels) comparison.append(document.createElement('br'));
      countModels++;
      comparison.append(link, ' — up to ' + capacity.replace(/^(\d+)$/, '$1 persons') +
        ', ' + power + ' maximum, ' + tank.replace(/ l$/, ' L') + ' fuel tank.');
    });
    if (countModels >= 2) section.querySelector('.company-section-heading').append(comparison);
  }

  function hydrateCompany(catalogue) {
    var companyKey = document.body.getAttribute('data-company');
    if (!companyKey) return;
    var company = catalogue.companies.find(function (item) { return item.key === companyKey; });
    if (!company) return;

    var section = document.getElementById('products');
    if (!section) return;
    if (companyKey === 'zodiac-nautic' && section.querySelector('.company-section-heading')) compareBoats(company, section);
    var groups = productGroups(company);
    var orderedProducts = groups.length
      ? groups.reduce(function (products, group) { return products.concat(group.products); }, [])
      : company.products;
    var positions = new Map(orderedProducts.map(function (product, position) { return [product.key, position]; }));
    var heading = section.querySelector('.company-section-heading .eyebrow');
    if (heading) {
      heading.textContent = 'Individual products / ' + count(company.productCount) + ' ' + (company.productCount === 1 ? 'model' : 'models')
        + (groups.length ? ' · ' + plural(groups.length, 'category', 'categories') : '');
    }

    var grid = section.querySelector('.company-products-grid');
    if (!grid) return;
    grid.classList.toggle('company-products-grid--grouped', groups.length > 0);
    grid.replaceChildren();
    if (!company.products.length) {
      grid.append(node('p', 'catalogue-empty', 'No published products are listed for this company yet.'));
    } else if (!groups.length) {
      company.products.forEach(function (product) {
        grid.append(productArticle(product, company, positions.get(product.key)));
      });
    } else {
      groups.forEach(function (group, groupIndex) {
        var category = node('section', 'product-category');
        category.setAttribute('aria-labelledby', 'product-category-' + groupIndex);
        var categoryHeading = node('div', 'product-category-heading');
        categoryHeading.append(
          node('span', 'product-category-index', count(groupIndex + 1) + ' / ' + plural(group.products.length, 'product', 'products')),
          node('h3', '', group.name),
          node('span', 'product-category-count', plural(group.products.length, 'product', 'products'))
        );
        categoryHeading.querySelector('h3').id = 'product-category-' + groupIndex;
        category.append(categoryHeading);
        if (companyKey === 'seacraft' && group.name === 'Scooters') {
          scooterSeriesGroups(group.products).forEach(function (series) {
            var seriesGrid = node('div', 'company-products-grid company-products-grid--category');
            series.products.forEach(function (product) {
              seriesGrid.append(productArticle(product, company, positions.get(product.key)));
            });
            if (!series.name) {
              category.append(seriesGrid);
              return;
            }
            var seriesBlock = node('div', 'product-series');
            var seriesTitle = node('h4', 'product-series-title', series.name + ' · ' + series.products.length + ' ' + (series.products.length === 1 ? 'product' : 'products'));
            seriesBlock.append(seriesTitle, seriesGrid);
            category.append(seriesBlock);
          });
        } else {
          var categoryGrid = node('div', 'company-products-grid company-products-grid--category');
          group.products.forEach(function (product) {
            categoryGrid.append(productArticle(product, company, positions.get(product.key)));
          });
          category.append(categoryGrid);
        }
        grid.append(category);
      });
    }

    var index = section.querySelector('.company-product-index');
    if (index) {
      buildProductIndex(index, company, groups, orderedProducts);
      index.hidden = !company.products.length;
    }

    if (window.location.hash) {
      try {
        var target = document.getElementById(decodeURIComponent(window.location.hash.slice(1)));
        if (target) target.scrollIntoView();
      } catch (error) { /* Ignore malformed fragments. */ }
    }
  }

  function hydrate(catalogue) {
    if (!catalogue || !Array.isArray(catalogue.companies) || !Array.isArray(catalogue.categories) || !catalogue.totals) return;
    updateHeaderCounts(catalogue);
    updateCataloguePageLinks(catalogue);
    updateStats(catalogue);
    updateCompanyNames(catalogue);
    updateCompanyCards(catalogue);
    updateCategorySummaries(catalogue);
    updateGroupHeadings(catalogue);
    updateHomeCards(catalogue);
    hydrateCompany(catalogue);
    if (!server) document.dispatchEvent(new CustomEvent('sssb:catalogue', { detail: catalogue }));
  }

  const pageNames = new Map([
    ['index.html', '/'], ['diving-equipments.html', '/diving-systems'],
    ['inflatable-boats.html', '/marine-craft-systems'], ['parachute-systems.html', '/airborne-system'],
    ['other-tradings.html', '/products']
  ]);

  function pagePath(page) {
    return pageNames.get(page) || '/' + page.replace(/\.html$/, '');
  }

  const models = new Map([
    ['jfd/stealth-cc', 'stealth-cdlse'], ['seacraft/future-1000', 'future-bx1000'],
    ['seacraft/ghost-2000', 'ghost-bx2000'], ['fxc/model-12000', '12000-25'],
    ['safe-at-sea/grx', 'guardrunnerx']
  ]);

  function productSlug(company, key) {
    return models.get(company + '/' + key) || key;
  }

  function productPath(company, product) {
    return '/products/' + encodeURIComponent(company.key) + '/' + encodeURIComponent(productSlug(company.key, product.key));
  }

  if (server) return { hydrate, productArticle, productAlt, productPath, productSlug, pagePath, models };

  var controller = new AbortController();
  var timer = setTimeout(function () { controller.abort(); }, 5000);
  fetch('/api/catalogue', { headers: { Accept: 'application/json' }, credentials: 'same-origin', signal: controller.signal })
    .then(function (response) {
      if (!response.ok) throw new Error('Catalogue unavailable');
      return response.json();
    })
    .then(hydrate)
    .catch(function () { document.dispatchEvent(new CustomEvent('sssb:catalogue-unavailable')); })
    .finally(function () { clearTimeout(timer); });
});
