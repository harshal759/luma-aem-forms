/*
 * Checkout summary: a Summary box (items, subtotal, shipping, discount, total) in the Account
 * column
 * of a checkout form, read from the cart in the data layer.
 * It lives only here: the form block is not changed. scripts.js loads this file on a page that has
 * a form with the checkout class, and the form is found by watching the page, because the form is
 * built after the page loads.
 * The shipping amount comes from the chosen shipping method (SHIPPING_AMOUNTS below), is shown but
 * not
 * added to the total (as on the reference), and is written to the data layer
 * (commerce.shipping.shippingAmount) so the order summary page
 * shows the same amount.
 * The same file is used by the DA form and the AEM form: both name the Account group "account" and
 * give the shipping options the values below.
 */
const FORM = 'main .form.checkout';
const ACCOUNT = 'fieldset[name="account"], fieldset.field-account';
const BOX = 'checkout-summary';
const SHIPPING_METHOD = 'input[type="radio"][name$="shippingMethod"]';
// the shipping amount of each shipping option
const SHIPPING_AMOUNTS = {
  standardShipping: 0,
  groundShipping: 10,
  priorityShipping: 20,
  expressShipping: 30,
  pickupShipping: 0,
};

const STYLE = `
.form.checkout .${BOX} {
  grid-column: 1 / -1;
  margin-top: 24px;
  padding: 20px 24px;
  background: #f8f9fa;
  border: 1px solid #e9ecef;
  border-radius: 8px;
}

.form.checkout .${BOX} h2 {
  margin: 0 0 8px;
  font-size: 16px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.form.checkout .${BOX}-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 0;
  font-size: 14px;
  color: #495057;
}

.form.checkout .${BOX}-total {
  margin-top: 8px;
  padding-top: 14px;
  border-top: 2px solid #212529;
  font-size: 18px;
  font-weight: 700;
  color: #212529;
}
`;

function getDataLayerValue(path) {
  if (window.getDataLayerProperty) return window.getDataLayerProperty(path);
  return path.split('.').reduce((current, part) => current?.[part], window.dataLayer || {});
}

function formatPrice(amount) {
  return `$${(Number(amount) || 0).toFixed(2)}`;
}

/** The amount of the chosen shipping option, or undefined while none is chosen. */
function getShippingAmount() {
  const chosen = document.querySelector(`${FORM} ${SHIPPING_METHOD}:checked`);
  return chosen ? SHIPPING_AMOUNTS[chosen.value] : undefined;
}

function row(label, value, extraClass = '') {
  const div = document.createElement('div');
  div.className = `${BOX}-row ${extraClass}`.trim();
  const name = document.createElement('span');
  name.textContent = label;
  const amount = document.createElement('span');
  amount.textContent = value;
  div.append(name, amount);
  return div;
}

function render(box) {
  const cart = getDataLayerValue('cart') || {};
  const items = Number(cart.productCount) || Object.keys(cart.products || {}).length;
  const subtotal = Number(cart.subTotal) || 0;
  // shown once a shipping option is chosen
  const shippingAmount = getShippingAmount();
  const hasShipping = shippingAmount !== undefined;

  const title = document.createElement('h2');
  title.textContent = `Summary (${items} ${items === 1 ? 'item' : 'items'})`;
  box.replaceChildren(
    title,
    row('Subtotal', formatPrice(subtotal)),
    row('Shipping', hasShipping ? formatPrice(shippingAmount) : '---'),
    row('Discount', '----'),
    // as on the reference, the total does not add shipping
    row('Total', formatPrice(subtotal), `${BOX}-total`),
  );
}

function addStyle() {
  if (document.getElementById(`${BOX}-style`)) return;
  const style = document.createElement('style');
  style.id = `${BOX}-style`;
  style.textContent = STYLE;
  document.head.append(style);
}

/** Writes the chosen amount to the data layer, which the order summary page reads. */
function saveShippingAmount() {
  window.updateDataLayer?.({ commerce: { shipping: { shippingAmount: getShippingAmount() } } });
}

/** Puts the box in the Account column, once, when the form has been built. */
function mount() {
  const account = document.querySelector(FORM)?.querySelector(ACCOUNT);
  if (!account || account.querySelector(`.${BOX}`)) return;
  addStyle();
  const box = document.createElement('div');
  box.className = BOX;
  render(box);
  account.append(box);
  // a shipping option already chosen (the page was reopened) goes to the data layer too
  if (getShippingAmount() !== undefined) saveShippingAmount();
}

mount();
new MutationObserver(mount).observe(document.querySelector('main') || document.body, {
  childList: true,
  subtree: true,
});

function refresh() {
  const box = document.querySelector(`${FORM} .${BOX}`);
  if (box) render(box);
}

// the cart changed
document.addEventListener('dataLayerUpdated', refresh);

// another shipping option was chosen
document.addEventListener('change', (event) => {
  if (!event.target.matches?.(SHIPPING_METHOD) || !event.target.closest(FORM)) return;
  saveShippingAmount();
  refresh();
});
