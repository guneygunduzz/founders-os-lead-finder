# Founders OS · Lead Finder 1.2.1

Workshop Day 2 upgrades the **existing** private Founders OS. Keep the public agency site separate. Keep the original app URL, its one business table, saved IDs, calendar, profile, contact history, Pipeline, theme and four tabs.

## For students

Keep your Founders OS open. Use the three Academy prompts in order. You don't need a GitHub login, a new app or a key.

1. **Check** · In the same project, confirm your previous business and booking are still there. If the editor cannot read this kit, attach the Academy text file instead.
2. **Find** · Start with Practice. If you choose a real search, check the market and credit warning first. Open the source before saving. Some results need your individual review.
3. **Make it yours** · Pick one business and rewrite the first line of its draft in your own words. Save it, reopen it and find that business in Pipeline. Nothing is sent.

In Practice, use the example export preview. In Live, only Verified phone numbers export. Review text stays private by default. Read the file before sharing. Do not put passwords or client records in chat.

For Canada and the US you can enter your region and country as names or codes. An older website that still needs checking appears under **Check saved site**. Only a confirmed official website belongs in the Website URL column of the CSV.

## Integration for the app editor

Use the matching backend and frontend below. These are project files, not more student prompts. Do not deploy during setup. This is an in-place extension. It cannot know an arbitrary generated project's custom fields automatically.

### A. Map the project before writing

Do the following checks yourself, silently. Tell the student only whether the original project is ready, or give one next action. Do not ask them to inspect code, schema names, versions or test output.

- Reuse the owner settings row even after Skip. The server must retain an active workspace and a private scope revision without requiring a name, market or daily goal. If upgrading a project with no profile, reuse its trusted workspace settings or initialize the settings from the existing confirmed workspace when the owner first opens Today. Do not infer Live from missing state.
- Set finder_epoch to a fresh random value on the owner settings row when the owner changes account, workspace or data environment, including a return to a previous one. Clear stale approvals, drafts and search results on those changes and logout. Always refresh the settings before remount. Bind the actual owner and workspace on the server. If no epoch exists, use the settings revision only when it changes on every transition. Never accept a scope key from a browser as proof.
- Use the existing F3 verifier when available. Map older public sources without reusing stale badges. Require source review before generating a draft. Keep a directory in Sources. It is not the business website. A site-less listing needs an independently confirmed second publisher and individual confirmation.
- Pass city, region and country as separate fields. Use the same comparison rules for profile inputs, manual edits, provider results, proofs and stored rows. Canadian provinces and territories and US states normalize within their own country. Never infer missing locations from phone numbers. Do not rewrite the original profile or import old records again.
- Keep the original F3 website, source_url, phone_source_url and date_checked. Bind a server-only synchronous config.verifiedF3Site(record) to an existing verified source index if available. Return the exact checked HTTPS website only for a current match on owner, workspace, record, branch, URL and date. No network lookup on list or export. Otherwise return an empty string. This works independently of the phone. When config.trustF3Evidence is explicitly enabled for trusted historical records, a dated verified phone page can also support the matching exact site if the site equals the phone source or the official source on that host. Never enable this flag solely because a user-editable field says verified. Without proof retain the link for review only. Never fall back to legacy proof after a Day 2 record was edited.
- For Practice, keep the existing three fixtures and local-only draft editor. Show an on-screen sample of both export scopes using fictional values. Never export Practice data or call paid providers. Preserve the existing controls on the original business record for manual contact, Undo, booking and stage changes.

