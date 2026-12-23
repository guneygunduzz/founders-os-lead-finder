# Founders OS · Lead Finder 1.1.0

Workshop Day 2 upgrades the **existing** private Founders OS. Keep the public agency site separate. Keep the original app URL, its one business table, saved IDs, calendar, profile, contact history, Pipeline, theme and four tabs.

## For students

Use only the three prompts in your Academy guide, in order, in the same app. No GitHub account, installation in Terminal, API key or second app is needed. If the editor cannot read the four files, attach the matching Academy text file instead. Stop if either the source or the existing app mapping is unclear. Never paste a password or private lead into chat.

1. **Discuss** · Confirm version 1.1.0, the existing store, the modules and one actual test. No edits or charges for a lead search in this step.
2. **Build A** · Add the search interface in Leads. Test Practice before using Live. If your niche changed on Day 1, edit Today → Edit profile or override a single search. Check the exact local page yourself. If an address is missing, check the source individually. Resolve unclear locations before adding. A same-name business must be a distinct branch. Complete an older incomplete address in Leads first if needed.
3. **Build B** · Enable reviews, unsent drafts and both exports. In the two CSVs, yesterday's contact alone gives No for Contacted today and Yes for Has contact history. Only Verified numbers export. Individually Confirmed numbers remain on the record. Review text and drafts are omitted by default. Even if included, some fields are withheld for privacy. Inspect the file before sharing.

Example records belong in Practice. Never publish or run paid checks automatically. Keep sign-in required. Your live search and AI drafts need integration credits. A working demo is only a rehearsal.

## Integration for the app editor

Use the matching backend and frontend below. These are project files, not more student prompts. Do not deploy during setup. This is an in-place extension. It cannot know an arbitrary generated project's custom fields automatically.

### A. Map the project before writing

- In finder.mjs, choose **Lead** for business_name, lead_id and logged_at, or **Business** for name, business_id and contacted_at. Both use the existing ContactLog. Verify the actual names, stage value, owner checks and undo representation. Map any different field in profiles and bindRecords. Never introduce both stores.
- Reuse the existing workspace field and exact value in both tables. Keep the profile's active workspace current on the server when switching. If Live and Practice cannot be proven isolated, stop. Do not tag unknown rows as Live, copy Test records into Production or reassign ownership.
- Preserve the existing owner-only server rules, including checks on edits. Maintain manual create, edit and import duplicate guards. Normalize phone numbers with the project's phone parser to international format. Route all competing manual writes through the same per-owner lock in finderSession.exclusive. Do not nest locks.
- Reuse name, niche, city, phone, website and stage fields. Add only missing optional string fields region, country, address, source_url, phone_source_url, phone_status, plus fh_finder (object for identity, rating, reviews, websiteStatus, phoneStatus and evidence). Preserve existing higher quality facts. Map phone_status values verified, confirmed, no_phone and needs_review. In Leads allow editing incomplete addresses. Clear stale evidence after identity changes.
- Part B also needs the four review fields in the selected profile. Lead uses fit_status, fit_reason, observation, outreach_draft. Business uses review_rating, review_reason, public_observation, draft_message. Review values are fit, review, skip. Never infer a real contact from a saved draft or a stage change.
- Use an authenticated SDK supporting cursor filter, upsert and single-ID conditional updateMany. Verify those capabilities before enabling writes. The following server-only entity is a short-lived search cache and write lock. It is not a second business list. No browser role gets direct access. Reuse an existing equivalent when present.

### base44/entities/FinderSession.jsonc

```json
{
  "name": "FinderSession",
  "type": "object",
  "properties": {
    "owner_id": {"type":"string"},
    "locked": {"type":"boolean","default":false},
    "lock": {"type":"string"},
    "approval": {"type":"string"},
    "action": {"type":"string"},
    "payload": {"type":"string"},
    "expires": {"type":"number"},
    "batch": {"type":"object"}
  },
  "required": ["owner_id"],
  "rls": {"create":false,"read":false,"update":false,"delete":false}
}
```

### base44/functions/foundersFinder/entry.js

Copy finder.mjs as finder.js into the same function directory. Copy the portion of review.mjs before CLIENT START as review.js, replacing both relative ./finder.mjs imports with ./finder.js. Use the project's existing authenticated server action instead of adding another endpoint if that is how its backend works. Keep these modules server-side.

The ready entry below targets Lead, Profile.active_workspace and the Live workspace value. For Business projects change the entity to Business and replace Profile with the existing owner settings entity. Map time_zone and country. The actual database check must use the host's environment signal. Never accept test mode as production. An absent signal requires the owner's explicit current-session check in the app. If a reliable environment switch is not observable, keep paid actions off.

