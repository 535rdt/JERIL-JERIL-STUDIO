/**
 * Filters saved catalog items by article, colour, brand title, MRP, or manufacturer.
 */
export function filterCatalogItems(catalog, query) {
  const list = Array.isArray(catalog) ? catalog : [];
  const q = String(query || '').trim().toLowerCase();
  if (!q) return list;

  return list.filter((item) => {
    const haystack = [
      item.article,
      item.colourName,
      item.brandTitle,
      item.mrp,
      item.manufacturer,
      item.subtitle,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}
