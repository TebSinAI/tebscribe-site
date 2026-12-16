# Analytics events on tebscribe.com

Owner's guide to what tebscribe.com sends to Google Analytics 4 (property `G-1XZK7XBL67`, shared with tebiq.com).
Everything here is sent **only after the visitor clicks Accept** on the cookie banner, and never with Global Privacy
Control or Do Not Track on.

| File | What it does | Where |
|---|---|---|
| `/tb-consent.js` | Loads GA after Accept. Sends `page_view` with `content_group`. | every page |
| `/tb-track.js` | Clicks, buttons, forms, scroll depth, page exit, product and store clicks. | every page except the practice app |
| `/IMG/practice/js/analytics.js` | The practice app's own events (`practice_*`, `sign_up`, `generate_lead`). See `docs/usmle-practice/analytics.md`. | `/IMG/practice/` |
| 3D bundles (`3d/tebscribe-3d.js`, `bellody/bellody-3d.js`) | Their own `click`, `scroll_depth`, `page_exit`, `scene_view`. On these pages `tb-track.js` adds only the named events. | `/`, `/3d/`, `/bellody/` |

## Content groups (which part of the site)

`content_group` is GA's built-in **Content group** dimension. It is on `page_view` and every event.

| Group | Pages |
|---|---|
| `home` | `/`, `/classic.html`, `/3d/` |
| `apps` | `/apps.html`, `/products.html`, `/apps/promotions.html` |
| `tebiq` | `/apps/tebiq.html` |
| `tebdictate` | `/apps/tebdictate.html`, `/free-dictation/` |
| `tebchart` | `/apps/tebchart.html` |
| `tebcapture`, `tebintake`, `tebrounds` | their `/apps/…` pages, `/tebcapture/` |
| `tools` | `/free-medical-tools/` |
| `img` | `/IMG/`, `/IMG/start/`, `/IMG/canada/`, `/IMG/spots/` |
| `img_interview` | `/IMG/interview/` and its thanks page |
| `usmle_practice` | `/IMG/practice/` and the three exam pages |
| `bellody` | `/bellody/…` |
| `dr_c` | `/products-by-dr-c/` |
| `other` | anything else (404) |

## Events from `tb-track.js`

| Event | Sent when | Parameters |
|---|---|---|
| `click` | any link is clicked | `link_text`, `link_url`, `link_domain`, `outbound`, `link_section` |
| `button_click` | any button is clicked (not the cookie banner's) | `button_text`, `link_section` |
| `product_click` | a link leads to a product page, product site or store | `product`, `link_section`, `outbound` |
| `app_store_click` | a link to the App Store or Google Play | `product`, `store` (`apple` / `google`), `link_section` |
| `app_install_click` | "Get the free USMLE app" (`/IMG/practice/#/install`) | `link_section` |
| `contact_click` | an email or phone link | `method` (`email` / `phone`), `link_section` |
| `form_start` | first typing in a form | `form` (the form's id) |
| `form_submit` | a form is submitted | `form` |
| `scroll_depth` | the visitor passes 25, 50, 75, 90% of the page (once each) | `percent` |
| `page_exit` | the page is hidden or left (once) | `engaged_seconds`, `max_scroll` |

`product` is one of `tebiq`, `tebchart`, `tebdictate`, `bellody`, `tebcapture`, `tebintake`, `tebrounds`,
`usmle_practice`, `img_interview`, or `app` (a store link with no product in its address).

`link_section` is the nearest `data-track-section` attribute, else `nav` or `footer`, else the id of the nearest
section, else `content`. To name a button row for reports, add `data-track-section="hero"` to it or its container.

Events that already existed: `generate_lead` (`form` = `img_roadmap`, `img_spots`, `img_interview`, `practice_app`),
`select_content` (the product globe), `scene_view` (3D pages), and the `practice_*` events.

## What is never sent

- Nothing typed into a form. Form events carry the form's id only.
- No query strings. `link_url` and `page_location` are origin + path. Email and phone links are sent as `mailto` / `tel`.
- Anything that looks like an email address inside link text is replaced with `[email]`.

(The older 3D bundles send `link_url` as written in the page, including its `utm_` tags. Those are our own campaign tags.)

## One-time setup in Google Analytics (Admin)

1. **Custom dimensions** (Admin → Data display → Custom definitions → Create, scope *Event*), one per parameter:
   `link_section`, `link_text`, `product`, `store`, `method`, `form`, `button_text`, `percent`.
   `link_url`, `link_domain`, `outbound` and `content_group` are built in.
2. **Key events** (Admin → Data display → Events → star them once they appear, about a day after the first one arrives):
   `sign_up`, `generate_lead`, `product_click`, `app_store_click`, `app_install_click`, `practice_test_start`.
3. **Check Enhanced measurement** (Admin → Data streams → the web stream → Enhanced measurement). If *Outbound clicks*
   or *Scrolls* is on, GA sends its own `click` / `scroll` as well, and outbound clicks are counted twice. Turn those two off.

## Reports to build (Explore → Free form)

- **Which part of the site keeps people:** rows `Content group`, values `Active users`, `Views`, `Engagement rate`.
- **Where product clicks come from:** rows `Content group` and `link_section`, column `product`, value `Event count`,
  filter `Event name = product_click`.
- **How far people read:** rows `Page path`, column `percent`, value `Event count`, filter `Event name = scroll_depth`.
- **Funnel:** `page_view` (content group `img`) → `app_install_click` → `practice_test_start` → `sign_up`.

## Tests

- `node tests/track.test.mjs`: the rules above (consent, no personal data, each event).
- `node tests/check-consent.mjs`: every page includes `tb-track.js` once, before `tb-consent.js`; the practice app does not.
