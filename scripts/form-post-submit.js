// What happens AFTER a form is submitted: save the visitor, call a webhook, merge a data sheet,
// show a message and move on. It does not depend on how the form was built, so the sheet-driven DA
// form block and the AEM adaptive form call the same function with a plain { name: value } object.
//
// trackForm() (aep-form.js) still does the data layer and the Launch event while the form is typed
// into and when it is submitted. This module runs once the submit has succeeded.
//
// Authored settings (rows of the Form block, or form properties in AEM). All of them are optional:
//   form-type        | registration | sign-in | join | checkout | (empty = worked out from
//     submit-event or form-id)
//   webhook          | https://... a JSON POST of the values, without passwords or card data
//   webhook-form-id  | name sent with the webhook (default: form-id)
//   button-data      | /forms/data.json  a sheet of data layer values merged on submit
//   success-message  | shown as a popup (showSuccessToast below; the form block shows it, this
//     module reports it back)
//   redirect         | /en/order-summary  where to go after a submit
//   redirect-delay   | 2000  milliseconds to wait before the redirect (default 0, or 2000 with a
//     message)
//
// What each form type saves (this is demo data: there is no server, and a password is never kept):
//   registration  the profile, so the sign-in can load it: localStorage project_registered_user
//   sign-in       looks the profile up in Experience Platform (orgId and sandboxName from
//     /placeholders), then
//                 project_user_logged_in, the Launch identity and the profile into the data layer;
//                 an unknown email or a failed lookup shows an error and nothing is saved
//   join          nothing extra (the Launch email is set by trackForm)
//   checkout      the delivery step, without card data: sessionStorage checkout_shipping_step

import { setLaunchIdentity } from './aep-form.js';
import { fetchPlaceholders } from './aem.js';

export const REGISTERED_USER_KEY = 'project_registered_user';
export const LOGGED_IN_KEY = 'project_user_logged_in';
export const CHECKOUT_STEP_KEY = 'checkout_shipping_step';
export const AUTH_CHANGED_EVENT = 'auth-changed';

// Never kept in storage, never sent to a webhook (the data layer is copied into every event).
const SENSITIVE = /pass(word|wd|code)|pwd|cvv|cvc|card[-_.]?(number|no|num)|ssn|secret|token/i;

const DEFAULT_MESSAGE_DELAY = 2000;

function storage(kind) {
  try {
    return window[kind];
  } catch (e) {
    return null;
  }
}

function readJson(store, key) {
  try {
    return JSON.parse(store?.getItem(key) || 'null');
  } catch (e) {
    return null;
  }
}

function writeJson(store, key, value) {
  try {
    store?.setItem(key, JSON.stringify(value));
    return true;
  } catch (e) {
    return false;
  }
}

/** Removes the fields that must never be stored or sent. */
export function withoutSensitive(values = {}) {
  return Object.fromEntries(Object.entries(values).filter(([name]) => !SENSITIVE.test(name)));
}

function setNested(target, path, value) {
  const parts = path.split('.');
  let current = target;
  parts.forEach((part, i) => {
    if (i === parts.length - 1) {
      current[part] = value;
    } else {
      if (!current[part] || typeof current[part] !== 'object') current[part] = {};
      current = current[part];
    }
  });
}

/**
 * Turns { 'person.name.firstName': 'Jo', '@paymentType': 'cards' } into the nested data layer
 * shape.
 * Only names that are data layer paths are used: a name with a dot, or one that starts with @.
 */
export function toDataLayerShape(values = {}) {
  const shape = {};
  Object.entries(withoutSensitive(values)).forEach(([name, value]) => {
    const path = name.startsWith('@') ? name.slice(1) : name;
    if (!path || (!name.startsWith('@') && !name.includes('.'))) return;
    if (value === '' || value === undefined || value === null) return;
    setNested(shape, path, value);
  });
  return shape;
}

/** The first value whose field name looks like an email address. */
export function findEmail(values = {}) {
  const key = Object.keys(values).find((name) => /e-?mail/i.test(name) && values[name]);
  return key ? String(values[key]).trim() : '';
}

export function getRegisteredUser() {
  return readJson(storage('localStorage'), REGISTERED_USER_KEY);
}

export function isLoggedIn() {
  return storage('localStorage')?.getItem(LOGGED_IN_KEY) === 'true';
}

