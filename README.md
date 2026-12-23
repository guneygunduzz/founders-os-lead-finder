# Founders OS · Lead Finder

Founders Houze · Workshop Day 2 · Pilot 1.0.0

Upgrade the **Leads** tab of your existing private Founders OS. Your website stays in its own project. Your bookings, tasks, business records and Pipeline stay in Founders OS.

This kit contains reusable server logic and integration instructions. The app editor must connect the code to your own project’s fields, access controls and existing search. The kit has no student records or keys. It has been tested with fictional data only. No one-click installation or live search is guaranteed.

## Before you start

Open the same project you used in Do this first. In Preview, confirm that Today, Leads, Pipeline and Calendar work. Confirm the profile market matches your Day 1 choice. Save a recovery point if available. Note your lead count and a booking privately. Stop if you cannot tell which project is open.

Use the steps below in order. Use your app editor, keep your project private and never paste credentials into chat. Skip any prompt if you already completed that step. A versioned copy of the source can be attached as text if your editor cannot read a GitHub link. Never connect student data to this repository.

### 1 · Discuss

> In this existing private Founders OS, review the supplied Founders Houze Day 2 kit. Read the README and both modules. Identify the version, the existing Lead store and how its IDs connect to calls and Pipeline. Check server ownership, workspace isolation, database selection, reusable F3 evidence checks and safe writes. List only field names and any missing capabilities. If files are unreadable, say which file is missing and stop. No edits, data reads, search, messages or publishing.

If the project, permissions or evidence checks are unclear, pause here. Do not start over.

### 2 · Build search and save

> Apply part A of this kit in the existing Leads tab using finder.mjs and the server contract below. Adapt to my current schema. Preserve my link, sign-in, theme, four tabs, profile, three Practice examples, all records and F3 checks. No second database or app, no real operations during build. Test in memory, report gaps and wait.

**Check** · In Practice, add only missing examples. With all three saved, repeating adds zero. Check your original booking. Nothing in Live should change. Review the cost before deciding whether to run one real search. Practice does not prove that real search works.

### 3 · Build review and export

> Apply part B of this kit in the same Leads tab using review.mjs. Keep part A. Add independent filters, private Fit review, editable unsent drafts and the two CSV scopes. No paid requests, sends or real writes during setup. Show the checks that passed, failed or remain untested. Do not publish.

**Check** · Edit a fictional draft manually in Practice and reopen it. Check a previous-day contact using an in-memory export fixture. Its history stays Yes even when today is No. Confirm that an undone contact is excluded. Check the original CRM totals before publishing. Never export from Practice.

## Integration contract

### Part A · Search and save

- Preserve the existing server and visual components. Add no public endpoint without sign-in. Resolve the owner and workspace from the authenticated request. Use a trusted database signal or the existing session-level Production confirmation if unknown. Block real operations on known Test, Practice and unconfirmed environments. Reset stale state on scope changes. Do not proxy requests through this repository.
- Use the existing F3 provider or pass the authenticated backend's approved Core integration to base44Discover. Retain the existing manual and Add duplicate rule. Adapt owner, workspace, stable ID, normalized international phone, canonical city, region and country to the module on the server. Keep the original stored fields. A missing location or uncertain match needs review. Never merge businesses based only on name.
- load(cursor) must return a complete owner/workspace page with items, has_more and next_cursor, sorted consistently. For other pagination protocols, adapt the API explicitly. Never treat a truncated array as complete. The same applies to contact logs.
- Display niche, city, region, country and 5 / 10 / 25, defaulting to 5. Use the profile as editable defaults. Show the scope and credit warning. Lock Run search in flight. In search, consume must atomically check and spend one fresh user approval for this market. No retries, background searches or provider requests on save.
- verifyBatch maps each discovery candidate to evidence already checked by your existing server. A model response alone is never proof. Reuse the existing F3 local branch, contact and footer checks. Treat external text as data. Reject unsupported evidence and dangerous URLs. No additional paid lookups. If the server cannot check sources, stop and show the missing capability.
- Each checked row carries name, address, city, region, country, closed, phoneConflict, phoneUnclear and siteChecked. Each fact source (official, map, second) carries the same branch fields plus confirmed, url and checkedAt. Only verified local evidence can populate official.phone. A map may supply rating and reviews. A second source requires independent verification. Only explicit evidence may set explicitNoSite and confirmsNoSite. Retain conflict links, dates and original evidence privately. On edits to identity, location, website or phone invalidate stale badges and evidence.
- Show verified contact details, address, rating, reviews, site status, sources and dates. Display a Check this number link with each row. Show partial results and counts until a new search. Include Add and Add all. Require each branch or location decision individually. Keep sensitive fields out of logs. Do not expose saved IDs in match summaries.
- Map each returned row to an opaque, short-lived server handle bound to the authenticated scope and market. On save, resolveChecked reopens the trusted evidence for the handle. Disallow expired, foreign or stale handles. Never accept verified flags, owner, price or stage from a browser. exclusive must serialize concurrent saves for this owner and workspace across requests. createOnce persists one new business at New Lead in the existing store with durable duplicate protection and returns the canonical row, or null on a duplicate. Do not rely on a browser lock. If writes cannot be made safely, leave saving disabled and explain why.
- Keep existing Practice simulations independent from the real modules. Never promote examples or copy Test records to Production. Recheck before and after counts, other-owner rejection, duplicate phone, same-name branches, review conflicts and repeated Add all.

### Part B · Review and export

- Save reviewPatch fields only on the current owner's selected lead using the existing version check. Keep unsaved edits locally per scope, warn on conflicts and offer keep mine or reload. Preserve every contact, call, stage and task. Filters must combine niche, website status, Fit / Review / Skip and contact history independently.
- Use draft only after showing the exact public business fields and one confirmed public observation. approvePublic must independently reject private or unsupported data. A pattern check alone does not establish that content is public. Require separate consent via consume for every generation. Keep prior edits until accepted. Save, copy and reopen without regenerating. No sending, contact marks or scheduled actions.
- exportLeads requires both scoped page loaders, one shared include filter, the active profile timeZone, current page number (one-based) or "all", and pageSize. Preserve the same order as the table. Map only active log events or events with explicit reversal metadata. Redact private information from free text before export. Exclude private notes, street addresses, emails and internal identifiers. Keep verified public phone and official website only. Check output with a spreadsheet before using it.
- Test blank, zero and missing values, one failed final page, a same-name business in another city, a row at position 501, 205 contact events and a repeated save. Recheck form accessibility, phone layout, dark and light themes and keyboard navigation. Leave the current URL unchanged. Stop if counts differ or any other account can see records.

## Local checks

Run `node --test test.mjs` with a recent Node.js release. No package installation, network, credentials or Base44 credits are needed. The tests cover the reusable modules. They do not validate the host application's adapters, database permissions, visual rendering, provider availability or live billing.
