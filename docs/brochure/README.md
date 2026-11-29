# Client brochure

A 10-page bilingual A4 PDF that presents MAS to Sheko: English on the left of every page, Arabic on the right, with screenshots taken from the running system in both languages and in day and night mode.

| Page | Content |
|---|---|
| 1 | Cover — portfolio portrait, the "Sheko" wordmark, titles in both languages |
| 2 | Welcome, linked contents, the one statement that all data shown is sample data |
| 3–8 | One strength per page: online booking, calendar, bridal parties, client looks, finances, reply assistant |
| 9 | The same Today screen four ways (English/Arabic × day/night) and the privacy points |
| 10 | Next steps, optional additions and contact |

Type: **Roboto** for English and **Cairo** for Arabic (both embedded); the wordmark keeps the app's Instrument Serif italic. The PDF is tagged, has an English bookmark per page and a linked contents page, and the phone number is a tap-to-call link.

## Rebuilding

The output and the photos are git-ignored (`docs/brochure/build/`, `docs/brochure/private/`).

1. Serve a production build against a seeded `*_test` database on port 3200:

   ```bash
   createdb mas_brochure_test   # once
   DATABASE_URL=postgresql://…/mas_brochure_test npx prisma migrate deploy
   DATABASE_URL=postgresql://…/mas_brochure_test npm run demo:reset -- --yes
   npm run build
   DATABASE_URL=postgresql://…/mas_brochure_test npx next start -p 3200
   ```

2. Capture the screenshots (written to `docs/brochure/build/shots/` with `anchors.json`, the element positions used for the numbered markers):

   ```bash
   BROCHURE_BASE_URL=http://localhost:3200 npm run brochure:capture
   ```

   Re-run `demo:reset` before capturing again: the assistant saves every draft it writes.

3. Put the private inputs in `docs/brochure/private/` (or point `BROCHURE_PRIVATE` at another folder):
   - the portfolio photos as `cover`, `look`, `closing` and `bride` (`.jpg` or `.png`); missing photos become quiet placeholders;
   - `contact.json` with the contact for the last page, `{"name": "…", "phone": "+20 …"}`; without it the contact band shows only "Oudo · PDX".

4. Build the PDF:

   ```bash
   npm run brochure:build
   # → docs/brochure/build/Sheko-Studio-Management-System.pdf
   ```

## Rules

- The portfolio photos and the contact details were supplied privately for this document. Never commit them, the PDF, or the captured screenshots.
- Photos are captioned only "From Sheko's portfolio · من أعمال شيكو". Do not name the people in them or describe the occasions.
- Arabic copy addresses Sheko with masculine forms (e.g. «نظّم», «بدّل», «حين تكون جاهزاً»).
- Screenshots hide only the in-app demonstration markers (`data-demo-marker`); page 2 states once that all names, bookings and prices are sample data.
- The assistant page states that it runs on built-in rules today and that a production AI model would need approval.
- Chromium writes PDF bookmark titles in visual order, which reverses Arabic words, so the bookmarks are English only. Each page's English kicker is the heading; small caps (not `text-transform`) keep the bookmark text in normal case.
