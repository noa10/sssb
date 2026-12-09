(function () {
  'use strict';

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
    return companies.find(function (company) { return company.url === href; }) || null;
  }

  function categoryByPage(categories, href) {
    return categories.find(function (category) { return category.url === href; }) || null;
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
      var spans = link.querySelectorAll(':scope > span');
      if (!spans.length) return;
      var label = spans[spans.length - 1];
      var text = plural(category.productCount, 'individual product', 'individual products') + ' ';
      var first = label.firstChild;
      if (first && first.nodeType === 3) first.nodeValue = text;
      else label.textContent = text;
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
      image.src = product.imageUrl;
      image.width = 720;
      image.height = 452;
      image.alt = company.name + ' ' + product.name;
      image.loading = 'lazy';
      media.append(image);
    } else {
      media.classList.add('product-detail-media--placeholder');
      media.append(node('span', '', company.name));
    }

    var body = node('div', 'product-detail-body');
    body.append(node('span', 'product-detail-type', count(index + 1) + ' / ' + product.type));
    var title = node('h3', '', product.name);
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
        products: company.products.filter(function (product) { return product.category === name; })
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

  function hydrateCompany(catalogue) {
    var companyKey = document.body.getAttribute('data-company');
    if (!companyKey) return;
    var company = catalogue.companies.find(function (item) { return item.key === companyKey; });
    if (!company) return;

    var section = document.getElementById('products');
    if (!section) return;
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

    var index = section.querySelector('.company-product-index');
    if (index) {
      index.replaceChildren();
      // List products directly unless the range is large; category links alone hide direct
      // product anchors, and a single category would make the whole index one page-top link.
      var listProducts = !groups.length || orderedProducts.length <= 12;
      if (listProducts) {
        orderedProducts.forEach(function (product) {
          var link = node('a', '', product.name);
          link.href = '#' + product.key;
          index.append(link);
        });
        index.setAttribute('aria-label', company.name + ' products');
      } else {
        groups.forEach(function (group, groupIndex) {
          var link = node('a', '', group.name);
          link.href = '#product-category-' + groupIndex;
          index.append(link);
        });
        index.setAttribute('aria-label', company.name + ' product categories');
      }
      index.hidden = !company.products.length;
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
        var categoryGrid = node('div', 'company-products-grid company-products-grid--category');
        group.products.forEach(function (product) {
          categoryGrid.append(productArticle(product, company, positions.get(product.key)));
        });
        category.append(categoryHeading, categoryGrid);
        grid.append(category);
      });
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
    document.dispatchEvent(new CustomEvent('sssb:catalogue', { detail: catalogue }));
  }

  var controller = new AbortController();
  var timer = setTimeout(function () { controller.abort(); }, 5000);
  fetch('/api/catalogue', { headers: { Accept: 'application/json' }, credentials: 'same-origin', signal: controller.signal })
    .then(function (response) {
      if (!response.ok) throw new Error('Catalogue unavailable');
      return response.json();
    })
    .then(hydrate)
    .catch(function () { /* Keep the static catalogue as the fallback. */ })
    .finally(function () { clearTimeout(timer); });
})();
