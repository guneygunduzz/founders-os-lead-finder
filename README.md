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
2. Enter **Industry**, **Location** and **Max** (1–25, default 15). Use **Find Leads** when ready. A search uses Base44's built-in web integration and may cost credits. Max is the number requested. All new named results are saved, even when the search returns more than requested.
3. New matches go to **New** in one batch. Repeat searches skip the same business name in the same location. Check the phone and address before calling.
4. Mark **Qualified** after contact. **Export CSV** downloads the current page of up to 50 prospects. **Export All** downloads the filtered list. Both include the contact flag and exclude private notes and drafts.
5. **Write** generates and saves a short personalized draft. It may use credits. **View** reopens it without a new generation. Use **Save** for edits or **Copy** to take it with you. No message is sent.

## Base44 integration

These files form a feature for an existing React app. Apply them as a single change.

- Use `Prospect.jsonc` only as a field reference for the existing **Prospect** entity. Add missing fields only. This template defines no access policy. Do not deploy the file as a new table or replace the current schema. Keep the current IDs, fields, stages, links and permissions. Keep place_id optional for manual leads. Preserve legacy reviews and outreach_draft values as fallbacks for review_count and outreach_message. Leave existing server permissions and sign-in untouched. If the private entity is missing, return to the initial Founders OS setup.
- Map the existing business name, industry and other fields to the view if their names differ. Preserve manual lead entry and the original notes and appointment controls. Mount `LeadFinder.jsx` and its scoped `LeadFinder.css` in the current Leads route. Rename that navigation label **Lead Scraper**.
- Keep `finder.mjs` and `review.mjs` alongside the component, or update relative imports together. Reuse the app's authenticated Base44 client. Use the host's import path if different. Read and write only through the signed-in client. Let the existing app decide which records are visible and editable.
- Reuse the app’s current initial stage for new records. When a Stage lookup exists, map New to its ID. Keep the existing Pipeline and Today queries connected to the same Prospect records.
- Confirm that saved records are private and that the list still loads before running a paid search. Do not trigger a search, generate messages, or publish during installation.

## Offline checks

Run `node --test test.mjs` with Node 20 or newer. The tests use local fixtures. They do not call a live account.
