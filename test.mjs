import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { makeLeadFinder } from './review.mjs'
import { csvFor, nicheKey, nicheOptions } from './finder.mjs'

const query = { industry: ' Roofers ', location: ' Tampa ' }
const phone = '813-555-0123'
const existing = {
  id: 'p1', created_by_id: 'me', name: 'Harbor Roofs', city: 'Tampa', niche: 'Roofers',
  stage: 'Booked', rating: 4.7, review_count: 137, notes: 'private note'
}

// Local client only. Each page holds one row so even small fixtures exercise pagination.
function fixture(businesses = [], initial = []) {
  let account = 'me'
  const rows = structuredClone(initial)
  const calls = [], batches = [], patches = [], filters = []
  const prospect = {
    // Simulate an app where the server authorizes a mix of private and shared rows.
    async get(id) {
      const row = rows.find(r => r.id === id)
      if (account !== 'me' || !row) throw new Error('Access denied')
      return structuredClone(row)
    },
    async list(options) {
      if (account !== 'me') throw new Error('Access denied')
      assert.deepEqual(Object.keys(options).sort(), options.cursor ? ['cursor', 'limit'] : ['limit', 'sort'])
      filters.push(options)
      const start = Number(options.cursor || 0)
      const more = start + 1 < rows.length
      return {
        items: structuredClone(rows.slice(start, start + 1)),
        has_more: more, next_cursor: more ? String(start + 1) : null
      }
    },
    async bulkCreate(batch) {
      batches.push(structuredClone(batch))
      const created = batch.map((row, i) => ({
        ...row, id: 'p' + (rows.length + i + 1), created_by_id: account
      }))
      rows.push(...created)
      return created
    },
    async update(id, patch) {
      if (account !== 'me' || id === 'readonly') throw new Error('Access denied')
      patches.push({ id, patch })
      const row = rows.find(r => r.id === id)
      assert.ok(row)
      return Object.assign(row, patch)
    }
  }
  const core = { async InvokeLLM(args) {
    calls.push(args)
    return args.add_context_from_internet ? { businesses } : { message: 'Which jobs are you booking?' }
  }}
  const api = makeLeadFinder({
    auth: { me: async () => ({ id: account }) },
    entities: { Prospect: prospect }, integrations: { Core: core }
  })
  return { api, rows, calls, batches, patches, filters, prospect, core, signIn: id => { account = id } }
}

test('invalid inputs and unreadable lists fail before a paid request', async () => {
  const { api, prospect, calls, batches } = fixture()
  for (const change of [{ industry: ' ' }, { location: '\t' }, { industry: {} }]) {
    await assert.rejects(api.search({ ...query, ...change }))
  }
  prospect.list = async () => null
  await assert.rejects(api.search(query))
  prospect.list = async () => ({ items: [], has_more: true, next_cursor: 'stuck' })
  await assert.rejects(api.search(query))
  assert.equal(calls.length + batches.length, 0)
})

test('one web request asks for a phone or website and saves all unique named results together', async () => {
  const { api, calls, batches } = fixture([
    { name: 'Bay', phone, rating: 4.6, review_count: 0 },
    { name: 'Park', website: 'https://park.example' },
    { name: 'Hill' }, { name: '  ' }, null
  ])
  assert.deepEqual(await api.search(query), { found: 5, added: 3, skipped: 2 })
  assert.equal(calls.length, 1)
  const [request] = calls
  assert.equal(request.add_context_from_internet, true)
  assert.match(request.prompt, /phone.{0,45}(?:or|\/).{0,25}website|website.{0,45}(?:or|\/).{0,25}phone/is)
  for (const value of ['Roofers', 'Tampa', '15']) assert.ok(request.prompt.includes(value))
  const schema = request.response_json_schema.properties.businesses
  assert.equal(schema.type, 'array')
  for (const field of ['city', 'source_url']) assert.ok(!schema.items.required?.includes(field))
  assert.equal(batches.length, 1)
  const [batch] = batches
  assert.deepEqual(batch.map(row => row.name), ['Bay', 'Park', 'Hill'])
  assert.deepEqual(batch.map(row => row.has_website), [false, true, false])
  assert.equal(batch[0].rating, 4.6)
  assert.equal(batch[0].review_count, 0)
  for (const row of batch) {
    assert.equal(row.niche, 'Roofers')
    assert.equal(row.city, 'Tampa')
    assert.equal(row.stage, 'New')
    assert.equal(row.qualified, false)
    assert.ok(row.place_id)
    assert.ok(Number.isFinite(Date.parse(row.scraped_at)))
  }
})

