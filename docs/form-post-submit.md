# Form post-submit logic

`scripts/form-post-submit.js` is what happens **after a form is submitted**: save the visitor, call a
webhook, merge a data sheet, show a message and move on. It only needs a plain `{ name: value }`
object and the form's authored settings, so the DA form block and the AEM adaptive form can share it.

`trackForm()` in `scripts/aep-form.js` still does the data layer and the Launch event. This module runs
once the submit has succeeded.

## Settings (all optional)

Rows of the Form block in DA, or form properties in AEM.

| Setting | Example | What it does |
|---|---|---|
| `form-type` | `registration`, `sign-in`, `join`, `checkout` | picks what is saved (below); empty = worked out from the submit event or form title |
| `success-message` | `Account created!` | returned to the caller, which shows it as a popup |
| `redirect` | `/en/order-summary` | where to go after the submit; only this site, any other host is ignored |
| `redirect-delay` | `2000` | milliseconds before the redirect (default 0, or 2000 when there is a message) |
| `webhook` | `https://...` | JSON POST of the values, without passwords or card data |
| `webhook-form-id` | `registration-form` | sent with the webhook (default: `form-id`) |
| `button-data` | `/forms/extra.json` | sheet with Name and Value columns, merged into the data layer |

## What each form type saves

This is demo behaviour: there is no server, and **a password or card number is never kept or sent**.

| `form-type` | After submit |
|---|---|
| `registration` | saves the profile (data layer shaped) to `localStorage.project_registered_user`, sets the Launch identity |
| `sign-in` | looks the email up in Experience Platform (`orgId` and `sandboxName` from `/placeholders`). Unknown email: "Profile not found" message, nothing saved. Found: `localStorage.project_user_logged_in`, the Launch identity and the profile in the data layer, and only then the `signIn` event. There is no password check |
| `join` | nothing extra (the Launch email is set by `trackForm`) |
| `checkout` | saves the delivery step (no card) to `sessionStorage.checkout_shipping_step` |

## Before the submit

- `prefillValues` fills the email on sign-in, name, email and phone on checkout, and the known details on registration.
- `trackSubmit` (`blocks/form/functions.js`) refuses a registration date of birth that is not `YYYY-MM-DD`, and on checkout records the two consent switches as true or false and standard shipping when none is picked.

Field names that count as data layer paths: a name with a dot (`person.name.firstName`) or a name that
starts with `@` (`@paymentType`). Other names stay form-only.

The header (`blocks/header/header.js`) shows a profile button with the first name and a Sign out menu instead of the Sign In link while `isLoggedIn()` is true, and follows sign-in and sign-out without a reload through the `auth-changed` event. `signOut()` removes the signed-in flag; the saved registration stays.

Helpers for other blocks: `signOut()`, `isLoggedIn()`, `getRegisteredUser()`, `safeRedirect(path)`, `withoutSensitive(values)`.

## Where it is called

- **DA form block** (`blocks/form/form.js`): after a successful submit, `runPostSubmit({ config, values })`
  with the block's rows as the config. The checkout redirect to the order summary works through
  `redirect`, which the form block could not do before.
- **AEM adaptive form** (`blocks/form/submit.js`): `submitSuccess` reads the submitted values before the form
  resets and calls `runPostSubmit`. The settings come from block rows (`form-type`, `webhook`,
  `webhook-form-id`, `button-data`, `redirect-delay`); the `redirect` row, the redirect URL and the thank-you
  message keep working as before, from the AEM form. `form-id` is the form title (or the last part of the form path).

## Form type

When `form-type` is not authored it is worked out from the `submit-event` row (DA) or the form title (AEM):
`signIn` / `luma-sign-in` is sign-in, `registration` / `luma-create-account` is registration,
`checkout` is checkout, `formSubmit` / `luma-join-us` is join. So the existing pages need no new rows. On AEM the name is the form title, or the last part of the form path when the title is empty.

## Test

```
node --test test/form-post-submit/form-post-submit.test.mjs
```
