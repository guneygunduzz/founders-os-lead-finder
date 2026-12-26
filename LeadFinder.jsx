import React, { useCallback, useEffect, useRef, useState } from 'react'
import { base44 } from '@/api/base44Client'
import { makeLeadFinder } from './review.mjs'
import './LeadFinder.css'

const leadFinderApi = makeLeadFinder(base44)
const PAGE_SIZE = 10
const clean = value => String(value ?? '').trim()
const nicheOf = row => clean(row.niche) || 'Uncategorized'

function webLink(value) {
  try {
    const url = new URL(clean(value))
    if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) return url.href
  } catch {
    // An incomplete address is not a clickable link.
  }
  return null
}

function Contact({ row }) {
  const site = webLink(row.website)
  const source = webLink(row.source_url)
  const query = [clean(row.name), clean(row.city) || clean(row.address), 'phone'].filter(Boolean).join(' ')
  return (
    <div className="lf-contact">
      <div>
        <strong>{clean(row.phone) || 'No phone listed'}</strong>
        {clean(row.name) && <a target="_blank" rel="noopener noreferrer"
          href={'https://www.google.com/search?q=' + encodeURIComponent(query)}>Check this number</a>}
      </div>
      <span>{clean(row.email) || 'No email listed'}</span>
      <div>
        {site ? <a href={site} target="_blank" rel="noopener noreferrer">Website ↗</a> : 'No website listed'}
        {source && site !== source && <a href={source} target="_blank" rel="noopener noreferrer">Source ↗</a>}
      </div>
    </div>
  )
}

function Outreach({ row, api, onSaved, onDismiss }) {
  const dialog = useRef(null)
  const pending = useRef(false)
  const started = useRef(false)
  const [text, setText] = useState(row.outreach_draft || '')
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const changed = text !== (row.outreach_draft || '')

  async function run(action) {
    if (pending.current) return
    if (action === 'draft' && changed && text.trim() && !window.confirm('Replace your unsaved changes?')) return
    pending.current = true
    setBusy(action)
    setError('')
    setNotice('')
    try {
      if (action === 'draft') {
        const suggestion = await api.draft(row)
        if (typeof suggestion !== 'string' || !suggestion.trim()) throw new Error()
        setText(suggestion)
        setNotice('Review the draft before saving.')
      } else if (action === 'save') {
        await api.saveDraft(row, text)
        onSaved(text)
        setNotice('Draft saved.')
      } else {
        await navigator.clipboard.writeText(text)
        setNotice('Copied to clipboard.')
      }
    } catch {
      setError({
        draft: 'Could not generate a draft. Try again or write your own.',
        save: 'Could not save. Your edits are still here. Try again.',
        copy: 'Select the text and copy it manually.'
      }[action])
    } finally {
      pending.current = false
      setBusy('')
    }
  }

  useEffect(() => {
    const element = dialog.current
    element.showModal()
    if (!started.current && !clean(row.outreach_draft)) {
      started.current = true
      run('draft')
    }
    return () => element.close()
    // Generate once per opening, even when development mode replays effects.
  }, [])

  function dismiss() {
    if (busy === 'save') return
    if (!changed || window.confirm('Close and discard unsaved changes?')) onDismiss()
  }

  return (
    <dialog ref={dialog} className="lf-editor" aria-labelledby="lf-editor-title"
      onCancel={event => { event.preventDefault(); dismiss() }}>
      <div className="lf-bar">
        <h2 id="lf-editor-title">Write Outreach</h2>
        <button type="button" onClick={dismiss} disabled={busy === 'save'}>Close</button>
      </div>
      <label>{row.name || 'Prospect'}
        <textarea rows={9} value={text} disabled={Boolean(busy)}
          placeholder={busy === 'draft' ? 'Writing a draft…' : 'Write your message here'}
          onChange={event => { setText(event.target.value); setNotice(''); setError('') }} />
      </label>
      <p>Generating a new draft may use Base44 credits. Nothing is sent.</p>
      <div className="lf-actions">
        <button disabled={Boolean(busy)} onClick={() => run('draft')}>
          {busy === 'draft' ? 'Writing…' : 'Regenerate'}
        </button>
        <button disabled={Boolean(busy) || !text.trim()} onClick={() => run('copy')}>Copy</button>
        <button className="lf-primary" disabled={Boolean(busy) || !text.trim() || !changed}
          onClick={() => run('save')}>{busy === 'save' ? 'Saving…' : 'Save Draft'}</button>
      </div>
      <div role="status">{notice}</div>
      {error && <div role="alert">{error}</div>}
    </dialog>
  )
}

