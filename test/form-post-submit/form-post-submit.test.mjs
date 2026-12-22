// Run with: node --test test/form-post-submit
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const store = () => {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
};

const fetchCalls = [];
let sheet = { data: [] };

globalThis.window = globalThis;
globalThis.document = {
  addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], documentElement: {}, head: {}, body: {}, readyState: 'complete', createElement: () => ({}),
};
globalThis.location = {
  href: 'http://localhost/en/x', search: '', pathname: '/en/x', origin: 'http://localhost', hostname: 'localhost',
};
globalThis.fetch = async (url, options) => {
  fetchCalls.push({ url: String(url), options });
  // the placeholders and the Experience Platform profile lookup the sign-in uses
  let body = sheet;
  if (String(url).includes('/placeholders.json')) {
    body = { data: [{ Key: 'orgId', Text: 'org' }, { Key: 'sandboxName', Text: 'box' }] };
  } else if (String(url).includes('/profile/email/')) {
    const email = decodeURIComponent(String(url).split('/profile/email/')[1].split('?')[0]).toLowerCase();
    const entity = profiles[email];
    body = { status: 'success', result: entity ? { id: { entity } } : {} };
  }
  const response = { ok: true, json: async () => body };
  return { ...response, clone: () => response };
};

const profile = (email, firstName) => ({
  identityMap: { email: [{ id: email }] },
  person: { name: { firstName } },
});
const profiles = {
  'jo@example.com': profile('jo@example.com', 'Jo'),
  'a@b.co': profile('a@b.co', 'Al'),
};

const {
  runPostSubmit, inferFormType, signOut, safeRedirect, withoutSensitive, toDataLayerShape, findEmail, isLoggedIn, getRegisteredUser,
  REGISTERED_USER_KEY, CHECKOUT_STEP_KEY, prefillValues,
} = await import('../../scripts/form-post-submit.js');

let dataLayerUpdates;
beforeEach(() => {
  globalThis.localStorage = store();
  globalThis.sessionStorage = store();
  fetchCalls.length = 0;
  dataLayerUpdates = [];
  window.updateDataLayer = (u) => dataLayerUpdates.push(u);
  sheet = { data: [] };
});

const registerValues = {
  'person.name.firstName': 'Jo',
  'person.name.lastName': 'Test',
  'personalEmail.address': 'jo@example.com',
  password: 'secret-pass',
  '@createAccountConsent': 'true',
};

test('strips passwords and card data', () => {
  assert.deepEqual(withoutSensitive({ a: '1', password: 'x', cardNumber: '4111', cvv: '1' }), { a: '1' });
});

test('turns data layer names into a nested shape and ignores form-only names', () => {
  assert.deepEqual(toDataLayerShape({ 'a.b': '1', '@c': '2', plain: '3', 'e.f': '' }), { a: { b: '1' }, c: '2' });
});

test('finds the email field', () => {
  assert.equal(findEmail(registerValues), 'jo@example.com');
  assert.equal(findEmail({ x: '1' }), '');
});

test('registration saves the profile without the password', async () => {
  await runPostSubmit({ config: { 'form-type': 'registration' }, values: registerValues });
  const saved = getRegisteredUser();
  assert.equal(saved.email, 'jo@example.com');
  assert.equal(saved.profile.person.name.firstName, 'Jo');
  assert.equal(saved.profile.createAccountConsent, 'true');
  assert.ok(!JSON.stringify(saved).includes('secret-pass'));
  assert.ok(localStorage.getItem(REGISTERED_USER_KEY));
  assert.ok(localStorage.getItem('com.adobe.reactor.dataElements.Profile - Email'));
});

test('sign-in logs in and loads the looked-up profile into the data layer', async () => {
  const outcome = await runPostSubmit({
    config: { 'form-type': 'sign-in' },
    values: { 'personalEmail.address': 'JO@example.com', password: 'anything' },
  });
  assert.equal(outcome.error, undefined);
  assert.equal(isLoggedIn(), true);
  assert.equal(dataLayerUpdates.at(-1).person.name.firstName, 'Jo');
  assert.equal(getRegisteredUser().email, 'jo@example.com');
  assert.ok(!JSON.stringify(fetchCalls).includes('anything'));
});

test('sign-in with an email that has no profile is refused and saves nothing', async () => {
  const outcome = await runPostSubmit({
    config: { 'form-type': 'sign-in', redirect: '/' },
    values: { 'personalEmail.address': 'other@example.com' },
  });
  assert.match(outcome.error, /^Profile not found/);
  assert.equal(outcome.redirectTo, '');
  assert.equal(isLoggedIn(), false);
  assert.equal(getRegisteredUser(), null);
  assert.equal(dataLayerUpdates.length, 0);
});

