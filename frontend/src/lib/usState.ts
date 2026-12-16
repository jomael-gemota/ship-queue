/**
 * USPS state and territory codes. Same map as src/lib/usState.ts.
 * Helly Hansen carts expect the 2-letter form. Seller Central sometimes sends the full name.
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
]

const CODES = new Set<string>([
  'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'DC', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA',
  'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR',
  'PA', 'RI', 'SC', 'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY', 'AS', 'GU', 'MP', 'PR', 'VI', 'AA',
  'AE', 'AP',
])

function stateKey(value: string): string {
  return value
    .trim()
    .toUpperCase()
    .replace(/\./g, '')
    .replace(/,/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/ STATE$/, '')
    .trim()
}

const NAMES = new Map<string, string>()
for (const [name, code] of NAME_TO_CODE) {
  NAMES.set(stateKey(name), code)
}

/** Every spelled-out name the cart will turn into a code, in list order. */
export function uspsStateEquivalents(): Array<{ name: string; code: string }> {
  return NAME_TO_CODE.map(([name, code]) => ({ name, code }))
}

/** List name to scroll to for an order-detail state. Falls back to the canonical name for that code. */
export function uspsStateFocusName(state: string | null | undefined): string | null {
  const key = stateKey(state ?? '')
  if (!key) return null
  const named = NAME_TO_CODE.find(([name]) => stateKey(name) === key)
  if (named) return named[0]
  const code = CODES.has(key) ? key : NAMES.get(key)
  if (!code) return null
  const canonical = NAME_TO_CODE.find(([, rowCode]) => rowCode === code)
  return canonical?.[0] ?? null
}

function isUsCountry(country: string | null | undefined): boolean {
  const key = (country ?? '')
    .trim()
    .toUpperCase()
    .replace(/\./g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return key === '' || key === 'US' || key === 'USA' || key === 'UNITED STATES'
}

function isUspsAbbreviation(value: string | null | undefined): boolean {
  const raw = (value ?? '').trim().toUpperCase()
  return /^[A-Z]{2}$/.test(raw) && CODES.has(raw)
}

function uspsStateCode(value: string | null | undefined): string | null {
  const key = stateKey(value ?? '')
  if (!key) return null
  if (CODES.has(key)) return key
  return NAMES.get(key) ?? null
}

export interface SpelledOutStateOrder {
  state?: string | null
  country?: string | null
  cartStatus?: string | null
  verifyRows?: Array<{ field: string; match?: boolean; note?: string }> | null
  verifyIssues?: Array<{ field: string }> | null
}

export interface SpelledOutStateNote {
  text: string
  title: string
}

/** Visible note when order details spell a US state out. Empty when the value is already a 2-letter code. */
export function spelledOutStateFlag(order: SpelledOutStateOrder): SpelledOutStateNote | null {
  if (!isUsCountry(order.country)) return null
  const raw = (order.state ?? '').trim()
  if (!raw || isUspsAbbreviation(raw)) return null
  const code = uspsStateCode(raw)
  if (!code) {
    return {
      text: 'State spelled out. Cart needs a 2-letter code.',
      title: 'Order details spell the state out, and it is not a state name the cart can abbreviate.',
    }
  }

  const stateRow = order.verifyRows?.find((row) => row.field === 'state')
  const cartUsesCode = Boolean(stateRow?.match && (stateRow.note ?? '').trim())
  const stateIssue = order.verifyIssues?.some((issue) => issue.field === 'state')
  const cartStatus = order.cartStatus ?? 'none'

  if (cartUsesCode || cartStatus === 'draft' || cartStatus === 'ready') {
    return {
      text: `State spelled out. Cart uses the abbreviation ${code}.`,
      title: `Order details say ${raw}. The Helly Hansen cart was drafted with ${code}, and the check treats those as the same state.`,
    }
  }
  if (cartStatus === 'review' && stateIssue) {
    return {
      text: `State spelled out. Cart still needs ${code}.`,
      title: `The live cart still has the full state name. Regenerate the draft so it is posted as ${code}.`,
    }
  }
  if (cartStatus === 'placed') {
    return {
      text: 'State spelled out. Placed with the full name.',
      title: 'This order was placed with the spelled-out state. New drafts send the 2-letter code instead.',
    }
  }
  return {
    text: `State spelled out. Draft will use the abbreviation ${code}.`,
    title: `Order details say ${raw}. Drafting the cart sends ${code}. The check still matches.`,
  }
}
