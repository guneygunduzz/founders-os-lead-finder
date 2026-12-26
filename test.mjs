import test from 'node:test'
import assert from 'node:assert/strict'
import { findProspects, csvFor } from './finder.mjs'

const query = { industry: ' Roofers ', location: ' Toronto, ON ' }

function fixture(matches, saved = []) {
  const calls = []
  const created = []
  return {
    calls, created,
    async list() { return saved },
    async discover(input) { calls.push(input); return matches },
    async create(row) { created.push(row) }
  }
}

test('bad inputs and unavailable saved data never spend credits', async () => {
  const api = fixture([])
  for (const change of [{ industry: ' ' }, { location: '\t' }, { industry: {} },
    ...[0, null, false, -1, 1.2, 26, '3', NaN].map(max => ({ max }))]) {
    await assert.rejects(findProspects({ ...query, ...change }, api))
  }
  await assert.rejects(findProspects(query, { ...api, list: async () => null }))
  assert.equal(api.calls.length, 0)
})

test('one trimmed query saves only new names and phones, including rows with no phone', async () => {
  const saved = Object.freeze([
    Object.freeze({ name: 'Café A-B', stage: 'Won' }),
    Object.freeze({ name: 'Other', phone: '+1 (416) 555-0123' })
  ])
  const api = fixture([
    { name: ' CAFE AB ' }, { name: 'Different', phone: '416.555.0123' },
    { name: 'New Co', phone: '416-555-0100' }, { name: 'new.co' },
    { name: 'Duplicate', phone: '+1 416 555 0100 ext 2' }, { name: ' B ' },
    { name: 'C', phone: 'N/A' }, null, { name: '  ' }, { name: '...', phone: '12345' }
  ], saved)
  assert.deepEqual(await findProspects(query, api), { found: 10, skipped: 7, added: 3 })
  assert.deepEqual(api.calls, [{ industry: 'Roofers', location: 'Toronto, ON', max: 15 }])
  assert.deepEqual(api.created.map(row => row.name), ['New Co', 'B', 'C'])
})

test('prefer a sourced duplicate, enforce cap and ignore model-controlled metadata', async () => {
  const api = fixture([
    { name: 'A', source_url: 'javascript:alert(1)' },
    { name: 'A', source_url: 'https://example.org/page', website: 'data:text/plain,a',
      email: 'invalid', city: 'Toronto', niche: 'Wrong', stage: 'Won', stage_id: 7,
      qualified: true, owner: 'third-party', id: 1, rating: '4.5', reviews: '0', outreach_draft: 'unsafe' },
    { name: 'B' }
  ])
  assert.deepEqual(await findProspects({ ...query, max: 1 }, api), { found: 3, skipped: 2, added: 1 })
  assert.deepEqual(api.created, [{ name: 'A', niche: 'Roofers', city: 'Toronto', address: '',
    website: '', phone: '', email: '', source_url: 'https://example.org/page',
    rating: 4.5, reviews: 0, qualified: false, stage: 'New', outreach_draft: '' }])
})

test('accept city and regional variants, omit invalid values and reject clear city mismatches', async () => {
  const api = fixture(['Miami, FL', 'Miami FL', 'Miami', 'Orlando', ''].map((city, i) => ({
    name: 'Business ' + i, city, website: 'example.org', rating: 6, reviews: -1
  })))
  await findProspects({ ...query, location: 'Miami Florida', max: 25 }, api)
  assert.deepEqual(api.created.map(row => row.city), ['Miami, FL', 'Miami FL', 'Miami', ''])
  assert.ok(api.created.every(row => row.website === 'https://example.org' &&
    !('rating' in row) && !('reviews' in row)))
})

test('propagate failures without repeating discovery or claiming a save', async () => {
  for (const response of [null, [{ name: 'A' }]]) {
    const api = fixture(response)
    api.create = async () => { throw new Error('Save failed') }
    await assert.rejects(findProspects(query, api))
    assert.equal(api.calls.length, 1)
  }
  assert.deepEqual(await findProspects(query, fixture([])), { added: 0, skipped: 0, found: 0 })
})