test('model data cannot override ownership, identity, stage, qualification or drafts', async () => {
  const { api, batches } = fixture([{
    name: 'Oak', phone, niche: 'Wrong', id: 'bad', created_by_id: 'bad', owner: 'bad',
    stage: 'Won', stage_id: 7, qualified: true, notes: 'private', place_id: 'bad',
    outreach_message: 'unsafe', outreach_draft: 'unsafe', website: 'javascript:alert(1)'
  }])
  await api.search(query)
  const [row] = batches[0]
  assert.equal(row.niche, 'Roofers')
  assert.equal(row.stage, 'New')
  assert.equal(row.qualified, false)
  assert.notEqual(row.place_id, 'bad')
  assert.ok(!row.website && !row.has_website && !row.outreach_message && !row.outreach_draft)
  for (const key of ['id', 'created_by_id', 'owner', 'stage_id', 'notes']) assert.ok(!(key in row))
})

test('keeps usable business details and omits invalid ratings and review counts', async () => {
  const { api, rows } = fixture([
    { name: 'Lake', city: 'Wrong', phone, website: 'lake.example', address: '5 Bay St',
      rating: '4.5', review_count: '73' },
    { name: 'Brick', rating: 6, review_count: -1 },
    { name: 'Pipe', rating: -1, review_count: 3.5 }
  ])
  await api.search(query)
  assert.equal(rows[0].city, 'Tampa')
  assert.equal(rows[0].phone, phone)
  assert.equal(rows[0].website, 'https://lake.example')
  assert.equal(rows[0].address, '5 Bay St')
  assert.equal(rows[0].rating, 4.5)
  assert.equal(rows[0].review_count, 73)
  assert.ok(rows.slice(1).every(row => !('rating' in row) && !('review_count' in row)))
})

test('Max affects only the request and never truncates additional valid results', async () => {
  const matches = Array.from({ length: 30 }, (_, i) => ({ name: 'Business ' + i, phone }))
  for (const [max, limit] of [[undefined, 15], [-5, 1], [3, 3], [100, 25]]) {
    const { api, batches, calls } = fixture(matches)
    assert.deepEqual(await api.search({ ...query, max }), { found: 30, added: 30, skipped: 0 })
    assert.ok(calls[0].prompt.includes('"max":' + limit + '}'))
    assert.equal(calls.length, 1)
    assert.equal(batches.length, 1)
    assert.equal(batches[0].length, matches.length)
  }
})

test('a request for two saves three distinct names but skips repeats and blank entries', async () => {
  const { api, batches, calls } = fixture(['One', 'Two', 'one', 'Three', ' '].map(name => ({name, phone})))
  assert.deepEqual(await api.search({...query, max:2}), {found:5, added:3, skipped:2})
  assert.deepEqual(batches[0].map(x=>x.name), ['One','Two','Three'])
  assert.equal(calls.length,1)
  assert.equal(batches.length,1)
})

test('checks every page and deduplicates by normalized name and location regardless of phone', async () => {
  const initial = [{ ...existing, id: 'older', name: 'Pine' }, existing]
  const { api, rows, calls, batches, filters, patches } = fixture([
    { name: ' HARBOR   roofs ', phone }, { name: 'Cedar', phone },
    { name: 'cedar', phone: '813-555-0111' }, { name: 'Spruce', phone }
  ], initial)
  assert.deepEqual(await api.list(), initial)
  assert.equal(filters.length, 2)
  assert.equal(calls.length, 0)
  const pending = api.search(query)
  await assert.rejects(api.search(query))
  assert.deepEqual(await pending, { added: 2, found: 4, skipped: 2 })
  assert.equal((await api.search({ ...query, location: 'TAMPA' })).added, 0)
  assert.equal(batches.length, 1)
  assert.equal(calls.length, 2)
  assert.ok(!calls.some(call => call.prompt.includes(existing.name)))
  assert.deepEqual(rows.slice(0, 2), initial)
  assert.equal(patches.length, 0)
  assert.equal((await api.search({ ...query, location: 'Orlando' })).added, 3)
  const cedar = rows.filter(row => row.name === 'Cedar')
  assert.equal(cedar.length, 2)
  assert.notEqual(cedar[0].place_id, cedar[1].place_id)
  const independent = fixture([{ name: 'CEDAR', phone: '813-555-0144' }])
  await independent.api.search(query)
  assert.equal(independent.rows[0].place_id, cedar[0].place_id)
})