export default function LeadFinder({ api = leadFinderApi }) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [searching, setSearching] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [filter, setFilter] = useState(null)
  const [page, setPage] = useState(1)
  const [editing, setEditing] = useState(null)
  const [saving, setSaving] = useState(null)
  const locked = useRef(false)
  const version = useRef(0)

  const reload = useCallback(async () => {
    const current = ++version.current
    setLoading(true)
    setLoadFailed(false)
    try {
      const data = await api.list()
      if (current === version.current) setRows(data)
    } catch {
      if (current === version.current) setLoadFailed(true)
    } finally {
      if (current === version.current) setLoading(false)
    }
  }, [api])

  useEffect(() => {
    reload()
    return () => { version.current++ }
  }, [reload])

  const niches = [...new Set(rows.map(nicheOf))].sort()
  const active = niches.includes(filter) ? filter : null
  const filtered = active ? rows.filter(row => nicheOf(row) === active) : rows
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const current = Math.min(page, pages)
  const offset = (current - 1) * PAGE_SIZE
  const visible = filtered.slice(offset, offset + PAGE_SIZE)
  const selected = rows.find(row => row.id === editing)
  const busy = loading || searching || saving !== null

  function patch(id, fields) {
    setRows(previous => previous.map(row => row.id === id ? { ...row, ...fields } : row))
  }

  async function search(event) {
    event.preventDefault()
    if (busy || locked.current) return
    const form = new FormData(event.currentTarget)
    const industry = clean(form.get('industry'))
    const location = clean(form.get('location'))
    const max = Number(form.get('max'))
    if (!industry || !location || !Number.isInteger(max) || max < 1 || max > 25) {
      setError('Enter an industry, a location and a whole number from 1 to 25.')
      return
    }
    locked.current = true
    setSearching(true)
    setError('')
    setStatus('')
    try {
      const { added, skipped, found } = await api.search({ industry, location, max })
      setStatus(found ? found + ' found · ' + added + ' added · ' + skipped + ' skipped' :
        'No matches found. Try a broader industry or location.')
      setPage(1)
      setFilter(null)
    } catch {
      setError('Search could not finish. Check the saved prospects below before trying again.')
    } finally {
      await reload()
      locked.current = false
      setSearching(false)
    }
  }

  async function qualify(row, qualified) {
    if (busy || locked.current) return
    locked.current = true
    setSaving(row.id)
    setError('')
    try {
      await api.qualify(row, qualified)
      patch(row.id, { qualified })
    } catch {
      setError('Could not update ' + (row.name || 'this prospect') + '. Try again.')
    } finally {
      locked.current = false
      setSaving(null)
    }
  }

  function download(all) {
    setError('')
    try {
      api.exportCsv(all ? filtered : visible, all ? 'prospects.csv' : 'prospects-page-' + current + '.csv')
    } catch {
      setError('Could not download the CSV. Try again.')
    }
  }

  return (
    <div className="fh-leads">
      <section className="lf-search" aria-label="Lead search">
        <div className="lf-kicker">Lead Finder</div>
        <h1>Find your next clients</h1>
        <p>Search for local businesses and save new matches to Prospects.</p>
        <form onSubmit={search}>
          <label>Industry<input required name="industry" placeholder="Roofers" disabled={searching} /></label>
          <label>Location<input required name="location" placeholder="Tampa, FL" disabled={searching} /></label>
          <label>Max<input required name="max" type="number" min="1" max="25" step="1"
            defaultValue={15} disabled={searching} /></label>
          <button className="lf-primary" disabled={busy} type="submit">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="8" cy="8" r="6" /><path d="m13 13 5 5" />
            </svg>
            {searching ? 'Searching…' : 'Find Leads'}
          </button>
        </form>
        <small>Searches and new outreach drafts may use Base44 credits.</small>
        <div role="status">{searching ? 'Looking for businesses…' : status}</div>
      </section>

      <section className="lf-results" aria-label="Saved prospects">
        <div className="lf-bar">
          <h2>Prospects <span>{filtered.length}</span></h2>
          <div className="lf-actions">
            <button disabled={busy || !visible.length} onClick={() => download(false)}
              title="Download this page">Export CSV</button>
            <button disabled={busy || !filtered.length} onClick={() => download(true)}
              title="Download all filtered prospects">Export All</button>
          </div>
        </div>
        <div className="lf-chips" role="group" aria-label="Filter by industry">
          {[null, ...niches].map(niche => (
            <button key={niche === null ? 'all' : 'filter-' + niche} aria-pressed={active === niche}
              onClick={() => { setFilter(niche); setPage(1) }}>{niche ?? 'All'}</button>
          ))}
        </div>
        {error && <div role="alert">{error}</div>}
        {loadFailed && <div role="alert">Could not refresh prospects. <button onClick={reload} disabled={busy}>Retry</button></div>}
        {loading && <div role="status">Loading prospects…</div>}
        {!loading && !loadFailed && !visible.length && (
          <div className="lf-empty"><strong>No saved prospects yet</strong><p>Run your first search above to build your list.</p></div>
        )}
        <ul>
          {visible.map(row => (
            <li key={row.id} data-qualified={Boolean(row.qualified)}>
              <div className="lf-business">
                <small>{nicheOf(row)}</small>
                <h3>{clean(row.name) || 'Unnamed business'}</h3>
                <span>{clean(row.address) || clean(row.city) || 'Location unavailable'}</span>
                <div>
                  {clean(row.rating) && <span className="lf-rating">★ {row.rating} </span>}
                  {clean(row.reviews) && <span>{row.reviews} {Number(row.reviews) === 1 ? 'review' : 'reviews'}</span>}
                </div>
              </div>
              <Contact row={row} />
              <div className="lf-tools">
                <label><input type="checkbox" checked={Boolean(row.qualified)} disabled={busy}
                  onChange={event => qualify(row, event.target.checked)} />{saving === row.id ? 'Saving…' : 'Qualified'}</label>
                <button disabled={busy} onClick={() => setEditing(row.id)}>
                  {clean(row.outreach_draft) ? 'Open Draft' : 'Write Outreach'}
                </button>
                <small>{clean(row.outreach_draft) ? 'Saved draft' : 'May use credits'}</small>
              </div>
            </li>
          ))}
        </ul>
        {filtered.length > 0 && (
          <nav aria-label="Prospect pages" className="lf-bar">
            <span>{offset + 1}–{offset + visible.length} of {filtered.length}</span>
            <div className="lf-actions">
              <button disabled={current <= 1} onClick={() => setPage(current - 1)}>Previous</button>
              <span aria-live="polite">{current} / {pages}</span>
              <button disabled={current >= pages} onClick={() => setPage(current + 1)}>Next</button>
            </div>
          </nav>
        )}
      </section>
      {selected && <Outreach key={selected.id} row={selected} api={api}
        onSaved={text => patch(selected.id, { outreach_draft: text })} onDismiss={() => setEditing(null)} />}
    </div>
  )
}