test('CSV preserves quotes, newlines and zeroes while excluding private values and neutralizing formulas', () => {
  const csv = csvFor([{ name: 'A, "B"\nC', website: 'https://a.example', source_url: 'https://b.example',
    reviews: 0, qualified: true, outreach_draft: 'private', owner: 'private', id: 'private', notes: 'private' }])
  assert.match(csv, /Qualified,Source URL\r\n/)
  assert.ok(csv.includes('"A, ""B""\nC"'))
  assert.ok(csv.includes('"https://a.example"'))
  assert.ok(csv.includes('"0","Yes","https://b.example"'))
  assert.doesNotMatch(csv, /private/)
  for (const name of ['=1', '+123', '-1', '@test', '\t=1', ' \u200b=1', '＝1']) {
    assert.ok(csvFor([{ name }]).includes('"' + "'" + name + '"'))
  }
})

import {makeLeadFinder} from './review.mjs'
import {readFileSync} from 'node:fs'
function clientHarness() {
  const log = [], writes = []
  const rows = [{name: 'Earlier', id: '1', stage: 'Booked', created_by_id: 'me', notes: 'private'}]
  let user = 'me'
  const client = {
    auth: {me: async () => ({id: user})},
    entities: { Prospect: {
      filter: async (where, opts) => {
        assert.equal(where.created_by_id, user)
        if (!opts.cursor) return {items:rows.slice(0,1), has_more:true, next_cursor:'more'}
        return {items:rows.slice(1), has_more:false}
      },
      update: async (id, patch) => { writes.push(patch); Object.assign(rows.find(x=>x.id===id),patch) },
      create: async data => rows.push({...data, id:String(rows.length+1), created_by_id:user})
    }},
    integrations: { Core: { InvokeLLM: async args => {
      log.push(args)
      if (!args.add_context_from_internet) return 'What services are you highlighting this month?'
      return { matches: [
        { name:'Earlier', city:'Toronto',source_url:'https://earlier.example.org' },
        { name:'New match',city:'Toronto',source_url:'https://local.example.org'},
        { name:'No citation',city:'Toronto' }
      ]}
    }}}
  }
  return {api: makeLeadFinder(client), rows, writes, log, switchUser: value => { user=value }}
}

test('same list and stages across searches, one paid call per request',async()=>{
  const {api,rows,log}=clientHarness()
  const opts={industry:'Roofers',location:'Toronto',max:15}
  assert.equal((await api.list()).length,1)
  assert.equal(log.length,0)
  const pending=api.search(opts)
  await assert.rejects(api.search(opts))
  assert.equal((await pending).added,1)
  assert.equal((await api.search(opts)).added,0)
  assert.equal(log.length,2)
  assert.equal((await api.list()).length,2)
  assert.equal(rows[0].stage,'Booked')
  assert.equal(rows[1].stage,'New')
  assert.ok(!log.some(x=>x.prompt.includes('Earlier')))
})

test('qualification and drafts patch only the selected fields, with no outbound messages',async()=>{
  const {api,rows,writes,log}=clientHarness()
  await api.qualify(rows[0],true)
  const draft=await api.draft(rows[0])
  assert.equal(log.length,1)
  assert.ok(!log[0].prompt.includes('private'))
  await api.saveDraft(rows[0],draft)
  assert.deepEqual(writes,[{qualified:true},{outreach_draft:draft}])
  assert.equal(rows[0].stage,'Booked')
})

test('signed-out and mismatched users cannot update or generate drafts for another account',async()=>{
  const {api,rows,switchUser,log,writes}=clientHarness()
  for(const id of [null,'different']) {
    switchUser(id)
    await assert.rejects(api.list())
    await assert.rejects(api.draft(rows[0]))
    await assert.rejects(api.saveDraft(rows[0],'edit'))
    await assert.rejects(api.qualify(rows[0],true))
  }
  assert.equal(log.length+writes.length,0)
  const policy=JSON.parse(readFileSync(new URL('Prospect.jsonc',import.meta.url))).rls
  for (const op of ['read','create','update']) assert.deepEqual(policy[op],{created_by_id:'{{user.id}}'})
  assert.equal(policy.delete,false)
})
