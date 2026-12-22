/*
 * Order summary block, ported from migration-parent-repo blocks/order-summary.
 * Reads the cart and the checkout form values from the data layer (scripts/datalayer.js) and,
 * on CONFIRM ORDER, saves a purchase order number and opens the confirmation page.
 * DA changes: page paths are plain authored paths (no AEM author .html paths), an empty cart
 * goes back to the cart page, and the data layer values are written as text, not HTML.
 *
 * Authored config (key / value rows, all optional):
 *   back-page        page the BACK button opens (default /en/checkout)
 *   confirm-page     page CONFIRM ORDER opens with ?order=<number> (default /en/order-confirmation)
 *   checkout-event   event fired when the page opens (default none)
 *   cart-page        page an empty cart is sent to (default /en/cart)
 */
import { readBlockConfig } from '../../scripts/aem.js';
import { dispatchCustomEvent } from '../../scripts/custom-events.js';
import { formatCategory, productPicture } from '../../scripts/products.js';

function generatePurchaseOrderNumber() {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 7);
  return `fb${timestamp}${random}`.substring(0, 12);
}

function getDataLayerValue(path) {
  if (window.getDataLayerProperty) return window.getDataLayerProperty(path);
  return path.split('.').reduce((current, part) => current?.[part], window.dataLayer || {});
}

function getCartData() {
  return getDataLayerValue('cart') || {
    productCount: 0, products: {}, subTotal: 0, total: 0,
  };
}

function formatPrice(amount) {
  return `$${(Number(amount) || 0).toFixed(2)}`;
}

function formatShippingMethod(method) {
  const labels = {
    standardShipping: 'Standard Shipping',
    groundShipping: 'Ground Shipping',
    priorityShipping: 'Priority Shipping',
    expressShipping: 'Express Shipping',
    pickupShipping: 'Pickup',
  };
  const normalized = String(method || '').trim();
  return labels[normalized] || normalized || 'Not selected';
}

/** An element with a class and text, so data layer values never become HTML. */
function el(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function buildItem(product) {
  const item = el('div', 'order-summary-item');
  item.dataset.productId = product.id;

  const imageWrapper = el('div', 'order-summary-item-image');
  if (product.image) {
    // DA media paths need the optimized picture, as in the cart block
    imageWrapper.append(productPicture(product.image, product.name || 'Product image', false, [{ width: '200' }]));
  }

  const details = el('div', 'order-summary-item-details');
  if (product.category) {
    details.append(el('p', 'order-summary-item-category', formatCategory(product.category)));
  }
  details.append(el('h3', 'order-summary-item-name', product.name || ''));

  if (product.size || product.color) {
    const attributes = el('div', 'order-summary-item-attributes');
    if (product.size) attributes.append(el('span', '', `Size: ${product.size}`));
    if (product.color) attributes.append(el('span', '', `Color: ${product.color}`));
    details.append(attributes);
  }

  const quantity = product.quantity || 1;
  const priceQty = el('div', 'order-summary-item-price-qty');
  const qtyDisplay = el('div', 'order-summary-item-qty-display');
  qtyDisplay.append(el('span', '', 'Qty:'), ' ', el('strong', '', String(quantity)));
  priceQty.append(qtyDisplay, el('div', 'order-summary-item-price', formatPrice(product.price * quantity)));
  details.append(priceQty);

  item.append(imageWrapper, details);
  return item;
}

function buildSection(title, lines, className) {
  const section = el('div', 'order-summary-section');
  const content = el('div', className);
  lines.forEach(([text, lineClass]) => content.append(el('p', lineClass, text)));
  section.append(el('h2', 'order-summary-section-title', title), content);
  return section;
}

function priceRow(label, value, extraClass = '') {
  const row = el('div', `order-summary-price-row ${extraClass}`.trim());
  row.append(el('span', '', label), el('span', '', value));
  return row;
}

function buildOrderSummary(cartData) {
  const container = el('div', 'order-summary-content');

  const items = el('div', 'order-summary-items');
  const products = Object.values(cartData.products || {});
  items.append(el('h2', 'order-summary-items-title', `Order Items (${products.length})`));
  const list = el('div', 'order-summary-items-list');
  products.forEach((product) => list.append(buildItem(product)));
  items.append(list);

  const value = (path) => getDataLayerValue(path) || '';
  const name = `${value('person.name.firstName')} ${value('person.name.lastName')}`.trim();
  const billing = buildSection('Billing address', [
    [name, 'order-summary-name'],
    [value('homeAddress.street1')],
    [[value('homeAddress.city'), value('homeAddress.postalCode'), value('homeAddress.country')].filter(Boolean).join(' ')],
  ], 'order-summary-address');

  const paymentType = value('paymentType');
  const shipping = buildSection('Shipping', [
    [formatShippingMethod(value('commerce.shipping.shippingMethod'))],
    [`Payment: ${paymentType ? String(paymentType).toUpperCase() : 'N/A'}`],
  ], 'order-summary-shipping');

  const pricing = el('div', 'order-summary-pricing');
  pricing.append(
    priceRow('Subtotal', formatPrice(cartData.subTotal)),
    priceRow('Shipping', formatPrice(getDataLayerValue('commerce.shipping.shippingAmount'))),
    priceRow('Discount', '----'),
    // as on the reference, the total is the cart total: the shipping row is not added to it
    priceRow('Total', formatPrice(cartData.total), 'order-summary-price-total'),
  );

  const sidebar = el('div', 'order-summary-sidebar');
  sidebar.append(billing, shipping, pricing);
  container.append(items, sidebar);
  return container;
}

function handleConfirmOrder(confirmPage) {
  const purchaseOrderNumber = generatePurchaseOrderNumber();
  if (window.updateDataLayer) {
    window.updateDataLayer({ commerce: { order: { purchaseOrderNumber } } }, true);
  }
  setTimeout(() => {
    const sep = confirmPage.includes('?') ? '&' : '?';
    window.location.href = `${confirmPage}${sep}order=${encodeURIComponent(purchaseOrderNumber)}`;
  }, 100);
}

function buildButtons(settings) {
  const buttons = el('div', 'order-summary-buttons');
  const back = el('button', 'order-summary-btn order-summary-btn-back', 'BACK');
  back.type = 'button';
  back.addEventListener('click', () => { window.location.href = settings.backPage; });
  const confirm = el('button', 'order-summary-btn order-summary-btn-confirm', 'CONFIRM ORDER');
  confirm.type = 'button';
  confirm.addEventListener('click', () => handleConfirmOrder(settings.confirmPage));
  buttons.append(back, confirm);
  return buttons;
}

export default function decorate(block) {
  const config = readBlockConfig(block);
  const settings = {
    backPage: config['back-page'] || '/en/checkout',
    confirmPage: config['confirm-page'] || '/en/order-confirmation',
    cartPage: config['cart-page'] || '/en/cart',
  };

  const cartData = getCartData();
  if (!Object.keys(cartData.products || {}).length) {
    // nothing to order: back to the cart
    window.location.replace(settings.cartPage);
    return;
  }

  const container = el('div', 'order-summary-container');
  container.append(
    el('h1', 'order-summary-title', 'ORDER SUMMARY'),
    buildOrderSummary(cartData),
    buildButtons(settings),
  );
  block.replaceChildren(container);

  if (config['checkout-event']) dispatchCustomEvent(config['checkout-event']);
}
