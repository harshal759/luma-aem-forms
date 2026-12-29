# Luma DA site: fix plan for Praful's feedback

Source: `luma-da.docx` (Praful), section "Recommendation". Site: https://main--luma-aem-forms--harshal759.aem.live/
Reference: https://luma.adobedemosystem.com/ (same Launch property, `launch-b822aac9f72b`).
DA: https://da.live/#/harshal759/luma-aem-forms
Code branch: `fix/luma-da-feedback` → preview https://fix-luma-da-feedback--luma-aem-forms--harshal759.aem.page/

Every item is either **CODE** (done on the branch) or **DA** (content in da.live; DA has no branches, so a DA change
is live for every branch as soon as it is previewed/published). The code changes accept both the current and the
new DA data model, so the code can merge first and the DA content can move afterwards without a broken state.

## Summary of fixes

| # | Feedback | Root cause found | Fix | Where |
|---|---|---|---|---|
| 1 | Header font size | Nav links use `Adobe Clean` 18px; reference uses `Adobe Clean Bold` 17.6px | Nav link font family + size match the reference | CODE `styles/styles.css` |
| 2 | No experience decisioning strip | Reference `/en/nav` has a 4th, empty section styled `TopRibbon`; Launch/Target decisioning fills it ("Join Luma+ and get free shipping…"). Our `/nav` has no such section and no styles for it | Header gives the ribbon section its `TopRibbon` class, puts it above the nav full width, hides it while empty; add the section in DA | CODE `blocks/header/*` + DA `/nav` |
| 3 | Keep toggle text on one line (checkout) | AEM form panels are Column Span 5/4/3 → Account column is 254px at 1440px; reference uses 1.5fr/1fr/1fr (453/302/302) | Desktop grid matches reference; switch labels do not wrap | CODE `styles/luma-theme.css` |
| 4 | Page name `checkout (aem forms)` | `datalayer.js` init sets `page.name` from `document.title` (DA title "Checkout (AEM Forms)"); the reset path already uses the URL | `page.name` from the URL path everywhere (`checkout`); page title fixed in DA metadata | CODE `scripts/datalayer.js` + DA page metadata |
| 5 | DA Hero: height = image height, space after text | `image-left/right` hero is fixed 500px tall with a 400px image (50px gaps); text column is `flex: 0 0 50%` + 40px gap → 40px overflow, no space after the text | Split hero is as tall as its content; text column shrinks into the space left by the gap, keeps its 40px padding | CODE `styles/luma-theme.css` |
| 6 | Button hover effect | Join Us hover turns the button yellow with a 3px white border; reference: transparent background, blue text, shadow, 1px lift | Hover matches the reference | CODE `styles/luma-theme.css` |
| 7 | Blank config file | `/config/placeholder` (singular) sheet with empty `external-service-url/payload`; code (Task Management plugin) reads `/config/placeholders` (plural); neither is previewed | Delete the stray sheet, or rename to `placeholders` and fill the Workfront values | DA |
| 8 | Fewer product categories than Luma | Our catalogue: 57 products, 8 categories. Reference (AEM, `luma-common-cf-products`): 81 products, 13 tags incl. `accessories`, `fall/summer/winter-collection`; 17 products carry 2–3 tags | Add missing tags + products from the mobile-app instance | DA |
| 9 | Tag namespace `lumaproducts` → `luma` | Tag list is the enum in the product schema | Rename every option to `luma:*` | DA schema + CODE (labels accept any namespace) |
| 10 | Separate tags, multi-select | Tags are combined paths (`women/bottoms`) and single select | Flat tags (`luma:women`, `luma:bottoms` …), `category` becomes an array (multi-select) | DA schema + products; CODE reads string or array |
| 11 | Property `damImageURL` → `image`; check every upload option | Schema field `damImageURL`; `productPicture()` drops the host of every absolute URL, so an AEM Assets ("Browse AEM Assets") URL would load from the EDS host and break | Rename field to `image`; code reads `image` or `damImageURL`; external image hosts are kept | DA schema + CODE `scripts/products.js`, `blocks/product-detail` |
| 12 | Schema's last updates not saved | Schema editor shows "Upgrade available · Open to upgrade" on `product-schema` | Open, upgrade, apply items 9–11, save; drop unneeded leftovers | DA |

