# chandramouliwildlife.com

A wildlife photography portfolio and print shop. The pages are plain HTML/CSS/JS.
A small Cloudflare Worker (`src/worker.js`) adds a phone dashboard at `/admin`,
a database for the content (Cloudflare D1) and storage for new photos (Cloudflare R2).

Every page still contains its own built-in content, so the public site keeps
working even if the database is unreachable.

## One-time setup (about 20 minutes, in this order)

### Step 1 — Push to GitHub
Push these files exactly as you did before. The website works immediately.
Until steps 2–4 are done, `/admin` simply shows "Not authorised" — that is the
safe default and nothing is exposed.

The build must use the Worker deploy command (Cloudflare's default for a
Worker project): `npx wrangler deploy`.

### Step 2 — Switch on photo storage (R2)
1. Cloudflare dashboard → **R2 Object Storage** → turn it on (Cloudflare asks
   for a payment method; the free allowance of 10 GB is far more than you need).
2. Create a bucket named **chandramouliwildlife-photos**.
3. In `wrangler.jsonc`, remove the two slashes (`//`) in front of the
   `"r2_buckets"` line, then push to GitHub again.
   (Or ask Claude to do the bucket and this change for you.)

### Step 3 — Protect the dashboard with your email login (Cloudflare Access)
1. Cloudflare dashboard → **Zero Trust** (choose the Free plan; pick a team name).
2. **Access → Applications → Add an application → Self-hosted.**
3. Name: `Wildlife dashboard`. Add two destinations on `chandramouliwildlife.com`:
   path `admin*` and path `api/admin*`.
4. Add a policy: Action **Allow**, Include → **Emails** → your admin email address.
5. Under login methods keep **One-time PIN** switched on.
6. Save. Then open the application and copy its **Application Audience (AUD) Tag**.
   Also note your team domain, which looks like `yourteam.cloudflareaccess.com`.

### Step 4 — Give the Worker those two values
Workers & Pages → `chandramouliwildlife` → **Settings → Variables and secrets** → add:

| Name | Value |
| --- | --- |
| `ACCESS_TEAM_DOMAIN` | `yourteam.cloudflareaccess.com` |
| `ACCESS_AUD` | the AUD tag you copied |

The Worker checks the login itself as well, so even if the Access rule were
removed by mistake, `/admin` stays locked. If either value is missing, it stays locked.

### Step 5 — Open the dashboard
On your phone open `chandramouliwildlife.com/admin`, enter your email, type the
code Cloudflare sends you, and you are in. Use your browser's
**Add to Home Screen** to keep it like an app.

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
- To use your own recording instead: Settings → **Add my own sound** (MP3, under 10 MB).
- Motion is switched off automatically for visitors who ask their device for reduced
  motion, and the heavier effects are skipped on data-saver and low-power devices.

## Files

```
wrangler.jsonc            Worker settings (database, photo storage, static files)
.assetsignore             Keeps source/config files out of the public website
src/worker.js             The Worker: public content API, dashboard API, login check, photos
schema/schema.sql         Database tables (already created in your D1 database)
schema/seed.sql           Starting content copied from the original site (already applied)
admin/                    The phone dashboard (index.html, admin.css, admin.js)
js/live.js                Fills Shop, galleries, home slideshow, Stories, Calendars from the database
js/ambient.js             Nature sound and the "Enter with sound" choice
js/fx.js                  Scroll line, parallax, golden dust, fade-ins
css/extras.css            Styles for the above, the Calendars page and live Stories
calendars.html            2027 Table and Wall calendars page
js/main.js                Preloader, nav, hero slideshow, reveal-on-scroll, lightbox
js/prints-data.js         The original 65-print list (fallback if the database is unreachable)
js/print-detail.js        Fills print.html from the database, or from the fallback list
images/                   Original photographs (new uploads live in R2, not in GitHub)
```

## Safety notes

- Do not put real values in `.dev.vars`, and never commit that file. It is only for testing on a laptop.
- Photos you upload through the dashboard live in R2, not in GitHub. The original photos stay in `images/`.
- Deleting a print in the dashboard deletes its uploaded photo for good.
