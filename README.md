# chandramouliwildlife.com

A static, no-build website (plain HTML/CSS/JS). No Node, no npm, no framework —
just files. Push it to GitHub and deploy on Cloudflare Pages with zero
configuration (build command: none, output directory: `/`).

## Structure

```
index.html                Home — rotating hero, "The Work" intro, collection tiles
about.html                Biography
portfolio.html            Overview of all 6 collections
big-cats.html              }
elephants.html              }  Gallery pages, one per collection —
birds.html                   }  each uses the reusable .gallery + lightbox
landscapes.html              }  pattern from js/main.js
black-collection.html       }
award-winning.html          }
stories.html               Placeholder page ("LOADING…") until stories are ready
shop.html                  Fine art print gallery — auto-generated grid of every print
print.html                 SINGLE reusable print detail template (see below)
beyond.html                Beyond the Lens
contact.html               Contact page

css/style.css              All styles — colour & type tokens at the top
js/main.js                 Preloader, nav, hero slideshow, reveal-on-scroll, lightbox
js/prints-data.js          The full print catalog (number, filename, title)
js/print-detail.js         Reads ?id= from the URL and fills in print.html

images/                    Your photographs, organised by collection
images/thumbs/             Smaller, compressed copies used in grids (auto-generated)
images/shop/                Full-size images for every numbered print
images/thumbs/shop/         Thumbnails for the shop grid
```

## How the Shop works

There is only **one** print page file, `print.html`. Every card in
`shop.html` links to it with a different number, e.g. `print.html?id=014`.
When that page loads, `js/print-detail.js` looks up `014` inside
`js/prints-data.js`, and fills in the correct image, title, and mailto
enquiry link. This means adding, renumbering, or retitling prints never
requires touching HTML — it's all in one data file.

### Adding or retitling a print

Open `js/prints-data.js`. Each entry looks like:

```js
{ "num": "014", "file": "print-014.jpg", "title": "Bound by the Chase" }
```

- To add a **title** to a currently-untitled print, just set `"title"` to
  a string (leave it `null` to keep it untitled — it will show as
  "Print No. 0XX" instead).
- To add a **brand-new print**, drop a new full-size image into
  `images/shop/` and a matching thumbnail into `images/thumbs/shop/`, then
  add a new entry to the array and a matching card to `shop.html`'s
  `.print-grid`.

### Print page fields

Each print page currently shows: the image, title, print number, a size
selector (16×20 / 24×36 / 30×45), a material selector (Fine Art Paper /
Fine Art Canvas / Digital), and an **Enquire About This Print** button.
That button opens a pre-filled `mailto:moulie666@gmail.com` with the
print title, number, chosen size and chosen material in the body — there
is no separate payment flow yet.

## Enabling online payments later

On `print.html`, the enquiry button has `id="purchase-cta"`. When you're
ready for Stripe, Razorpay, or PayPal:

- Replace the button/its click handler in `js/print-detail.js`
  (`updateCta()` function) with your provider's checkout call, using the
  selected `size` and `material` variables already tracked there.

No HTML changes are required — every print page is the same file.

## Replacing photographs elsewhere on the site

Every portfolio image lives in a folder named after its collection, e.g.:

```
images/big-cats/bigcat01.jpg ... bigcat12.jpg
images/elephants/elephant01.jpg ... elephant04.jpg
images/birds/bird01.jpg ... bird06.jpg
images/landscapes/landscape01.jpg ... landscape09.jpg
images/black-collection/black01.jpg ... black05.jpg
images/award-winning/award01.jpg ... award05.jpg
images/hero/hero1.jpg ... hero4.jpg
images/home/the-work.jpg          "The Work" section on the homepage
images/beyond/beyond-the-lens.jpg  Director card (links to theorient.in)
images/beyond/cyclist.jpg          Cyclist card
images/about/portrait.jpg
```

To swap a photo, replace the file with the exact same filename — no HTML
edits needed. Every full-size photo has a matching, smaller copy inside
`images/thumbs/...` (same filename) used in grids for speed. If you add a
genuinely new photo, add one `<figure>` in the matching gallery page and
a same-named thumbnail.

## Deploying

1. Push this folder to a GitHub repository.
2. In Cloudflare Pages: "Create a project" → connect the repo.
3. Build command: leave blank. Output directory: `/` (repo root).
4. Add the custom domain `www.chandramouliwildlife.com` once deployed.

## Notes

- Instagram: http://www.instagram.com/mouli.vc — Email: moulie666@gmail.com
  (both live in every page footer plus the Contact page).
- Fonts: Fraunces (headings) + Manrope (body), loaded from Google Fonts.
- Colours, spacing and type scale are CSS custom properties at the top of
  `css/style.css` — change once, applies sitewide.
- All images use native lazy loading (`loading="lazy"`).
- Motion respects `prefers-reduced-motion`.
