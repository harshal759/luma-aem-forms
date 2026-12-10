// Self-check for the form rule functions. Run: node test/form/functions.test.mjs
import assert from 'node:assert/strict';
import { setDataLayer, mapValue } from '../../blocks/form/functions.js';

const SHIPPING = 'standardShipping=0, groundShipping=10, priorityShipping=20, expressShipping=30, pickupShipping=0';

// mapValue
assert.equal(mapValue('expressShipping', SHIPPING), 30);
assert.equal(mapValue('standardShipping', SHIPPING), 0);
assert.equal(mapValue(' groundShipping ', SHIPPING), 10);
assert.equal(mapValue('unknown', SHIPPING), undefined);
assert.equal(mapValue('', SHIPPING), undefined);
assert.equal(mapValue(null, SHIPPING), undefined);
assert.equal(mapValue('a', 'a=, b=1'), undefined);
assert.equal(mapValue('a', 'a=x'), undefined);
assert.equal(mapValue('a', ''), undefined);

// setDataLayer: no window (the form's Web Worker) does nothing
assert.equal(setDataLayer('form.action', 'x'), false);

// setDataLayer with a page data layer
const pushed = [];
// eslint-disable-next-line no-undef
globalThis.window = { updateDataLayer: (updates) => pushed.push(updates) };

assert.equal(setDataLayer('form.action', 'join-luma-plus-action'), true);
assert.equal(setDataLayer('joinLumaLoyaltyConsent', 'true'), true);
assert.equal(setDataLayer('flag', 'false'), true);
assert.equal(setDataLayer('commerce.shipping.shippingAmount', mapValue('expressShipping', SHIPPING)), true);
assert.equal(setDataLayer('commerce.shipping.shippingAmount', mapValue('standardShipping', SHIPPING)), true);
assert.equal(setDataLayer('commerce.shipping.shippingAmount', mapValue('', SHIPPING)), false);
assert.equal(setDataLayer('password', 'secret'), false);

assert.deepEqual(pushed, [
  { form: { action: 'join-luma-plus-action' } },
  { joinLumaLoyaltyConsent: true },
  { flag: false },
  { commerce: { shipping: { shippingAmount: 30 } } },
  { commerce: { shipping: { shippingAmount: 0 } } },
]);

// eslint-disable-next-line no-console
console.log('functions.test: all checks passed');
