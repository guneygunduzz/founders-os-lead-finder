import React, { useCallback, useEffect, useRef, useState } from 'react'
import { base44 } from '@/api/base44Client'
import { makeLeadFinder } from './review.mjs'
import { nicheKey, nicheOptions } from './finder.mjs'
import './LeadFinder.css'

const leadFinderApi = makeLeadFinder(base44)
const PAGE_SIZE = 50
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

const messageOf = row => clean(row.outreach_message) || clean(row.outreach_draft)

function Icon({ kind }) {
  const paths = {
    spark: 'M10 3C9 10 8 11 2 12c6 1 7 2 8 9 1-7 2-8 8-9-6-1-7-2-8-9ZM19 2v6m-3-3h6m-3 12v4m-2-2h4',
    download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
    arrow: 'M6 18 18 6M7 6h11v11',
    search: 'M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM16 16l6 6'
  }
  return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[kind]} />
  </svg>
}

function ProspectRow({ row, busy, saving, onQualify, onOpen }) {
  const name = clean(row.name) || 'Unnamed business'
  const site = webLink(row.website)
  const reviews = clean(row.review_count) || clean(row.reviews)
  const rating = clean(row.rating)
  const hasMessage = Boolean(clean(messageOf(row)))
  return (
    <tr data-qualified={Boolean(row.qualified)}>
      <td className="lf-qualify">
        <label>
          <input type="checkbox" aria-label={'Qualified — ' + name} checked={Boolean(row.qualified)}
            disabled={busy} onChange={event => onQualify(row, event.target.checked)} />
          <span>{saving ? 'Saving…' : 'Qualified'}</span>
        </label>
      </td>
      <th scope="row">{name}</th>
      <td className="lf-contact">
        <span>{clean(row.phone) || 'No phone'}</span>
        <small>{clean(row.email) || 'No email'}</small>
      </td>
      <td className="lf-address">{clean(row.address) || 'No address'}</td>
      <td className="lf-rating">
        {rating && <strong><span aria-hidden="true">★ </span>{rating}</strong>}
        {reviews && <small>{reviews} {Number(reviews) === 1 ? 'review' : 'reviews'}</small>}
        {!rating && !reviews && 'Unrated'}
      </td>
      <td className="lf-niche"><span>{nicheOf(row)}</span><small>{clean(row.city)}</small></td>
      <td className="lf-site">
        {site ? <a href={site} target="_blank" rel="noopener noreferrer">Visit <Icon kind="arrow" /></a> : 'No website'}
      </td>
      <td className="lf-outreach">
        <button type="button" disabled={busy} onClick={() => onOpen(row.id)}
          aria-label={(hasMessage ? 'View' : 'Write') + ' outreach for ' + name}>
          {hasMessage ? 'View' : 'Write'}
        </button>
      </td>
    </tr>
  )
}

