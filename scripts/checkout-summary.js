/*
 * Checkout summary: a Summary box (items, subtotal, shipping, discount, total) in the Account column
 * of a checkout form, read from the cart in the data layer.
 * It lives only here: the form block is not changed. scripts.js loads this file on a page that has
 * a form with the checkout class, and the form is found by watching the page, because the form is
 * built after the page loads.
 * The same file is used by the DA form and the AEM form: both name the Account group "account".
 */
const FORM = 'main .form.checkout';
const ACCOUNT = 'fieldset[name="account"], fieldset.field-account';
const BOX = 'checkout-summary';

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
  // shown only once something has put an amount in the data layer; until then it is not counted
  const shippingAmount = getDataLayerValue('commerce.shipping.shippingAmount');
  const hasShipping = shippingAmount !== undefined && shippingAmount !== null
    && shippingAmount !== '' && !Number.isNaN(Number(shippingAmount));

  const title = document.createElement('h2');
  title.textContent = `Summary (${items} ${items === 1 ? 'item' : 'items'})`;
  box.replaceChildren(
    title,
    row('Subtotal', formatPrice(subtotal)),
    row('Shipping', hasShipping ? formatPrice(shippingAmount) : '---'),
    row('Discount', '----'),
    row('Total', formatPrice(subtotal + (hasShipping ? Number(shippingAmount) : 0)), `${BOX}-total`),
  );
}

function addStyle() {
  if (document.getElementById(`${BOX}-style`)) return;
  const style = document.createElement('style');
  style.id = `${BOX}-style`;
  style.textContent = STYLE;
  document.head.append(style);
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
}

mount();
new MutationObserver(mount).observe(document.querySelector('main') || document.body, {
  childList: true,
  subtree: true,
});

// the cart, or an amount, changed
document.addEventListener('dataLayerUpdated', () => {
  const box = document.querySelector(`${FORM} .${BOX}`);
  if (box) render(box);
});