- In finder.mjs, choose **Lead** for business_name, lead_id and logged_at, or **Business** for name, business_id and contacted_at. Both use the existing ContactLog. Verify the actual names, stage value, owner checks and undo representation. Map any different field in profiles and bindRecords. Never introduce both stores.
- Reuse the existing workspace field and exact value in both tables. Keep the profile's active workspace current on the server when switching. If Live and Practice cannot be proven isolated, stop. Do not tag unknown rows as Live, copy Test records into Production or reassign ownership.
- Preserve the existing owner-only server rules, including checks on edits. Maintain manual create, edit and import duplicate guards. Normalize phone numbers with the project's phone parser to international format. Route all competing manual writes through the same per-owner lock in finderSession.exclusive. Do not nest locks.
- Reuse name, niche, city, phone, website and stage fields. Add only missing optional string fields region, country, address, source_url, phone_source_url, phone_status, plus fh_finder (object for identity, handle, websiteChecked, rating, reviews, websiteStatus, phoneStatus and evidence). Preserve existing higher quality facts. Map phone_status values verified, confirmed, no_phone and needs_review. In Leads allow editing incomplete addresses. Clear stale evidence after identity changes.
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
import {day2,day2Error} from './review.js'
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
    if(!profile)return reply({error:'Open Today and save your workspace settings first.'},403)
    if(page.items?.length!==1 || page.has_more || profile.created_by_id!==me.id ||
      profile.active_workspace!=='Live' || !(profile.finder_epoch||profile.updated_date))
      return reply({error:'Check your active workspace in Today.'},403)
    const config={entity:'Lead',workspace:'Live',database:'Production',
      scopeKey:JSON.stringify([me.id,'Live',profile.finder_epoch||profile.updated_date]),
      deviceTimeZone:typeof input.deviceTimeZone==='string'?input.deviceTimeZone.slice(0,100):undefined,
      country:profile.country,timeZone:profile.time_zone,workspaceField:'workspace',workspaceValue:'Live'}
    return reply(await day2(client,input,config))
  } catch(e) {
    return reply({error:day2Error(e)})
  }
}
```

Use the existing independently verified F3 evidence adapter if available by setting config.verifyF3(candidate, market) to an async function returning a checked row, {rejected:true} for rejected evidence or null if manual review is needed. Failure of an individual check preserves other candidates. No extra paid calls on save. Each proof must carry matching name, city, region and country, checkedAt, URL in url, confirmed and the address if known. Only an independently verified official branch may provide a Verified phone. Leave trustF3Evidence off unless the server has validated its previous phone badges. Do not trust AI or browser flags. The built-in manual path asks the owner to inspect the local evidence, separately confirm an official website where applicable and review the phone. It never assigns Verified. Check all facts. Do not save if sources disagree. A map and independent second listing can confirm location only.

### src/components/FoundersFinder.jsx

Copy the exported mountDay2 function after CLIENT START in review.mjs into src/components/mountDay2.js. Mount the following component once inside the existing Leads tab. Use part="A" until step 2.3, then part="B". Use the existing authenticated Base44 client and profile. Pass the actual workspace and database, a stable user ID, and your existing refresh function for Leads, Pipeline, Today and Calendar. Keep the original Practice simulator and manual editor. Do not show two Find leads buttons.

```jsx
import React,{useEffect,useRef} from 'react'
import {mountDay2} from './mountDay2'
export function FoundersFinder({base44,userId,profile,workspace,database,productionChecked=false,onChange,onOpenLead,part='A'}) {
  const root=useRef(null)
  const hasSettings=!!(profile?.finder_epoch||profile?.updated_date)
  const enabled=userId && hasSettings && workspace==='Live' && (database==='Production' ||
    (database==='Unknown' && productionChecked===true))
  useEffect(()=>{
    if(!enabled || !root.current)return
    const deviceTimeZone=Intl.DateTimeFormat().resolvedOptions().timeZone
    const panel=mountDay2(root.current,{
      profile:profile||{},scopeKey:JSON.stringify([userId,workspace,profile?.finder_epoch||profile?.updated_date]),onChange,onOpenLead,part,
      request:async body=>{
        const result=await base44.functions.invoke('foundersFinder',{...body,deviceTimeZone,productionChecked:true})
        if(result.data?.error)throw Error(result.data.error)
        return result.data
      }
    })
    return ()=>panel.dispose()
  },[enabled,userId,workspace,database,base44,part,profile?.niche,profile?.city,profile?.region,profile?.country,profile?.finder_epoch,profile?.updated_date,onChange,onOpenLead])
  if(userId && workspace==='Live' && !hasSettings)return <p>Open Today and save your workspace settings first.</p>
  return enabled?<div ref={root}/>:null
}
```

Provide a stable onOpenLead(id) that opens the existing lead editor and restores filters on return. Keep Production confirmation in memory, cleared on account, workspace or database changes. Never enable on known Test. Disconnect the panel and clear scoped draft storage on logout. A blocked or interrupted save must be inspected before retry, never forcibly unlock an active writer. Search results are usable for 20 minutes and replaced on the next search. No automatic retries, messages, scheduling or record deletion.

### Acceptance checks

Run `node --test test.mjs` locally with Node 22 or later. These tests use fake services and no credentials. In the app, check that a repeated example adds zero, a manual contact survives reload, another account has no access, and a saved review cannot change stage or calls. On mobile verify all buttons, source links, cancellation and return to Leads. Test bulk and single saves in both branch orders. Test both CSV scopes with yesterday, today, Undo, a missing page and sensitive free text. Confirm matching IDs and totals before and after. If a real provider request or account check was not run, report it as untested.