test('the saved account pre-fills sign-in and checkout', async () => {
  await runPostSubmit({ config: { 'form-type': 'registration' }, values: registerValues });
  assert.deepEqual(prefillValues('sign-in', ['personalEmail.address', 'password']), { 'personalEmail.address': 'jo@example.com' });
  assert.deepEqual(prefillValues('checkout', ['person.name.firstName', 'personalEmail.address', 'homeAddress.city']), {
    'person.name.firstName': 'Jo',
    'personalEmail.address': 'jo@example.com',
  });
});

test('checkout keeps the delivery step but never the card', async () => {
  await runPostSubmit({
    config: { 'form-type': 'checkout' },
    values: { 'homeAddress.city': 'Town', '@paymentType': 'cards', cardNumber: '4111111111111111' },
  });
  const step = JSON.parse(sessionStorage.getItem(CHECKOUT_STEP_KEY));
  assert.equal(step.homeAddress.city, 'Town');
  assert.ok(!JSON.stringify(step).includes('4111'));
});

test('a redirect on this site is followed, after the delay when there is a message', async () => {
  const went = [];
  const out = await runPostSubmit({ config: { redirect: '/en/order-summary', 'redirect-delay': '0' }, values: {}, navigate: (p) => went.push(p) });
  assert.deepEqual(went, ['/en/order-summary']);
  assert.equal(out.redirectTo, '/en/order-summary');

  const later = [];
  await runPostSubmit({ config: { redirect: '/en/home', 'success-message': 'Thanks', 'redirect-delay': '20' }, values: {}, navigate: (p) => later.push(p) });
  assert.deepEqual(later, []);
  await new Promise((r) => { setTimeout(r, 60); });
  assert.deepEqual(later, ['/en/home']);
});

test('a redirect to another site is ignored', async () => {
  assert.equal(safeRedirect('https://evil.example/x'), '');
  assert.equal(safeRedirect('//evil.example/x'), '');
  assert.equal(safeRedirect('javascript:alert(1)'), '');
  assert.equal(safeRedirect('https://main--luma-site-da--harshal759.aem.page/en/cart.html?a=1'), '/en/cart?a=1');
  assert.equal(safeRedirect(''), '');
});

test('the webhook gets the values without sensitive fields', async () => {
  await runPostSubmit({ config: { webhook: 'https://hooks.example/x', 'form-id': 'reg' }, values: registerValues });
  const call = fetchCalls.find((c) => c.url === 'https://hooks.example/x');
  const body = JSON.parse(call.options.body);
  assert.equal(body.formId, 'reg');
  assert.equal(body.data['person.name.firstName'], 'Jo');
  assert.ok(!('password' in body.data));
});

test('a button data sheet is merged into the data layer', async () => {
  sheet = { data: [{ Name: 'form.source', Value: 'footer' }, { Name: 'password', Value: 'x' }] };
  await runPostSubmit({ config: { 'button-data': '/forms/extra.json' }, values: {} });
  assert.deepEqual(dataLayerUpdates.at(-1), { form: { source: 'footer' } });
});

test('a generic form with no settings does nothing and does not fail', async () => {
  const out = await runPostSubmit({ values: { a: '1' } });
  assert.deepEqual(out, { redirectTo: '', message: '' });
  assert.equal(fetchCalls.length, 0);
});

test('the form type is worked out from the submit event or the form title', () => {
  assert.equal(inferFormType('signIn'), 'sign-in');
  assert.equal(inferFormType('registration'), 'registration');
  assert.equal(inferFormType('luma-create-account'), 'registration');
  assert.equal(inferFormType('formSubmit'), 'join');
  assert.equal(inferFormType('luma-join-us'), 'join');
  assert.equal(inferFormType('luma-checkout'), 'checkout');
  assert.equal(inferFormType(undefined, ''), '');
});

test('a registration is saved without an authored form-type, using the submit event', async () => {
  await runPostSubmit({
    config: { 'submit-event': 'registration' },
    values: { 'personalEmail.address': 'a@b.co', 'person.name.firstName': 'Jo', password: 'nope' },
  });
  const user = getRegisteredUser();
  assert.equal(user.email, 'a@b.co');
  assert.ok(!JSON.stringify(user).includes('nope'));
});

test('sign-in tells the page and signing out removes only the signed-in flag', async () => {
  const events = [];
  window.dispatchEvent = (e) => events.push(e.type);
  await runPostSubmit({ config: { 'form-type': 'registration' }, values: { 'personalEmail.address': 'a@b.co' } });
  await runPostSubmit({ config: { 'form-type': 'sign-in' }, values: { 'personalEmail.address': 'a@b.co' } });
  assert.ok(isLoggedIn());
  assert.deepEqual(events, ['auth-changed']);
  signOut();
  assert.ok(!isLoggedIn());
  assert.equal(getRegisteredUser().email, 'a@b.co');
  assert.deepEqual(events, ['auth-changed', 'auth-changed']);
  delete window.dispatchEvent;
});
