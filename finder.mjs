// Discovery is untrusted. Construct fresh rows and leave ownership to the signed-in client.
function clean(value) {
  return typeof value === 'string'
    ? value.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim()
    : ''
}

function words(value) {
  return clean(value).normalize('NFKD').toLowerCase()
    .replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

// Use the requested market consistently. A phone can belong to more than one branch.
function marketKey(name, city) {
  return 'ai-' + words(name).replaceAll(' ', '-') + '__' + words(city).replaceAll(' ', '-')
}

// Treat case and spacing as display differences, including on pre-upgrade rows.
export function nicheKey(value) {
  return clean(value).normalize('NFC').toLowerCase()
}

export function nicheOptions(rows) {
  const labels = new Map()
  for (const row of rows) {
    const label = clean(row.niche) || 'Uncategorized'
    const key = nicheKey(label)
    if (!labels.has(key)) {
      labels.set(key, label === key ? label[0].toUpperCase() + label.slice(1) : label)
    }
  }
  return [...labels].sort(([a], [b]) => a.localeCompare(b))
}

// A shared phone OR shared site is insufficient. Compare both in the same market.
function contactKey(row, city) {
  const site = link(row.website)
  const digits = clean(row.phone).split(/\s*(?:ext\.?|x|#)\s*\d+\s*$/i)[0].replace(/\D/g, '')
  const number = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits
  if (!site || !words(city) || number.length < 10 || number.length > 15 || /^(\d)\1+$/.test(number)) return null
  const host = new URL(site).hostname.replace(/^www\./, '').replace(/\.$/, '')
  return JSON.stringify([words(city), number, host])
}

function addressKey(row) {
  const address = words(clean(row.address).split(',')[0])
  return /^\d/.test(address) ? address.replace(/\b(street|road|avenue|drive|boulevard)\b/g,
    part => ({ street: 'st', road: 'rd', avenue: 'ave', drive: 'dr', boulevard: 'blvd' })[part]) : ''
}

function link(value) {
  const raw = clean(value)
  if (!raw || /[\s\\]/.test(raw)) return ''
  const candidate = /^https?:\/\//i.test(raw) ? raw : 'https://' + raw
  try {
    const url = new URL(candidate)
    if (!url.hostname.includes('.') || url.username || url.password) return ''
    return candidate
  } catch {
    return ''
  }
}

function numeric(value) {
  if (typeof value === 'number') return value
  const str = clean(value)
  return /^\d+(?:\.\d+)?$/.test(str) ? Number(str) : NaN
}

function newProspect(match, name, city, niche, key, stamp) {
  const website = link(match.website)
  const rating = numeric(match.rating)
  const reviews = numeric(match.review_count)
  return {
    place_id: key, name, city, niche, address: clean(match.address),
    phone: clean(match.phone), website, has_website: Boolean(website), email: '',
    ...(rating >= 0 && rating <= 5 ? { rating } : {}),
    ...(Number.isSafeInteger(reviews) && reviews >= 0 ? { review_count: reviews } : {}),
    scraped_at: stamp, qualified: false, stage: 'New'
  }
}

export async function findProspects({ industry, location, max = 15 }, { discover, list, bulkCreate }) {
  industry = clean(industry)
  location = clean(location)
  if (!industry || !location) throw new Error('Enter an industry and a location.')
  max = Math.min(25, Math.max(1, Math.trunc(Number(max)) || 15))
  const saved = await list()
  if (!Array.isArray(saved)) throw new Error('Could not check saved prospects.')
  const seen = new Set()
  const contacts = new Map()
  function rememberContact(key, address) {
    if (!key) return
    if (!contacts.has(key)) contacts.set(key, new Set())
    contacts.get(key).add(address)
  }
  for (const row of saved) {
    if (row.place_id) seen.add(row.place_id)
    // Manual entries and records saved before this upgrade may have no key.
    const name = clean(row.name) || clean(row.business_name)
    if (name && row.city) seen.add(marketKey(name, row.city))
    rememberContact(contactKey(row, row.city), addressKey(row))
  }
  const matches = await discover({ industry, location, max })
  if (!Array.isArray(matches)) throw new Error('Unexpected search response.')
  const batch = []
  const stamp = new Date().toISOString()
  for (const match of matches) {
    // Max sets the requested count. Keep extra unique matches from the same response.
    const name = clean(match?.name)
    const key = marketKey(name, location)
    if (!name || seen.has(key)) continue
    const contact = contactKey(match, location)
    const address = addressKey(match)
    const previous = contacts.get(contact)
    // Distinct street addresses can identify branches sharing a central office.
    if (previous && (!address || previous.has('') || previous.has(address))) continue
    seen.add(key)
    rememberContact(contact, address)
    batch.push(newProspect(match, name, location, industry, key, stamp))
  }
  if (batch.length) await bulkCreate(batch)
  return { added: batch.length, skipped: matches.length - batch.length, found: matches.length }
}

const columns = [
  ['Name', 'name'], ['Phone', 'phone'], ['Email', 'email'], ['Website', 'website'],
  ['Address', 'address'], ['Rating', 'rating'], ['Reviews', 'review_count'],
  ['Niche', 'niche'], ['City', 'city'], ['Has Website', 'has_website'], ['Qualified', 'qualified']
]

function csvCell(value) {
  let text = typeof value === 'string' || Number.isFinite(value) ? String(value) : ''
  text = text.replaceAll('\0', '')
  if (/^[\s\p{Cc}\p{Cf}]*[=+@\-＝＋＠－]/u.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text
  return '"' + text.replaceAll('"', '""') + '"'
}

export function csvFor(rows) {
  const header = columns.map(([label]) => label).join(',')
  const records = rows.map(row => columns.map(([, key]) => {
    if (key === 'review_count') return csvCell(row.review_count ?? row.reviews)
    if (key === 'has_website') return csvCell((row.has_website ?? Boolean(clean(row.website))) ? 'Yes' : 'No')
    if (key === 'qualified') return csvCell(row.qualified === true ? 'Yes' : 'No')
    return csvCell(row[key])
  }).join(','))
  return [header, ...records].join('\r\n') + '\r\n'
}
