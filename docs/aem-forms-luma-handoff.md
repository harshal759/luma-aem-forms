# AEM Forms on the Luma EDS site: approach, work done, links

Written for Milan Devnath (and his Claude) to pick up or review. Status date: 2 Dec 2026.

## 1. Goal

Make the Luma forms (join-us, create-account, sign-in, checkout) work with AEP on an Edge Delivery site, in two versions that live in the same repo family:

1. **DA-only version.** Sheet-driven forms (form fields live in a DA sheet). Done for all four forms.
2. **AEM Forms version.** The form is built in AEM Forms (Universal Editor), published to Edge Delivery, and rendered on the DA site by the Adaptive Forms block. **Started: join-us is done, the other three are not.**

The UI must match the live Luma site (luma.adobedemosystem.com). Post-submit behaviour (success messages, redirects, header update) is deferred.

## 2. Approach for the AEM Forms version

- **Same as the AEP POC** for everything except the public URL: the form is created in AEM, each field's `name` is its data layer path (for example `personalEmail.address`), and the Submit button has a Rule Editor rule that calls the POC custom function `trackSubmit(eventName, email)`. `trackSubmit` validates, pushes the values into `window.dataLayer`, sets the Launch identity, fires the Launch event and submits.
- **Milan's idea, used only for the public URL:** the form is published to Edge Delivery and fetched from its EDS URL (`https://main--luma-site--harshal759.aem.page/forms/<name>`) instead of an AEM Publish URL.
- **Which repo holds the form's EDS config:** each form is created with "Create New EDS Configuration" pointing at `https://github.com/harshal759/luma-site` (ref `main`). That repo needs the `paths.json` mapping `/content/forms/af/:/forms/` (done) and an `af-forms` index in `helix-query.yaml` (done).
- **The shared Luma site config is NOT used and NOT changed.** `/conf/luma-site/settings/cloudconfigs/edge-delivery-service-configuration` points at `svfranklindemo/luma-site`, which we have no access to.
- **CORS:** the page fetches the form from another origin, so the `luma-site` site config got a header rule: `/forms/**` returns `Access-Control-Allow-Origin: *` (set through the EDS config API, `headers.json`). Milan's site has the same.
- **Block layout:** the two versions use separate branches of `luma-site-da`. On branch `aem-forms` the AEM Forms block is named `form` (so the custom functions path is the POC's `/blocks/form/functions.js`). On branch `da-forms` the `form` block is the sheet-driven one. Content in DA is shared across branches, so the sheet pages work on the `da-forms` host and the `-aem` copy pages work on the `aem-forms` host.
- **One code change from the POC:** in `blocks/form/form.js` the public form URL is read from the link's `title`, because Edge Delivery rewrites `*.aem.page` links in DA pages to relative paths and keeps the original address in `title`. Everything else in the block is the POC code.

## 3. What was done

### Sheet-driven forms (branch `da-forms`)
- All four forms built and checked against the live Luma UI: join-us, create-account, sign-in, checkout. Tracking is set per page with key/value rows on the form block (`submit-event`, `form-id`, `consent-path`, `identity`, `lookup`, and so on). Code: `blocks/form/*`, `scripts/aep-form.js`.

### AEM Forms version (branch `aem-forms`)
- `luma-join-us` form created in AEM at `/content/forms/af/luma-join-us`: heading, First Name, Last Name, Email, Phone, Submit.
  - Field names: `person.name.firstName`, `person.name.lastName`, `personalEmail.address`, `mobilePhone.number`.
  - Submit rule: `trackSubmit('formSubmit', $form."personalEmail.address".$value)`.
  - Form settings as in the POC: REST endpoint `https://httpbin.org/post`, custom functions path `/blocks/form/functions.js`.
  - The fields and the rule were written with a Sling import copied from the POC form's nodes, then published from the Universal Editor to preview.
- Published to Edge Delivery preview; public URL below.
- DA copy page `/en/luma-plus-aem` holds a `Form (join-us)` block whose link points at the public form URL.
- Styling: `blocks/form/form.css` has a join-us section that makes the AEM form match the sheet version. Measured against the sheet version at desktop width, the section, form, heading, button and input sizes match. Two rows differ by about 1px.

### Repos
- `luma-site`: `paths.json` forms mapping, `af-forms` index in `helix-query.yaml`, merged to `main`. A separate branch `sync-parent` merges the parent repo (`svfranklindemo/migration-parent-repo`) into our copy. Two CSS conflicts (securbank and wehealthcare themes) were resolved by keeping both sides. It is not merged to `main`.

## 4. Test results for join-us (fake users, real AEP calls)

| Check | Sheet (`da-forms` host) | AEM (`aem-forms` host) |
|---|---|---|
| Form renders, data-layer field names | pass | pass |
| Launch and Web SDK loaded | pass | pass |
| Data layer updated while typing | pass | no, only on submit (as in the POC) |
| Data layer correct after submit | pass | pass |
| `formSubmit` event fires | pass | pass |
| Launch identity and Profile - Email set | pass | pass |
| AEP profile call (`dcs.adobedc.net`) with email, names, phone | pass | pass |
| Submit to AEM Publish | not applicable | fails: "Failed to fetch" (CORS) |

Known gaps:
- **Submit to AEM Publish** fails from the aem.page host. The Publish CORS policy (`CORSPolicyImpl~da-demo-forms` in `mobile-app`) does not allow `https://aem-forms--luma-site-da--harshal759.aem.page` yet, and the Sling Referrer Filter may also reject it (see the POC doc). AEP still receives the event.
- The sheet version also sets `form.action = join-luma-plus-action` and `joinLumaLoyaltyConsent = true`. The AEM form does not set them yet.
- Not tested: `page-view`, phone-width layout of the AEM form, the success popup.
- The Rule Editor will not list `trackSubmit` while `luma-site/blocks/form/functions.js` lacks the POC functions. Adding the POC `functions.js` to `luma-site` is not done.
- create-account, sign-in and checkout exist only as sheet forms so far.

## 5. URLs

Authoring
- AEM author: https://author-p35437-e2207568.adobeaemcloud.com
- Forms console: https://author-p35437-e2207568.adobeaemcloud.com/aem/forms.html/content/dam/formsanddocuments
- join-us form in the Universal Editor: https://author-p35437-e2207568.adobeaemcloud.com/ui#/@adobeliveex3/aem/universal-editor/canvas/author-p35437-e2207568.adobeaemcloud.com/content/forms/af/luma-join-us.html
- The form's EDS config (node): `/conf/forms/luma-join-us/settings/cloudconfigs/edge-delivery-service-configuration` (owner `harshal759`, repo `luma-site`)
- DA site: https://da.live/#/harshal759/luma-site-da
- Pages: `/en/luma-plus` (sheet version) and `/en/luma-plus-aem` (AEM version)

Testing
- Public form (EDS preview): https://main--luma-site--harshal759.aem.page/forms/luma-join-us
- Sheet version page: https://da-forms--luma-site-da--harshal759.aem.page/en/luma-plus
- AEM version page: https://aem-forms--luma-site-da--harshal759.aem.page/en/luma-plus-aem
- Local: `aem up` in `luma-site-da` serves the checked-out branch (port 3001 in our setup); content comes from the `main` preview.

GitHub
- Site code: https://github.com/harshal759/luma-site-da (branches `da-forms`, `aem-forms`, `main`)
- Form EDS config repo: https://github.com/harshal759/luma-site (`main`; branch `sync-parent`)
- AEP POC with the original forms and docs: https://github.com/harshal759/da-aep-poc (branch `aep-poc`, see `docs/aep-integration.md`)
- Publish CORS config: `prafful-s/mobile-app`, file `ui.config/.../config.publish/com.adobe.granite.cors.impl.CORSPolicyImpl~da-demo-forms.cfg.json`

## 6. How to add the next AEM form (what we did for join-us)

1. Forms console, Create, Adaptive Form, Blank Form (Edge Delivery Services). Title and name `luma-<form>`. Pick "Create New EDS Configuration" with `https://github.com/harshal759/luma-site` and the default path.
2. Name every field with its data layer path. Put the rule on the Submit button: `trackSubmit('<event>', <email field>)`. Set the custom functions path to `/blocks/form/functions.js`. Match the field widths to the sheet version with `colspan`.
3. Publish to preview from the Universal Editor (Publish, Preview). The public URL is `https://main--luma-site--harshal759.aem.page/forms/<name>`. Check its `<pre><code>` holds the form definition.
4. In DA, copy the sheet page to a `-aem` page and replace the form block's link with the public URL. Preview it on `main` and `aem-forms`.
5. Add that form's styles to `blocks/form/form.css` on `aem-forms`, copied from the sheet version's section on `da-forms` with the selectors mapped to the AEM markup.

## 7. Not changed

- The shared Luma site config (`/conf/luma-site`, owner `svfranklindemo`).
- Any Java in `mobile-app`.
