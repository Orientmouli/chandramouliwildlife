# chandramouliwildlife.com

A wildlife photography portfolio and print shop. The pages are plain HTML/CSS/JS.
A small Cloudflare Worker (`src/worker.js`) adds a phone dashboard at `/admin`,
a free database (Cloudflare D1) that holds both the content and any photos you upload from the dashboard. No card or extra service is needed.

Every page still contains its own built-in content, so the public site keeps
working even if the database is unreachable.

## One-time setup (about 20 minutes, in this order)

### Step 1 — Push to GitHub
Push these files exactly as you did before. The website works immediately.
Until step 2 is done, `/admin` simply shows "Not authorised" — that is the
safe default and nothing is exposed.

The build must use the Worker deploy command (Cloudflare's default for a
Worker project): `npx wrangler deploy`.

### Step 2 — Choose how you sign in (pick ONE)

**Option A: password (works entirely from your phone, no card, recommended)**
1. Cloudflare dashboard → Workers & Pages → `chandramouliwildlife` → **Settings → Variables and secrets**.
2. **Add** → type **Secret** → name `ADMIN_PASSWORD` → value: a password you invent, at least 10 characters
   (12 or more with letters and numbers is better; do not reuse another password). Save and deploy.
3. Open `chandramouliwildlife.com/admin`, type the password, and you are in. The phone remembers you for 30 days.
   After 5 wrong tries from one place, sign-in pauses for 15 minutes. Changing the password signs every device out.
   A password shorter than 10 characters is ignored and the dashboard stays locked.

**Option B: email code (Cloudflare Zero Trust Access)**
1. Cloudflare dashboard → **Zero Trust** (Free plan; pick a team name).
2. **Access → Applications → Add an application → Self-hosted.** Name it `Wildlife dashboard`.
   Add two destinations on `chandramouliwildlife.com`: path `admin*` and path `api/admin*`.
3. Add a policy: **Allow**, Include → **Emails** → your admin email address. Keep **One-time PIN** on.
4. Save, then open the application and copy its **Application Audience (AUD) Tag**. Note your team domain
   (`yourteam.cloudflareaccess.com`).
5. In the Worker's Variables and secrets add `ACCESS_TEAM_DOMAIN` (the team domain) and `ACCESS_AUD` (the tag).

You can have both set up; either one opens the dashboard. If neither is set, `/admin` stays locked.

### Step 3 — Open the dashboard
On your phone open `chandramouliwildlife.com/admin` and sign in. Use your browser's
**Add to Home Screen** to keep it like an app. A **Sign out** button appears at the top when you used the password.

## Adding a new print (your routine)

1. Dashboard → **Prints → Upload print photos**. Pick one or many photos. The
   phone shrinks them to web size first, so uploads are quick on mobile data.
2. The new prints appear under **Waiting for details** and are *not* on the website yet.
3. Send the same photo to Claude in chat with the place and the animal (if you
   know them). Claude writes the title, caption, story and sizes, and sets the
   print live. Claude only writes facts you provide and never invents locations.
4. You can edit anything yourself later: Prints → tap a print.

## What the dashboard controls

- **Prints** — upload, title, location, caption, story, sizes, live / hidden, delete, "show first in shop".
- **Photos** — add, caption, hide or delete photos in each portfolio collection.
- **Home** — the big slideshow photos at the top of the home page.
- **Calendar** — the 2027 table and wall calendar (title, description, price, size, photo, "coming soon" or live).
- **Stories** — write stories and publish them on the Stories page.
- **Settings** — turn nature sound and golden dust on or off; add your own sound file.

## Sound and animation

- The nature ambience (wind, crickets, birdsong) is generated in the browser: nothing to
  download. Visitors choose "Enter with sound" or "Enter quietly" on the home page and can
  switch it any time with the speaker button (bottom right).
- Phones only allow sound after a tap, so it never starts by itself. When a visitor moves
  to another page the sound restarts; on some phones it needs one tap to resume.
- To use your own recording instead: Settings → **Add my own sound** (MP3, under 5 MB).
- Motion is switched off automatically for visitors who ask their device for reduced
  motion, and the heavier effects are skipped on data-saver and low-power devices.

## Files

```
wrangler.jsonc            Worker settings (database and static files)
.assetsignore             Keeps source/config files out of the public website
src/worker.js             The Worker: public content API, dashboard API, sign-in (password or Access), photos
schema/schema.sql         Database tables (already created in your D1 database)
schema/seed.sql           Starting content copied from the original site (already applied)
admin/                    The phone dashboard (index.html, login.html, admin.css, admin.js)
js/live.js                Fills Shop, galleries, home slideshow, Stories, Calendars from the database
js/ambient.js             Nature sound and the "Enter with sound" choice
js/fx.js                  Scroll line, parallax, golden dust, fade-ins
css/extras.css            Styles for the above, the Calendars page and live Stories
calendars.html            2027 Table and Wall calendars page
js/main.js                Preloader, nav, hero slideshow, reveal-on-scroll, lightbox
js/prints-data.js         The original 65-print list (fallback if the database is unreachable)
js/print-detail.js        Fills print.html from the database, or from the fallback list
images/                   Original photographs (new uploads live in the database, not in GitHub)
```

## Safety notes

- Never put your password in any file or in GitHub; it only goes in Cloudflare as a Secret.
- Do not put real values in `.dev.vars`, and never commit that file. It is only for testing on a laptop.
- Photos you upload through the dashboard live in the database, not in GitHub. The original photos stay in `images/`.
- Each uploaded photo can be up to about 4 MB (the dashboard shrinks them to roughly 1 MB first).
- Deleting a print in the dashboard deletes its uploaded photo; copies cached by browsers disappear within a day.