test('one niche filter covers mixed-case labels without rewriting saved rows', () => {
  const rows = ['roofers', ' Roofers ', 'ROOFERS', 'HVAC', 'Flat  Roofs', 'flat roofs'].map(niche => ({ niche }))
  const original = structuredClone(rows)
  assert.deepEqual(nicheOptions(rows), [['flat roofs', 'Flat Roofs'], ['hvac', 'HVAC'], ['roofers', 'Roofers']])
  assert.equal(rows.filter(r => nicheKey(r.niche) === 'roofers').length, 3)
  assert.deepEqual(rows, original)
})

test('a saved business with an alternate name, international prefix and www is skipped', async () => {
  const before = { ...existing, name: 'Harbor Roofs Company', phone, website: 'https://www.harbor.example/about' }
  const { api, rows, batches } = fixture([
    { name: 'Harbor Roofs', phone: '+1 (813) 555-0123', website: 'http://HARBOR.example/' }
  ], [before])
  assert.deepEqual(await api.search(query), { found: 1, added: 0, skipped: 1 })
  assert.deepEqual(rows, [before])
  assert.equal(batches.length, 0)
})

test('alternate names in one batch match by both phone and host, never one alone', async () => {
  const website = 'harbor.example'
  const { api, rows } = fixture([
    { name: 'Harbor', phone, website },
    { name: 'Harbor Inc.', phone: '8135550123', website: 'https://www.harbor.example/path' },
    { name: 'Shared phone', phone, website: 'other.example' },
    { name: 'Shared site', phone: '8135550111', website },
    { name: 'No phone', website }, { name: 'No site', phone },
    { name: 'No details' }, { name: 'Other business' }
  ])
  assert.deepEqual(await api.search(query), { found: 8, added: 7, skipped: 1 })
  assert.equal(rows.some(row => row.name === 'Harbor Inc.'), false)
  assert.equal((await api.search(query)).added, 0)
})

test('keep separate locations and distinct street branches with a shared office', async () => {
  const info = { phone, website: 'harbor.example' }
  const { api, rows } = fixture([
    { ...info, name: 'Harbor Inc.', address: '21 Bay St., Tampa' },
    { ...info, name: 'Harbor North', address: '80 Bay Street' }
  ], [{ ...existing, ...info, address: '21 Bay Street' }])
  assert.equal((await api.search(query)).added, 1)
  assert.equal(rows[1].name, 'Harbor North')
  assert.equal((await api.search({ ...query, location: 'Orlando' })).added, 2)
})

test('empty results skip writes and failed calls or saves never trigger automatic retries', async () => {
  const { api, core, calls, batches, prospect } = fixture()
  assert.deepEqual(await api.search(query), { added: 0, skipped: 0, found: 0 })
  assert.equal(batches.length, 0)
  const failure = new Error('Unavailable')
  for (const response of [null, { businesses: 'invalid' }, failure, { businesses: [{ name: 'Oak', phone }] }]) {
    const before = calls.length
    core.InvokeLLM = async args => {
      calls.push(args)
      if (response === failure) throw failure
      return response
    }
    prospect.bulkCreate = async batch => { batches.push(batch); throw failure }
    await assert.rejects(api.search(query))
    assert.equal(calls.length, before + 1)
  }
  assert.equal(batches.length, 1)
})

test('one short draft uses public review data and saves automatically, edits patch only selected fields', async () => {
  const { api, rows, calls, patches } = fixture([], [existing])
  const draft = await api.draft(rows[0])
  assert.equal(draft, 'Which jobs are you booking?')
  assert.equal(calls.length, 1)
  const [request] = calls
  assert.ok(!request.add_context_from_internet)
  assert.equal(request.response_json_schema.properties.message.type, 'string')
  assert.match(request.prompt, /(?:four|4)\s+\w*\s*sentences/i)
  assert.match(request.prompt, /4\.7/)
  assert.match(request.prompt, /137/)
  assert.doesNotMatch(request.prompt, /private note/)
  assert.equal(rows[0].outreach_message, draft)
  assert.equal(await api.draft(rows[0]), draft)
  await api.saveDraft(rows[0], 'Updated draft')
  await api.qualify(rows[0], true)
  await api.qualify(rows[0], false)
  assert.equal(calls.length, 1)
  assert.deepEqual(patches, [
    { id: existing.id, patch: { outreach_message: draft } },
    { id: existing.id, patch: { outreach_message: 'Updated draft' } },
    { id: existing.id, patch: { qualified: true } },
    { id: existing.id, patch: { qualified: false } }
  ])
  assert.equal(rows[0].stage, 'Booked')
})