## Step by step

### Phase A – code (branch `fix/luma-da-feedback`)

1. **Header font (#1)** – `styles/styles.css`, rule `body.luma-theme header … .nav-sections … a`: `font-family: var(--heading-font-family)` (Adobe Clean Bold), `font-size: 1.1rem` (17.6px). Check: computed style of `MEN` equals the reference.
2. **Decisioning strip (#2)** –
   1. `blocks/header/header.js`: after the nav sections are classed, find the section whose class is `topribbon` (from section metadata Style `TopRibbon`; EDS lower-cases it) and add `TopRibbon` (the case-sensitive class the reference markup and the decisioning activity use).
   2. `blocks/header/header.css`: port the reference rules – `order: -1`, `flex: 0 0 100vw`, full bleed, `#fafafa`, centred content, 30px logo, `margin-bottom: 22px`, `nav:has(> .TopRibbon) { flex-wrap: wrap; height: auto }`; hide the ribbon while it has no child element so an unfilled strip takes no room.
   3. DA (Phase B step 1) adds the section.
   4. Check on the branch preview: strip renders when the offer is delivered; nothing visible otherwise. If Target/AJO scopes the activity to `luma.adobedemosystem.com`, the activity needs our hosts added (Praful/Target owner).
3. **Page name (#4)** – `scripts/datalayer.js` `initDataLayer`: `page.name = getPageNameFromPathname(location.pathname)` (as `resetDataLayerToInitial` already does). Check: `/en/checkout` → `page.name === 'checkout'`.
4. **Checkout toggles (#3)** – `styles/luma-theme.css`, checkout section, `@media (width > 1100px)`: form grid `minmax(0,1.5fr) minmax(260px,1fr) minmax(260px,1fr)`, the three panels `grid-column: auto`, title and actions `1 / -1`; switch labels `white-space: nowrap`. Tablet/phone rules unchanged. Check 1440/1280/1024/768/375.
5. **Split hero (#5)** – `styles/luma-theme.css`, desktop: `.hero:is(.image-left,.image-right):not(.hero--has-height)` → `height: auto; min-height: 0; align-items: center`; text column `flex: 1 1 0; min-width: 0` (keeps the 40px padding = space after the text). An author-set Height row still wins. Check `/en/luma-plus` "HOW IT WORKS?": block height = image height (400px), no overflow.
6. **Join Us hover (#6)** – `styles/luma-theme.css`: `.form.join-us` submit hover → transparent background, `var(--main-accent-color)` text, `0 4px 8px rgb(0 0 0 / 16%)` shadow, `translateY(-1px)`, no border change, 0.2s transitions; focus-visible keeps an outline.
7. **Product model tolerance (#9–#11)** – `scripts/products.js`:
   - `productCategories(value)` returns tag ids from a string (`a:b`, comma or space joined) or an array.
   - `formatCategory()` accepts one tag or many and joins the labels with ` / ` (`luma:women` + `luma:bottoms` → "Women / bottoms"; `lumaproducts:women/bottoms` still → "Women / bottoms").
   - `productPicture()` keeps the host of images that are not on this site's `*.aem.page/live` hosts (AEM Assets delivery URLs).
   - `blocks/category-products-lister`: filter matches when any product tag equals or is under any configured tag.
   - `blocks/product-detail`: alt text and image from `doc.image` or `doc.damImageURL`; related products match on any shared tag.
8. `npm run lint`, local `aem up`, check home, `/en/luma-plus`, `/en/checkout`, `/en/women-products`, `/en/product?productId=24-MG01`.
9. Push branch, PR to `main` with the preview links (AGENTS.md publishing process), PageSpeed check.

### Phase B – DA authoring (needs DA sign-in; each step changes live content)

1. **Nav ribbon (#2)** – `/nav`: add a 4th section, empty, with Section Metadata `Style | TopRibbon`. Preview + publish `/nav`.
2. **Page titles (#4)** – page metadata Title: `/en/checkout` → `Checkout`; same for every page still titled "… (AEM Forms)" (e.g. `/en/luma-plus`). Preview + publish.
3. **Config (#7)** – confirm with Praful whether Task Management is used on this site. If no: delete `/config/placeholder`. If yes: rename to `placeholders`, fill `external-service-url` / `external-service-payload`, preview it (README "Task Management DA plugin").
4. **Schema (#9–#12)** – schema editor → `product-schema` → Open to upgrade, then:
   1. `category`: options become flat `luma:` tags, multi-select on. Tag set (from the reference catalogue, split): `luma:men`, `luma:women`, `luma:tops`, `luma:bottoms`, `luma:jackets`, `luma:gear`, `luma:accessories`, `luma:new-luma-yoga-collection`, `luma:spring-collection`, `luma:summer-collection`, `luma:fall-collection`, `luma:winter-collection` – final list to be confirmed against the mobile-app instance tags.
   2. `damImageURL` → `image` (label "Image"); keep `externalImageURL` only if the reference model is wanted.
   3. Remove fields added by mistake; Save; confirm the warning is gone.
5. **Products (#10–#11)** – update the 57 documents under `/products-structured-content/**`: `category` → list of new tags (e.g. `lumaproducts:women/bottoms` → `luma:women`, `luma:bottoms`), image value moves to `image`. Done through the DA Source API in one script (dry-run diff first), then bulk preview + publish so the `product` index rebuilds.
6. **Missing products (#8)** – add the 24 products present in the reference catalogue and absent here (list from `productsListByPath …/luma-common-cf-products`), with images.
7. **Lister pages** – update `category` values of `category-products-lister` blocks on `/en/men-products`, `/en/women-products`, `/en/gear-products`, `/en/yoga-products`, home to the new tags.
8. **Image options check (#11)** – on one test product: (a) Upload, (b) Browse AEM Assets, (c) external URL if kept; preview each, check the lister card, the detail page and the cart thumbnail.

### Phase C – verify and hand over

1. Branch preview against reference at 1440 / 1024 / 375 for items 1–6; data layer `page.name` on 3 pages.
2. After Phase B: product index row count, categories per product, every lister page shows products, detail page image + alt for each image option.
3. Reply on Praful's document per item with link + screenshot.

## Open questions

- Tag taxonomy in the mobile-app instance (AEM author) – final tag names, need access or an export.
- Is the decisioning activity limited to the reference host?
- Is Task Management (Workfront) meant to run on this site (decides #7)?

## Phase B status (29 Dec 2026)

Done in DA and **previewed only** (aem.page). Nothing published to aem.live yet:

- `/nav`: 4th section with Style `TopRibbon`. On the branch preview the decisioning offer fills it.
- Titles without "(AEM Forms)": `/en/checkout`, `/en/luma-plus`, `/en/registration`, `/en/sign-in`.
- `product-schema`: `damImageURL` → `image`, `category` → array of `luma:` tags (multi-select, 12 tags).
- 58 product documents migrated (`category` list, `image`), tags taken from the old value plus the
  reference catalogue for the same SKU (e.g. gear → `luma:gear`, `luma:accessories`). `gear/24-mg01-copy`
  (an unpublished duplicate) was migrated but not previewed.
- 25 products added from the reference catalogue: `fall-collection/` (8), `summer-collection/` (10),
  `winter-collection/` (6), `men/mt02`. Images ingested into DA media.
- Listing pages use `folder` / `skus`, not tags: no change needed.

Still to do:

1. Merge the code PR, **then** publish `/nav`, the 4 pages and every product document (the product index
   is built from published content only; the live code before the merge cannot read tag lists).
2. After publishing: check `/products-structured-content/query-index.json` – 82 rows, `category` holds the
   tags separated by whitespace (the code also accepts commas); if the tags run together, change the
   `category` selector in `helix-query.yaml` to the `li` elements.
3. Config: move `/config/placeholder` to `/config/placeholders` once the Workfront values are known.
4. Open `product-schema` in the schema editor to confirm the "Upgrade available" warning is gone.
5. Optional listing pages for the fall / summer / winter collections.

Backups of every DA document changed are kept outside the repo (scratchpad `da/backup/`).
