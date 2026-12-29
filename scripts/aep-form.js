// AEP tracking for sheet-driven forms (DA only, no AEM Forms).
// A field's Name in the form sheet is its data layer path, for example personalEmail.address.
// The page author sets the tracking in key/value rows of the Form block:
//   submit-event | formSubmit
//   form-id | join-luma-plus-action
//   consent-path | joinLumaLoyaltyConsent   (optional, set on submit)
//   consent-value | true                    (optional, 'true' / 'false' sets a boolean, otherwise
//     the string 'true')
//   identity | true                         (optional, stores the email as the Launch identity)
//   reset | product                         (optional, comma list of data layer objects to empty
//     on submit)
//   prefill | true                          (optional, fills the fields from the data layer)
//   start-event | form-start                (optional)
//   abandon-event | form-abandoned          (optional)
//   success-message | Thank you. ...        (optional, shown as a popup)
//   lookup | a.b -> c.d: x=1, y=2          (optional, sets c.d from the value of a.b, for example
//     a shipping amount)
//
// Field names in the form sheet:
//   person.name.firstName   a name with a dot is a data layer path
//   @paymentType            a name starting with @ is a data layer path without a dot
//   @createAccountConsent   an @ checkbox is sent as true or false
//   password                any other name stays form-only

import { toClassName } from './aem.js';
import { dispatchCustomEvent } from './custom-events.js';

/**
 * Reads the key/value rows of a block (rows without a link) into an object.
 * The keys are lower-cased and dashed, so "Submit Event" becomes "submit-event".
 */
export function readBlockConfig(block) {
  const config = {};
  [...block.children].forEach((row) => {
    if (row.querySelector('a')) return;
    const [keyCell, valueCell] = [...row.children];
    if (!keyCell || !valueCell) return;
    const key = toClassName(keyCell.textContent.trim());
    if (key) config[key] = valueCell.textContent.trim();
  });
  return config;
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

function dataLayerPath(name) {
  if (name.startsWith('@')) return name.slice(1);
  return name.includes('.') ? name : null;
}

function getNested(obj, path) {
  return path.split('.').reduce((current, part) => current?.[part], obj);
}

/** "a.b -> c.d: x=1, y=2" sets c.d to the number paired with the value of a.b. */
function applyLookup(updates, lookup) {
  if (!lookup || !lookup.includes('->')) return;
  const [from, rest] = lookup.split('->');
  const [to, pairs] = (rest || '').split(':');
  const value = getNested(updates, from.trim());
  if (value === undefined || !to || !pairs) return;
  const match = pairs.split(',').map((pair) => pair.split('=').map((x) => x.trim()))
    .find(([key]) => key === value);
  if (match && match[1] !== undefined) setNested(updates, to.trim(), Number(match[1]));
}

/**
 * Turns { 'person.name.firstName': 'Jo' } into { person: { name: { firstName: 'Jo' } } }.
 * A name with a dot, or starting with @, is a data layer path. Any other name stays a form-only
 * field.
 */
function toDataLayerUpdates(form, payload, config) {
  const updates = {};
  Object.entries(payload).forEach(([name, value]) => {
    const path = dataLayerPath(name);
    if (path && value !== '' && value !== undefined) setNested(updates, path, value);
  });
  // an @ checkbox is sent as true or false
  form.querySelectorAll('input[type="checkbox"][name^="@"]').forEach((box) => {
    setNested(updates, box.name.slice(1), box.checked);
  });
  applyLookup(updates, config.lookup);
  return Object.keys(updates).length ? updates : null;
}

function pushValues(form, payload, config) {
  const updates = toDataLayerUpdates(form, payload, config);
  if (updates && typeof window.updateDataLayer === 'function') window.updateDataLayer(updates);
}

/**
 * Stores the email so the Launch "Profile - Email" data element resolves (same as the Luma join-us
 * block).
 */
export function setLaunchEmail(email) {
  const value = String(email || '').trim();
  if (!value) return;
  try {
    localStorage.setItem('com.adobe.reactor.dataElements.Profile - Email', value);
    // eslint-disable-next-line no-underscore-dangle
    window._satellite?.setVar?.('Profile - Email', value);
  } catch (e) {
    // storage can be blocked, ignore
  }
}

/** Stores the email as the Launch identity (Identities, Identity Map and Profile - Email). */
export function setLaunchIdentity(email) {
  const id = String(email || '').trim();
  if (!id) return;
  const identity = JSON.stringify({ Email: [{ id, primary: true, authenticatedState: 'authenticated' }] });
  try {
    localStorage.setItem('com.adobe.reactor.dataElements.Identities', identity);
    sessionStorage.setItem('com.adobe.reactor.dataElements.Identity Map', identity);
  } catch (e) {
    // storage can be blocked, ignore
  }
  setLaunchEmail(id);
}

/** Fills the form fields whose name is a dotted data layer path from the data layer. */
function prefillFromDataLayer(form) {
  [...form.elements].forEach((field) => {
    if (!field.name || !field.name.includes('.') || field.name.startsWith('@')) return;
    const value = getNested(window.dataLayer, field.name);
    if (value === undefined || value === null || value === '') return;
    if (field.type === 'checkbox') {
      field.checked = value === true || value === 'true' || value === 'y';
    } else if (field.type !== 'radio' && field.type !== 'submit') {
      field.value = value;
    }
  });
}

/**
 * Wires a rendered form to the data layer and Launch.
 * @param {HTMLFormElement} form
 * @param {object} config the block's key/value rows
 * @param {Function} getPayload returns the form's values by field name
 * @returns {{ submit: Function }} call submit() once the form is valid, before posting it
 */
export function trackForm(form, config, getPayload) {
  const sync = () => pushValues(form, getPayload(form), config);
  form.addEventListener('input', sync);
  form.addEventListener('change', sync);

  let submitted = false;
  let abandoned = false;
  const abandonEvent = config['abandon-event'];
  const abandon = () => {
    if (submitted || abandoned || !abandonEvent) return;
    abandoned = true;
    dispatchCustomEvent(abandonEvent);
  };
  window.addEventListener('pagehide', abandon);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') abandon();
  });

  if (config.prefill === 'true') {
    if (window._dataLayerReady) {
      prefillFromDataLayer(form);
    } else {
      document.addEventListener('dataLayerUpdated', () => prefillFromDataLayer(form), { once: true });
    }
  }

  if (config['start-event']) dispatchCustomEvent(config['start-event']);

  return {
    submit() {
      submitted = true;
      pushValues(form, getPayload(form), config);
      const email = form.querySelector('input[type="email"]')?.value;
      if (config.identity === 'true') setLaunchIdentity(email);
      else setLaunchEmail(email);

      const extra = {};
      if (config['form-id']) extra.form = { action: config['form-id'] };
      if (config['consent-path']) {
        const flag = config['consent-value'];
        setNested(extra, config['consent-path'], flag === 'true' || flag === 'false' ? flag === 'true' : 'true');
      }
      if (Object.keys(extra).length && typeof window.updateDataLayer === 'function') {
        window.updateDataLayer(extra);
      }
      if (config.reset && typeof window.updateDataLayer === 'function') {
        config.reset.split(',').map((k) => k.trim()).filter(Boolean)
          .forEach((key) => window.updateDataLayer({ [key]: {} }, false));
      }
      if (config['submit-event']) dispatchCustomEvent(config['submit-event']);
    },
  };
}
