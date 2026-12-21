import DOMPurify from 'dompurify';

/** Reformat existing product facts only; never generate claims or specifications. */
export function formatProductDescription(html: string): string {
  const decoded = html.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  const clean = DOMPurify.sanitize(decoded, { FORBID_TAGS: ['meta'], FORBID_ATTR: ['style', 'id'] });
  const doc = new DOMParser().parseFromString(clean, 'text/html');
  const body = doc.body;

  // Pasted document exports often wrap paragraphs/lists in heading elements.
  body.querySelectorAll('h1,h2,h3,h4,h5,h6').forEach(heading => {
    if (heading.querySelector('ul,ol,table')) {
      heading.replaceWith(...Array.from(heading.childNodes));
    } else if ((heading.textContent?.trim().length ?? 0) > 120) {
      const paragraph = doc.createElement('p');
      paragraph.innerHTML = heading.innerHTML;
      heading.replaceWith(paragraph);
    }
  });

  // Turn a labeled specification list into a compact table, retaining every value.
  body.querySelectorAll('h1,h2,h3,h4,h5,h6').forEach(heading => {
    if (!/specifications?|স্পেসিফিকেশন/i.test(heading.textContent ?? '')) return;
    const sibling = heading.nextElementSibling;
    const list = sibling?.matches('ul,ol') ? sibling : sibling?.querySelector('ul,ol');
    if (!list) return;
    const rows = Array.from(list.children).map(item => {
      const text = item.textContent?.trim() ?? '';
      const separator = text.indexOf(':');
      return separator > 0 ? [text.slice(0, separator).trim(), text.slice(separator + 1).trim()] : null;
    });
    if (!rows.length || rows.some(row => row === null)) return;
    const table = doc.createElement('table');
    const tbody = doc.createElement('tbody');
    rows.forEach(row => {
      if (!row) return;
      const tr = doc.createElement('tr');
      const th = doc.createElement('th');
      th.scope = 'row'; th.textContent = row[0];
      const td = doc.createElement('td'); td.textContent = row[1];
      tr.append(th, td); tbody.append(tr);
    });
    table.append(tbody); list.replaceWith(table);
  });

  // Lead with the product's existing Bangla benefits, not generic invented copy.
  const benefits = Array.from(body.querySelectorAll('ul,ol')).find(list =>
    /[\u0980-\u09ff]/.test(list.textContent ?? '') &&
    !/গ্যারান্টি|guarantee|৳/i.test(list.textContent ?? ''));
  if (benefits) {
    const group = doc.createElement('div');
    group.append(benefits);
    const specHeading = Array.from(body.querySelectorAll('h1,h2,h3,h4,h5,h6'))
      .find(heading => /specifications?|স্পেসিফিকেশন/i.test(heading.textContent ?? ''));
    const specTable = specHeading?.nextElementSibling;
    if (specHeading && (specTable?.matches('table') || specTable?.querySelector('table'))) {
      group.append(specHeading);
      if (specTable) group.append(specTable);
    }
    body.prepend(group);
  }
  body.querySelectorAll('img').forEach(image => {
    image.loading = 'lazy'; image.decoding = 'async';
  });
  return body.innerHTML;
}

export function hasPublishedReviews(reviewCount: number | undefined): boolean {
  return typeof reviewCount === 'number' && reviewCount > 0;
}