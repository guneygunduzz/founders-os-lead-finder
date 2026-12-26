# Founders OS · Lead Finder

Founders Houze Academy · Workshop Day 2

Upgrade the **Leads** screen inside your existing private Founders OS project.
Keep the original app address, saved prospects and their stages, appointments,
notes, sign-in, Today, Pipeline and Calendar. Leave the public agency site alone.

## One prompt in your Founders OS chat

```text
Build my app from this GitHub repo:
https://github.com/guneygunduzz/founders-os-lead-finder

Use the template’s LeadFinder page to upgrade my existing Founders OS Leads screen in place. Call that screen Lead Scraper. Reuse my Prospect records, including their stages. Keep sign-in, private data, Today, Pipeline and Calendar. Don't create another app or replace the project.
```

## First use

1. In Lead Scraper, confirm that **Prospects** still shows your earlier businesses.
2. Enter **Industry**, **Location** and **Max** (1–25, default 15). Use **Find Leads** when ready. A search uses Base44's built-in web integration and may cost credits. The maximum is a target. Fewer results are normal.
3. Check each source before acting. Verify the number independently. The search skips existing names and nonempty matching phone numbers. It adds new matches to **New**.
4. Mark **Qualified** after contact. **Export CSV** downloads the current page. **Export All** downloads the filtered list. Both include the contact flag and exclude private notes and drafts.
5. **Write Outreach** creates a draft and can use credits. Edit, save, reopen or copy it. No message is sent.

## Base44 integration

These files form a feature for an existing React app. Apply them as a single change.

- Merge the missing fields and ownership rules from `Prospect.jsonc` into the existing **Prospect** entity. Keep the current IDs, fields, stages, links and permissions. Do not replace the entity. Enforce owner-only access on the server. Keep any stricter existing restrictions.
- Map the existing business name, industry and other fields to the view if their names differ. Preserve manual lead entry and the original notes and appointment controls. Mount `LeadFinder.jsx` and its scoped `LeadFinder.css` in the current Leads route. Rename that navigation label **Lead Scraper**.
- Keep `finder.mjs` and `review.mjs` alongside the component, or update relative imports together. Reuse the app's authenticated Base44 client. Use the host's import path if different. Keep this integration in user context.
- Reuse the app’s current initial stage for new records. When a Stage lookup exists, map New to its ID. Keep the existing Pipeline and Today queries connected to the same Prospect records.
- Confirm that saved records are private and that the list still loads before running a paid search. Do not trigger a search, generate messages, or publish during installation.

## Offline checks

Run `node --test test.mjs` with Node 20 or newer. The tests use local fixtures. They do not call a live account.
