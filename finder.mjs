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

function nameKey(name) {
  return words(name).replaceAll(' ', '')
}

function phoneText(value) {
  const phone = Number.isSafeInteger(value) && value > 0 ? String(value) : clean(value)
  return /^\+?[\d\s().-]+(?:\s*(?:x|ext\.?)\s*\d+)?$/i.test(phone) ? phone : ''
}

function phoneKey(value) {
  const digits = phoneText(value).split(/x|ext/i)[0].replace(/\D/g, '').replace(/^00/, '')
  return digits.replace(/^1(?=\d{10}$)/, '')
}

function place(value) {
  return words(value.split(',')[0]).replace(/^(?:city of|greater) /, '')
    .replace(/ (?:metropolitan area|area)$/, '')
}

function compatibleCity(city, location) {
  if (!city) return true
  const requested = place(location)
  const reported = place(city)
  if (!reported || !requested) return true
  // Accept region suffixes with or without a comma, including FL vs Florida.
  if ((requested + ' ').startsWith(reported + ' ') ||
      (reported + ' ').startsWith(requested + ' ')) return true
  const short = requested.replace(/ [a-z]{2}$/, '')
  const other = reported.replace(/ [a-z]{2}$/, '')
  return (requested + ' ').startsWith(other + ' ') ||
    (reported + ' ').startsWith(short + ' ')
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

function prospect(match, niche, location) {
  const name = clean(match?.name)
  const city = clean(match?.city)
  if (!nameKey(name) || !compatibleCity(city, location)) return null
  const email = clean(match.email)
  const rating = numeric(match.rating)
  const reviews = numeric(match.reviews)
  return {
    name, niche, city, address: clean(match.address),
    phone: phoneKey(match.phone) ? phoneText(match.phone) : '',
    website: link(match.website), source_url: link(match.source_url),
    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : '',
    ...(rating >= 0 && rating <= 5 ? { rating } : {}),
    ...(Number.isSafeInteger(reviews) && reviews >= 0 ? { reviews } : {}),
    qualified: false, stage: 'New', outreach_draft: ''
  }
}

export async function findProspects({ industry, location, max = 15 }, { discover, list, create }) {
  industry = clean(industry)
  location = clean(location)
  if (!industry || !location) throw new Error('Enter an industry and a location.')
  if (!Number.isInteger(max) || max < 1 || max > 25) {
    throw new RangeError('Choose a whole number from 1 to 25.')
  }

  // Verify access before spending credits. Never retry a paid discovery automatically.
  const saved = await list()
  if (!Array.isArray(saved)) throw new Error('Could not check saved prospects.')
  const names = new Set(saved.map(row => nameKey(row?.name)))
  const phones = new Set(saved.map(row => phoneKey(row?.phone)))
  const matches = await discover({ industry, location, max })
  if (!Array.isArray(matches)) throw new Error('Unexpected search response.')

  const candidates = matches.map(match => prospect(match, industry, location)).filter(Boolean)
  candidates.sort((a, b) => Number(Boolean(b.source_url)) - Number(Boolean(a.source_url)))
  let added = 0
  for (const row of candidates) {
    if (added === max) break
    const name = nameKey(row.name)
    const phone = phoneKey(row.phone)
    if (names.has(name) || (phone && phones.has(phone))) continue
    await create(row)
    names.add(name)
    if (phone) phones.add(phone)
    added++
  }
  return { added, skipped: matches.length - added, found: matches.length }
}

const columns = [
  ['Name', 'name'], ['Industry', 'niche'], ['Phone', 'phone'], ['Email', 'email'],
  ['Website', 'website'], ['Address', 'address'], ['City', 'city'], ['Rating', 'rating'],
  ['Reviews', 'reviews'], ['Qualified', 'qualified'], ['Source URL', 'source_url']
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
    if (key === 'qualified') return csvCell(row.qualified === true ? 'Yes' : 'No')
    return csvCell(row[key])
  }).join(','))
  return [header, ...records].join('\r\n') + '\r\n'
}
