// What happens AFTER a form is submitted: save the visitor, call a webhook, merge a data sheet,
// show a message and move on. It does not depend on how the form was built, so the sheet-driven DA
// form block and the AEM adaptive form call the same function with a plain { name: value } object.
//
// trackForm() (aep-form.js) still does the data layer and the Launch event while the form is typed
// into and when it is submitted. This module runs once the submit has succeeded.
//
// Authored settings (rows of the Form block, or form properties in AEM). All of them are optional:
//   form-type        | registration | sign-in | join | checkout | (empty = worked out from submit-event or form-id)
//   webhook          | https://... a JSON POST of the values, without passwords or card data
//   webhook-form-id  | name sent with the webhook (default: form-id)
//   button-data      | /forms/data.json  a sheet of data layer values merged on submit
//   success-message  | shown as a popup (showSuccessToast below; the form block shows it, this module reports it back)
//   redirect         | /en/order-summary  where to go after a submit
//   redirect-delay   | 2000  milliseconds to wait before the redirect (default 0, or 2000 with a message)
//
// What each form type saves (this is demo data: there is no server, and a password is never kept):
//   registration  the profile, so the sign-in can load it: localStorage project_registered_user
//   sign-in       project_user_logged_in, the Launch identity, and the saved profile into the data layer
//   join          nothing extra (the Launch email is set by trackForm)
//   checkout      the delivery step, without card data: sessionStorage checkout_shipping_step

import { setLaunchIdentity } from './aep-form.js';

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
 * Turns { 'person.name.firstName': 'Jo', '@paymentType': 'cards' } into the nested data layer shape.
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

function signIn(values, email) {
  const local = storage('localStorage');
  local?.setItem(LOGGED_IN_KEY, 'true');
  if (email) setLaunchIdentity(email);
  // the demo has no server: the saved registration is used when it is the same email
  const user = getRegisteredUser();
  if (user?.profile && (!email || !user.email || user.email.toLowerCase() === email.toLowerCase())) {
    updateDataLayer(user.profile);
  }
  notifyAuthChanged();
}

/** Signs the visitor out: removes the signed-in flag (the saved registration stays) and tells the page. */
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
 * Shows a short green message over the page (the authored success-message row), which fades out by itself.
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

const TYPES = { registration, 'sign-in': signIn, join: () => {}, checkout };

/**
 * Works out the form type when no form-type is authored, from a hint such as the submit event name
 * (signIn, registration, formSubmit, checkout) or the form title (luma-sign-in, luma-create-account).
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
 * @param {Function} [options.navigate] Moves to a path, replaceable for tests (default: location.href)
 * @returns {Promise<{ redirectTo: string, message: string }>} what was decided, for the caller to show
 */
export async function runPostSubmit({ config = {}, values = {}, navigate } = {}) {
  const type = String(config['form-type'] || inferFormType(config['submit-event'], config['form-id'])).trim().toLowerCase();
  const email = findEmail(values);

  if (TYPES[type]) TYPES[type](values, email);
  if (config['button-data']) await applyButtonData(config['button-data']);
  const webhook = String(config.webhook || '').trim();
  if (webhook) await callWebhook(webhook, config['webhook-form-id'] || config['form-id'] || type, values);

  const message = config['success-message'] || '';
  const redirectTo = safeRedirect(config.redirect);
  if (redirectTo) {
    const delay = config['redirect-delay'] !== undefined
      ? Number(config['redirect-delay']) || 0
      : (message ? DEFAULT_MESSAGE_DELAY : 0);
    const go = navigate || ((path) => { window.location.href = path; });
    if (delay > 0) setTimeout(() => go(redirectTo), delay);
    else go(redirectTo);
  }
  return { redirectTo, message };
}
