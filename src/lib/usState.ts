/**
 * USPS state and territory codes. Helly Hansen drop-ship carts expect the
 * 2-letter form. Seller Central sometimes sends the full name ("New York").
 * Keep the name list aligned with frontend/src/lib/usState.ts.
 */

const NAME_TO_CODE: ReadonlyArray<readonly [string, string]> = [
  ['Alabama', 'AL'],
  ['Alaska', 'AK'],
  ['Arizona', 'AZ'],
  ['Arkansas', 'AR'],
  ['California', 'CA'],
  ['Colorado', 'CO'],
  ['Connecticut', 'CT'],
  ['Delaware', 'DE'],
  ['District of Columbia', 'DC'],
  ['Florida', 'FL'],
  ['Georgia', 'GA'],
  ['Hawaii', 'HI'],
  ['Idaho', 'ID'],
  ['Illinois', 'IL'],
  ['Indiana', 'IN'],
  ['Iowa', 'IA'],
  ['Kansas', 'KS'],
  ['Kentucky', 'KY'],
  ['Louisiana', 'LA'],
  ['Maine', 'ME'],
  ['Maryland', 'MD'],
  ['Massachusetts', 'MA'],
  ['Michigan', 'MI'],
  ['Minnesota', 'MN'],
  ['Mississippi', 'MS'],
  ['Missouri', 'MO'],
  ['Montana', 'MT'],
  ['Nebraska', 'NE'],
  ['Nevada', 'NV'],
  ['New Hampshire', 'NH'],
  ['New Jersey', 'NJ'],
  ['New Mexico', 'NM'],
  ['New York', 'NY'],
  ['North Carolina', 'NC'],
  ['North Dakota', 'ND'],
  ['Ohio', 'OH'],
  ['Oklahoma', 'OK'],
  ['Oregon', 'OR'],
  ['Pennsylvania', 'PA'],
  ['Rhode Island', 'RI'],
  ['South Carolina', 'SC'],
  ['South Dakota', 'SD'],
  ['Tennessee', 'TN'],
  ['Texas', 'TX'],
  ['Utah', 'UT'],
  ['Vermont', 'VT'],
  ['Virginia', 'VA'],
  ['Washington', 'WA'],
  ['West Virginia', 'WV'],
  ['Wisconsin', 'WI'],
  ['Wyoming', 'WY'],
  ['American Samoa', 'AS'],
  ['Guam', 'GU'],
  ['Northern Mariana Islands', 'MP'],
  ['Puerto Rico', 'PR'],
  ['Virgin Islands', 'VI'],
  ['U.S. Virgin Islands', 'VI'],
  ['US Virgin Islands', 'VI'],
  ['Washington DC', 'DC'],
  ['Washington, D.C.', 'DC'],
  ['Washington, DC', 'DC'],
  ['D.C.', 'DC'],
  ['Armed Forces Americas', 'AA'],
  ['Armed Forces Europe', 'AE'],
  ['Armed Forces Pacific', 'AP'],
];

const CODES = new Set<string>([
  'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'DC', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA',
  'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR',
  'PA', 'RI', 'SC', 'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY', 'AS', 'GU', 'MP', 'PR', 'VI', 'AA',
  'AE', 'AP',
]);

function stateKey(value: string): string {
  return value
    .trim()
    .toUpperCase()
    .replace(/\./g, '')
    .replace(/,/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/ STATE$/, '')
    .trim();
}

const NAMES = new Map<string, string>();
for (const [name, code] of NAME_TO_CODE) {
  NAMES.set(stateKey(name), code);
}

/** Blank country counts as US. Seller Central fills US, and this pipeline drop-ships there. */
export function isUsCountry(country: string | null | undefined): boolean {
  const key = (country ?? '')
    .trim()
    .toUpperCase()
    .replace(/\./g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return key === '' || key === 'US' || key === 'USA' || key === 'UNITED STATES';
}

/** True only for a raw 2-letter USPS code, any case. "New York" and "N.Y." are not abbreviations. */
export function isUspsAbbreviation(value: string | null | undefined): boolean {
  const raw = (value ?? '').trim().toUpperCase();
  return /^[A-Z]{2}$/.test(raw) && CODES.has(raw);
}

/** USPS code for a 2-letter code or a known full name. Null when it is not a US state we recognize. */
export function uspsStateCode(value: string | null | undefined): string | null {
  const key = stateKey(value ?? '');
  if (!key) return null;
  if (CODES.has(key)) return key;
  return NAMES.get(key) ?? null;
}

/**
 * State value to post on a Helly Hansen cart. Known US names become the 2-letter code.
 * Order details stay as Seller Central sent them. Non-US regions are left alone.
 */
export function stateForCart(state: string | null | undefined, country: string | null | undefined): string {
  const raw = (state ?? '').trim();
  if (!isUsCountry(country)) return raw;
  return uspsStateCode(raw) ?? raw;
}