function Outreach({ row, api, onSaved, onDismiss }) {
  const dialog = useRef(null)
  const pending = useRef(false)
  const started = useRef(false)
  const [text, setText] = useState(messageOf(row))
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const changed = text !== (messageOf(row))

  async function run(action) {
    if (pending.current) return
    pending.current = true
    setBusy(action)
    setError('')
    setNotice('')
    try {
      if (action === 'draft') {
        const suggestion = await api.draft(row)
        if (typeof suggestion !== 'string' || !suggestion.trim()) throw new Error()
        setText(suggestion)
        onSaved(suggestion)
        setNotice('Message saved.')
      } else if (action === 'save') {
        const body = text.trim()
        await api.saveDraft(row, body)
        setText(body)
        onSaved(body)
        setNotice('Message saved.')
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
    if (!started.current && !clean(messageOf(row))) {
      started.current = true
      run('draft')
    }
    return () => element.close()
    // Generate once per opening, even when development mode replays effects.
  }, [])

  function dismiss() {
    if (pending.current) return
    if (!changed || window.confirm('Close and discard unsaved changes?')) onDismiss()
  }

  return (
    <dialog ref={dialog} className="lf-editor" aria-labelledby="lf-editor-title"
      onCancel={event => { event.preventDefault(); dismiss() }}>
      <div className="lf-bar">
        <h2 id="lf-editor-title">Outreach for {clean(row.name) || 'Unnamed business'}</h2>
        <button type="button" onClick={dismiss} disabled={Boolean(busy)}>Close</button>
      </div>
      <textarea rows={6} aria-label="Outreach message" value={text} disabled={Boolean(busy)}
        placeholder={busy === 'draft' ? 'Writing your message…' : 'Write your message here'}
        onChange={event => { setText(event.target.value); setNotice(''); setError('') }} />
      <div className="lf-actions">
        <button className="lf-primary" disabled={Boolean(busy) || !text.trim() || !changed}
          onClick={() => run('save')}>{busy === 'save' ? 'Saving…' : 'Save'}</button>
        <button disabled={Boolean(busy) || !text.trim()} onClick={() => run('copy')}>Copy</button>
      </div>
      <div role="status">{busy === 'draft' ? 'Writing your message…' : notice}</div>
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

  const niches = nicheOptions(rows)
  const active = niches.some(([key]) => key === filter) ? filter : null
  const filtered = active === null ? rows : rows.filter(row => nicheKey(nicheOf(row)) === active)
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
      setStatus(added + ' added · ' + skipped + ' skipped' +
        (found === 0 ? ' · No matches found. Try a broader industry or location.' : ''))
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
      api.exportCsv(all ? filtered : visible, all ? 'leads-all.csv' : 'leads-page' + current + '.csv')
    } catch {
      setError('Could not download the CSV. Try again.')
    }
  }

  return (
    <div className="fh-leads">
      <section className="lf-search" aria-label="Lead search">
        <div className="lf-kicker"><Icon kind="spark" /> AI-Powered Business Search</div>
        <h1>Find your next <span>clients</span></h1>
        <p>Search for local businesses and save new matches to Prospects.</p>
        <form onSubmit={search}>
          <label>Industry<input required name="industry" placeholder="Roofers" disabled={searching} /></label>
          <label>Location<input required name="location" placeholder="Toronto" disabled={searching} /></label>
          <label>Max<input required name="max" type="number" min="1" max="25" step="1"
            defaultValue={15} disabled={searching} /></label>
          <button className="lf-primary" disabled={busy} type="submit">
            <Icon kind="search" />
            {searching ? 'Searching…' : 'Find Leads'}
          </button>
        </form>
        <small>Searches and new outreach drafts may use Base44 credits.</small>
        <div role="status">{searching ? 'Searching for businesses… This usually takes 20–60 seconds.' : status}</div>
      </section>

      <section className="lf-results" aria-label="Saved prospects">
        <div className="lf-bar">
          <h2>Prospects <span>{rows.length}</span></h2>
          <div className="lf-actions">
            <button className="lf-primary" disabled={busy || !visible.length} onClick={() => download(false)}
              title="Download this page"><Icon kind="download" />Export CSV</button>
            <button className="lf-all" disabled={busy || !filtered.length} onClick={() => download(true)}
              title="Download all filtered prospects"><Icon kind="download" />Export All</button>
          </div>
        </div>
        <div className="lf-chips" role="group" aria-label="Filter by industry">
          {[[null, 'All'], ...niches].map(([niche, label]) => (
            <button key={niche === null ? 'all' : 'filter-' + niche} aria-pressed={active === niche}
              onClick={() => { setFilter(niche); setPage(1) }}>{label}</button>
          ))}
        </div>
        {error && <div role="alert">{error}</div>}
        {loadFailed && <div role="alert">Could not refresh prospects. <button onClick={reload} disabled={busy}>Retry</button></div>}
        {loading && <div role="status">Loading prospects…</div>}
        {!loading && !loadFailed && !visible.length && (
          <div className="lf-empty"><strong>No saved prospects yet</strong><p>Run your first search above to build your list.</p></div>
        )}
        {visible.length > 0 && (
          <table aria-label="Prospects">
            <thead><tr>
              {['Qualified', 'Business', 'Contact', 'Address', 'Rating', 'Niche / City', 'Website', 'Outreach']
                .map(title => <th key={title} scope="col">{title}</th>)}
            </tr></thead>
            <tbody>
              {visible.map(row => <ProspectRow key={row.id} row={row} busy={busy}
                saving={row.id === saving} onQualify={qualify} onOpen={setEditing} />)}
            </tbody>
          </table>
        )}
        {filtered.length > 0 && (
          <nav aria-label="Prospect pages" className="lf-bar">
            <span>{offset + 1}–{offset + visible.length} of {filtered.length}</span>
            <div className="lf-actions">
              <button disabled={current <= 1} onClick={() => setPage(current - 1)}>Prev</button>
              <span aria-live="polite">{current} / {pages}</span>
              <button disabled={current >= pages} onClick={() => setPage(current + 1)}>Next</button>
            </div>
          </nav>
        )}
      </section>
      {selected && <Outreach key={selected.id} row={selected} api={api}
        onSaved={text => patch(selected.id, { outreach_message: text })} onDismiss={() => setEditing(null)} />}
    </div>
  )
}
