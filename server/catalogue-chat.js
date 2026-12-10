'use strict';

// Broad requests for the whole range are answered from the published catalogue. Keyword search
// retrieves six chunks, so it cannot list every product across all companies. The range noun must
// end the request (allowing a trailing "please" or punctuation) so targeted questions such as
// "show me the product MC-4 specs" or "show me the products from JFD" still go to retrieval.
const CATALOGUE_REQUEST = new RegExp([
  /\b(?:all|every|full|complete|entire)\s+(?:of\s+)?(?:the\s+|your\s+)?(?:products?|catalogue|catalog)(?:\s+please)?\s*(?:[.!?]+)?\s*$/,
  /\b(?:list|show|see|view)\s+(?:me\s+)?(?:all\s+)?(?:of\s+)?(?:the\s+|your\s+)?(?:products?|catalogue|catalog)(?:\s+please)?\s*(?:[.!?]+)?\s*$/,
  /\b(?:what|which)\s+(?:products?|items?)\s+(?:do|can)\s+you\s+(?:have|sell|offer|supply|provide|show|list)\b/,
  /\bwhat\s+do\s+you\s+(?:sell|offer|supply|provide)\b/,
  /\b(?:products?|catalogue|catalog)\s+(?:list|overview)\b/,
  /\beverything\s+you\s+(?:sell|offer|supply|provide)\b/,
  /\b(?:tell|ask)\s+me\s+about\s+(?:your|the)\s+(?:products?|catalogue|catalog)(?:\s+please)?\s*(?:[.!?]+)?\s*$/,
  /\b(?:your|the)\s+(?:product\s+range|range\s+of\s+products)\b/
].map((pattern) => pattern.source).join('|'), 'i');

function catalogueRequest(message) {
  return CATALOGUE_REQUEST.test(String(message || ''));
}

function catalogueAnswer(catalogue) {
  const companies = (catalogue?.companies || [])
    .map((company) => ({
      name: String(company.name || '').trim(),
      products: (company.products || [])
        .filter((product) => typeof product.pageUrl === 'string' && /^\/[a-z0-9-]+\.html#[a-z0-9-]+$/.test(product.pageUrl))
        .map((product) => String(product.name || '').trim())
        .filter(Boolean)
    }))
    .filter((company) => company.name && company.products.length);
  if (!companies.length) return null;
  const lines = ['Here are the products in our catalogue:'];
  for (const company of companies) {
    lines.push('', `**${company.name}**`);
    for (const product of company.products) {
      // Short names such as GO! need the company beside them for the chat product card.
      const compact = product.replace(/\s/g, '');
      lines.push(`- ${compact.length < 4 && !/\d/.test(compact) ? `${company.name} ${product}` : product}`);
    }
  }
  return lines.join('\n').slice(0, 5000);
}

module.exports = { catalogueRequest, catalogueAnswer };