```js
import {createClientFromRequest} from 'npm:@base44/sdk'
import {day2} from './review.js'
export default async function handle(req) {
  const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}})
  if(req.method!=='POST')return reply({error:'POST required'},405)
  try {
    const client=createClientFromRequest(req)
    const me=await client.auth.me()
    if(!me?.id)return reply({error:'Sign in'},401)
    const env=(req.headers.get('X-Data-Env')||'').trim().toLowerCase()
    if(env && env!=='production' && env!=='prod')return reply({error:'Check Production'},403)
    const input=await req.json()
    if(!env && input.productionChecked!==true)return reply({error:'Confirm Production'},403)
    const page=await client.entities.Profile.filter({created_by_id:me.id},{limit:2})
    const profile=page.items?.[0]
    if(page.items?.length!==1 || page.has_more || profile?.created_by_id!==me.id ||
      profile.active_workspace!=='Live')return reply({error:'Check profile and Live'},403)
    const config={entity:'Lead',workspace:'Live',database:'Production',
      country:profile.country,timeZone:profile.time_zone,workspaceField:'workspace',workspaceValue:'Live'}
    return reply(await day2(client,input,config))
  } catch(e) {
    const message=String(e?.message||'')
    if(message.startsWith('Record changed'))return reply({error:'Record changed. Reload first.'})
    if(message.startsWith('Check both branch'))return reply({error:'Check both branch addresses first.'})
    return reply({error:'Check the workspace, permissions and source details.'})
  }
}
```

Use the existing independently verified F3 evidence adapter if available by setting config.verifyF3(candidate, market) to an async function returning a checked row, {rejected:true} for rejected evidence or null if manual review is needed. No extra paid calls on save. Each proof must carry matching name, city, region and country, checkedAt, URL in url, confirmed and the address if known. Only an independently verified official branch may provide a Verified phone. Leave trustF3Evidence off unless the server has validated its previous phone badges. Do not trust AI or browser flags. The built-in manual path allows the owner to inspect public sources, confirms individually, and never assigns Verified. Check all facts. Do not save if sources disagree. A map and independent second listing can confirm location only.

### src/components/FoundersFinder.jsx

Copy the exported mountDay2 function after CLIENT START in review.mjs into src/components/mountDay2.js. Mount the following component once inside the existing Leads tab. Use part="A" until step 2.3, then part="B". Use the existing authenticated Base44 client and profile. Pass the actual workspace and database, a stable user ID, and your existing refresh function for Leads, Pipeline, Today and Calendar. Keep the original Practice simulator and manual editor. Do not show two Find leads buttons.

```jsx
import React,{useEffect,useRef} from 'react'
import {mountDay2} from './mountDay2'
export function FoundersFinder({base44,userId,profile,workspace,database,productionChecked=false,onChange,part='A'}) {
  const root=useRef(null)
  const enabled=userId && workspace==='Live' && (database==='Production' ||
    (database==='Unknown' && productionChecked===true))
  useEffect(()=>{
    if(!enabled || !root.current)return
    const panel=mountDay2(root.current,{
      profile,scopeKey:JSON.stringify([userId,database,workspace]),onChange,part,
      request:async body=>{
        const result=await base44.functions.invoke('foundersFinder',{...body,productionChecked:true})
        if(result.data?.error)throw Error(result.data.error)
        return result.data
      }
    })
    return ()=>panel.dispose()
  },[enabled,userId,workspace,database,base44,part,profile?.niche,profile?.city,profile?.region,profile?.country,onChange])
  return enabled?<div ref={root}/>:null
}
```

Keep Production confirmation in memory, cleared on account, workspace or database changes. Never enable on known Test. Disconnect the panel and clear scoped draft storage on logout. A blocked or interrupted save must be inspected before retry, never forcibly unlock an active writer. Search results are usable for 20 minutes and replaced on the next search. No automatic retries, messages, scheduling or record deletion.

### Acceptance checks

Run `node --test test.mjs` locally with Node 22 or later. These tests use fake services and no credentials. In the app, check that a repeated example adds zero, a manual contact survives reload, another account has no access, and a saved review cannot change stage or calls. On mobile verify all buttons, source links, cancellation and return to Leads. Test bulk and single saves in both branch orders. Test both CSV scopes with yesterday, today, Undo, a missing page and sensitive free text. Confirm matching IDs and totals before and after. If a real provider request or account check was not run, report it as untested.