test('legacy drafts are reused and a blank response cannot erase a message', async () => {
  const { api, calls, patches, core, rows } = fixture([], [{ ...existing, outreach_draft:'Earlier draft' }])
  assert.equal(await api.draft(existing), 'Earlier draft')
  rows[0].outreach_message = ''
  assert.equal(await api.draft(existing), 'Earlier draft')
  delete rows[0].outreach_draft
  assert.equal(calls.length + patches.length, 0)
  core.InvokeLLM = async () => ({ message: '   ' })
  await assert.rejects(api.draft(existing))
  assert.equal(patches.length, 0)
})

test('signed-out sessions and server denials prevent reads, searches, writes and draft reuse', async () => {
  const { api, signIn, calls, patches, batches } = fixture([], [existing])
  for (const id of [null, 'other']) {
    signIn(id)
    await assert.rejects(api.list())
    await assert.rejects(api.search(query))
    await assert.rejects(api.draft(existing))
    await assert.rejects(api.draft({ ...existing, outreach_message: 'Private' }))
    await assert.rejects(api.saveDraft(existing, 'Edit'))
    await assert.rejects(api.qualify(existing, true))
  }
  assert.equal(calls.length + patches.length + batches.length, 0)
})

test('the existing app controls row access, including authorized shared records', async () => {
  const schema = JSON.parse(readFileSync(new URL('Prospect.jsonc', import.meta.url)))
  assert.equal(Object.hasOwn(schema, 'rls'), false)
  const shared = { ...existing, id:'shared', created_by_id:'colleague' }
  const restricted = { ...existing, id:'readonly', name:'Oak', created_by_id:'team' }
  const { api, patches } = fixture([], [shared, restricted])
  assert.deepEqual(await api.list(), [shared, restricted])
  await api.qualify(shared,true)
  await assert.rejects(api.qualify(restricted,true), /Access denied/)
  assert.deepEqual(patches, [{id:'shared', patch:{qualified:true}}])
})

test('a session change during discovery prevents the bulk write', async () => {
  const { api, signIn, core, batches } = fixture()
  core.InvokeLLM = async () => {
    signIn('other')
    return { businesses: [{ name: 'Bay', phone }] }
  }
  await assert.rejects(api.search(query))
  assert.equal(batches.length, 0)
})

test('a session change during generation prevents saving the draft', async () => {
  const { api, signIn, core, patches } = fixture([], [existing])
  core.InvokeLLM = async () => {
    signIn('other')
    return { message: 'Are you booking more repairs?' }
  }
  await assert.rejects(api.draft(existing))
  assert.equal(patches.length, 0)
})

test('lists recent searches alongside older manual entries and exports their legacy data', async () => {
  const { api, calls } = fixture([], [
    { ...existing, created_date: '2026-01-01', review_count: undefined, reviews: 23, website: 'bay.example' },
    { ...existing, id: 'p2', scraped_at: '2026-01-03' },
    { ...existing, id: 'p3', created_date: '2026-01-02' }
  ])
  const rows = await api.list()
  assert.deepEqual(rows.map(row => row.id), ['p2', 'p3', 'p1'])
  assert.ok(csvFor([rows[2]]).includes('"23","Roofers","Tampa","Yes","No"'))
  assert.equal(calls.length, 0)
})

test('CSV uses the public column order and preserves quotes, newlines and zeroes', () => {
  const header = 'Name,Phone,Email,Website,Address,Rating,Reviews,Niche,City,Has Website,Qualified'
  const csv = csvFor([{
    ...existing, name: 'A, "B"\nC', phone, email: 'a@b.example', website: 'https://a.example',
    address: '5 Bay St', review_count: 0, qualified: true, has_website: true,
    outreach_message: 'private', outreach_draft: 'private', source_url: 'private'
  }])
  assert.equal(csv, header + '\r\n' +
    '"A, ""B""\nC","813-555-0123","a@b.example","https://a.example","5 Bay St","4.7","0","Roofers","Tampa","Yes","Yes"\r\n')
})

test('CSV neutralizes formulas even after whitespace and invisible characters', () => {
  for (const name of ['=1', '+123', '-1', '@test', '\t=1', ' \u200b=1', '＝1']) {
    assert.ok(csvFor([{ name }]).includes('"' + "'" + name + '"'))
  }
})