function generateUserId() {
  return `u${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

function updateDataLayer(updates) {
  if (updates && Object.keys(updates).length && typeof window.updateDataLayer === 'function') {
    window.updateDataLayer(updates);
  }
}

function registration(values, email) {
  const profile = toDataLayerShape(values);
  const saved = writeJson(storage('localStorage'), REGISTERED_USER_KEY, {
    email,
    profile,
    registeredAt: new Date().toISOString(),
    userId: generateUserId(),
  });
  if (email) setLaunchIdentity(email);
  return saved;
}

/** Tells the page the signed-in state changed (the header listens), without a Launch event. */
function notifyAuthChanged() {
  try {
    window.dispatchEvent?.(new CustomEvent(AUTH_CHANGED_EVENT));
  } catch (e) {
    // nothing is listening
  }
}

const PROFILE_API_BASE_URL = 'https://dsn.adobe.com/api/v2/profile/email';

// Experience Platform profile (XDM) path of each saved field, the same ones the create account
//   form sets.
const PROFILE_FIELD_PATHS = {
  firstName: 'person.name.firstName',
  lastName: 'person.name.lastName',
  email: 'personalEmail.address',
  phone: 'mobilePhone.number',
  streetAddress: 'homeAddress.street1',
  city: 'homeAddress.city',
  state: 'homeAddress.state',
  zipCode: 'homeAddress.postalCode',
  country: 'homeAddress.country',
};

const PROFILE_NOT_FOUND = 'Profile not found. Check if the profile identified by provided email exists in Platform.';
const SIGN_IN_FAILED = 'Sign-in failed. Please try again.';

/**
 * The profile entity for an email from the Experience Platform Profile API, or null when there is
 * none.
 */
async function fetchProfile(email) {
  // fetchPlaceholders lowercases keys: orgId -> orgid, sandboxName -> sandboxname
  const { orgid, sandboxname } = await fetchPlaceholders();
  if (!orgid || !sandboxname) throw new Error('orgId or sandboxName is missing in /placeholders');
  const url = `${PROFILE_API_BASE_URL}/${encodeURIComponent(email)}`
    + `?orgId=${encodeURIComponent(orgid)}&sandboxName=${encodeURIComponent(sandboxname)}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Profile API request failed: ${response.status}`);
  const data = await response.json();
  if (data?.status !== 'success') throw new Error('Profile API returned an unsuccessful response');
  // an unknown email still answers "success" with an empty result
  const [profile] = Object.values(data?.result || {});
  return profile?.entity || null;
}

async function signIn(values, email) {
  let entity;
  try {
    entity = email ? await fetchProfile(email) : null;
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error('Error checking profile via API:', e);
    return { error: SIGN_IN_FAILED };
  }
  if (!entity) return { error: PROFILE_NOT_FOUND };

  // the email comes from the identity map, the rest from the profile
  const profile = {};
  Object.entries(PROFILE_FIELD_PATHS).forEach(([, path]) => {
    const value = path.split('.').reduce((node, key) => node?.[key], entity);
    if (value) setNested(profile, path, value);
  });
  const profileEmail = entity.identityMap?.email?.[0]?.id || email;
  setNested(profile, 'personalEmail.address', profileEmail);

  const local = storage('localStorage');
  const known = getRegisteredUser();
  const sameUser = known?.email?.toLowerCase() === profileEmail.toLowerCase();
  writeJson(local, REGISTERED_USER_KEY, {
    ...(sameUser ? known : {}),
    email: profileEmail,
    profile,
    registeredAt: (sameUser && known.registeredAt) || new Date().toISOString(),
    userId: (sameUser && known.userId) || generateUserId(),
  });
  local?.setItem(LOGGED_IN_KEY, 'true');
  local?.setItem('com.adobe.reactor.dataElements.Profile - Email', profileEmail);
  window._satellite?.setVar?.('Profile - Email', profileEmail);
  setLaunchIdentity(profileEmail);
  updateDataLayer(profile);
  notifyAuthChanged();
  return {};
}

/**
 * Signs the visitor out: removes the signed-in flag (the saved registration stays) and tells the
 * page.
 */
export function signOut() {
  storage('localStorage')?.removeItem(LOGGED_IN_KEY);
  notifyAuthChanged();
}

function checkout(values) {
  writeJson(storage('sessionStorage'), CHECKOUT_STEP_KEY, {
    ...toDataLayerShape(values),
    savedAt: new Date().toISOString(),
  });
}

/** Merges a sheet of values into the data layer. The sheet has Name and Value columns. */
async function applyButtonData(url) {
  try {
    const { pathname } = new URL(url, window.location.origin);
    const resp = await fetch(pathname);
    if (!resp.ok) return;
    const json = await resp.json();
    const updates = {};
    (json.data || []).forEach((row) => {
      const name = row.Name || row.name || row.Key || row.key;
      const value = row.Value ?? row.value ?? row.Text ?? row.text;
      if (name && value !== undefined && !SENSITIVE.test(name)) setNested(updates, name, value);
    });
    updateDataLayer(updates);
  } catch (e) {
    // the sheet is optional
  }
}

async function callWebhook(url, formId, values) {
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ formId, data: withoutSensitive(values) }),
    });
    return resp.ok;
  } catch (e) {
    return false;
  }
}

/**
 * A redirect target on this site: a path, or a full URL of this site. Anything else is ignored,
 * so an authored value can never send a visitor to another host.
 * @param {string} target An authored path or URL
 * @returns {string} Path with its query, or an empty string
 */
export function safeRedirect(target) {
  const value = String(target || '').trim();
  if (!value) return '';
  try {
    const url = new URL(value, window.location.origin);
    const sameSite = url.origin === window.location.origin
      || /^[a-z0-9-]+--[a-z0-9-]+--[a-z0-9-]+\.aem\.(page|live)$/.test(url.hostname);
    if (!sameSite) return '';
    return `${url.pathname.replace(/\.html$/, '')}${url.search}${url.hash}`;
  } catch (e) {
    return '';
  }
}

/**
 * Shows a short green message over the page (the authored success-message row), which fades out by
 * itself.
 * The look is in the .form-success-* rules of the form styles.
 * @param {string} message The text to show
 */
export function showSuccessToast(message) {
  if (!message) return;
  const overlay = document.createElement('div');
  overlay.className = 'form-success-overlay';
  overlay.setAttribute('aria-live', 'polite');
  const popup = document.createElement('div');
  popup.className = 'form-success-popup';
  const icon = document.createElement('span');
  icon.className = 'form-success-icon';
  icon.setAttribute('aria-hidden', 'true');
  const text = document.createElement('p');
  text.className = 'form-success-text';
  text.textContent = message;
  popup.append(icon, text);
  overlay.append(popup);
  document.body.append(overlay);
  requestAnimationFrame(() => overlay.classList.add('visible'));
  setTimeout(() => {
    overlay.classList.remove('visible');
    setTimeout(() => overlay.remove(), 300);
  }, 3500);
}

/**
 * The values a form starts with, by field name: the email on sign-in, the saved account on
 * checkout,
 * and what the data layer already knows on registration.
 * @param {string} type registration, sign-in or checkout
 * @param {string[]} names The names of the form's fields
 * @returns {object} { name: value }, only for the fields that have a value
 */
export function prefillValues(type, names = []) {
  const user = getRegisteredUser();
  const read = (source, path) => path.split('.').reduce((node, key) => node?.[key], source);
  const known = { ...(user?.profile || {}) };
  if (user?.email) known.personalEmail = { address: user.email };
  let source;
  let wanted = names;
  if (type === 'sign-in') {
    const email = storage('localStorage')?.getItem('com.adobe.reactor.dataElements.Profile - Email') || user?.email;
    source = { personalEmail: { address: String(email || '').replace(/[*"']/g, '').trim() } };
  } else if (type === 'checkout') {
    source = known;
    wanted = names.filter((name) => ['person.name.firstName', 'person.name.lastName', 'personalEmail.address', 'mobilePhone.number'].includes(name));
  } else if (type === 'registration') {
    source = window.dataLayer;
    wanted = names.filter((name) => name.includes('.') && !name.startsWith('consents.'));
  }
  if (!source) return {};
  return Object.fromEntries(wanted
    .map((name) => [name, read(source, name)])
    .filter(([, value]) => typeof value === 'string' && value !== ''));
}

const TYPES = {
  registration, 'sign-in': signIn, join: () => {}, checkout,
};

/**
 * Works out the form type when no form-type is authored, from a hint such as the submit event name
 * (signIn, registration, formSubmit, checkout) or the form title
 * (luma-sign-in, luma-create-account).
 * @param {...string} hints Names that tell what the form is
 * @returns {string} registration, sign-in, join, checkout, or an empty string
 */
export function inferFormType(...hints) {
  const text = hints.filter(Boolean).join(' ').toLowerCase();
  if (/sign-?in|log-?in/.test(text)) return 'sign-in';
  if (/regist|create-?account/.test(text)) return 'registration';
  if (/checkout/.test(text)) return 'checkout';
  if (/join|formsubmit/.test(text)) return 'join';
  return '';
}

/**
 * Runs the after-submit steps for a form.
 * @param {object} options
 * @param {object} options.config The form's authored settings (see the top of this file)
 * @param {object} options.values The submitted values by field name, { name: value }
 * @param {Function} [options.navigate] Moves to a path, replaceable for tests
 *   (default: location.href)
 * @returns {Promise<{ redirectTo: string, message: string, error?: string }>} what was decided,
 *   for the caller to show
 */
export async function runPostSubmit({ config = {}, values = {}, navigate } = {}) {
  const type = String(config['form-type'] || inferFormType(config['submit-event'], config['form-id'])).trim().toLowerCase();
  const email = findEmail(values);

  const outcome = TYPES[type] ? await TYPES[type](values, email) : undefined;
  if (outcome?.error) return { redirectTo: '', message: '', error: outcome.error };
  if (config['button-data']) await applyButtonData(config['button-data']);
  const webhook = String(config.webhook || '').trim();
  if (webhook) await callWebhook(webhook, config['webhook-form-id'] || config['form-id'] || type, values);

  const message = config['success-message'] || '';
  const redirectTo = safeRedirect(config.redirect);
  if (redirectTo) {
    let delay = message ? DEFAULT_MESSAGE_DELAY : 0;
    if (config['redirect-delay'] !== undefined) delay = Number(config['redirect-delay']) || 0;
    const go = navigate || ((path) => { window.location.href = path; });
    if (delay > 0) setTimeout(() => go(redirectTo), delay);
    else go(redirectTo);
  }
  return { redirectTo, message };
}
