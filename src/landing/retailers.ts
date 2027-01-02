// Built-in copy of the retailer directory. The landing page normally reads the live list that admins manage;
// this copy is shown in local demo mode and when the live list cannot be loaded.
// Retailer source directory shown on the landing page. These are places to research prices, not partners,
// connected feeds or verified prices. An international brand is not one global price list: each entry is
// tied to its own country storefront.
export type SourceStatus = 'directory-only' | 'pending' | 'connected' | 'blocked';
export interface RetailerSource { id: string; name: string; monogram: string; country: string; url: string; note: string; status: SourceStatus }
export const RETAILER_SOURCES: RetailerSource[] = [
  { id: 'home-depot-us', name: 'The Home Depot', monogram: 'HD', country: 'US', url: 'https://www.homedepot.com/', note: 'Building materials for your selected US store. Price and availability depend on local pickup or delivery.', status: 'directory-only' },
  { id: 'lowes-us', name: 'Lowe’s', monogram: 'L', country: 'US', url: 'https://www.lowes.com/c/building-supplies', note: 'Lumber, roofing and building supplies. Match your material grade, size and serving store.', status: 'directory-only' },
  { id: 'bq-gb', name: 'B&Q', monogram: 'B&Q', country: 'GB', url: 'https://www.diy.com/departments/building-supplies/DIY762928.cat', note: 'Timber, masonry and UK building supplies. Check pack quantity, seller, VAT and delivery.', status: 'directory-only' },
  { id: 'leroy-fr', name: 'Leroy Merlin', monogram: 'LM', country: 'FR', url: 'https://www.leroymerlin.fr/produits/materiaux/', note: 'Materials for projects in France. Match the product specification, seller and delivery location.', status: 'directory-only' },
  { id: 'hornbach-de', name: 'HORNBACH', monogram: 'H', country: 'DE', url: 'https://www.hornbach.de/c/baustoffe/S594/', note: 'Building materials in Germany. Compare equivalent units and check VAT and delivery.', status: 'directory-only' },
  { id: 'kofori-gh', name: 'K. Ofori', monogram: 'KO', country: 'GH', url: 'https://koforiltd.com/', note: 'Ghana building-material supplier. A quote-only or unpriced product stays unpriced until evidence is available.', status: 'directory-only' },
];
export const retailersFor = (sources: RetailerSource[], country: string) => sources.filter((r) => r.country === country);
/** Key under which the landing page remembers the chosen project country until a project is created. */
export const START_COUNTRY_KEY = 'buildscope:start-country';
/** Same for the optional city or town typed next to it. It becomes the new project's region. */
export const START_PLACE_KEY = 'buildscope:start-place';
