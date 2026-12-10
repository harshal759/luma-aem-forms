/*
 * Order confirmation block, ported from migration-parent-repo blocks/order-confirmation.
 * Shows THANK YOU and the order number from ?order= (set by the order-summary block), fires the
 * purchase event, then empties the cart, product and commerce data in the data layer: on leaving
 * the page, or after 5 seconds, so Launch reads the full order first. Person and address data stay.
 * DA change: the order number from the URL is written as text, not HTML.
 * Renders the whole page like luma.adobedemosystem.com: title, order number, the three paragraphs
 * and the RETURN TO HOME PAGE button, so the page only needs this block.
 *
 * Authored config (key / value rows, all optional):
 *   purchase-event   event fired when the page opens (default purchaseOrder)
 */
import { readBlockConfig } from '../../scripts/aem.js';
import { dispatchCustomEvent } from '../../scripts/custom-events.js';

const RESET_DELAY_MS = 5000;

function getPurchaseOrderNumber() {
  const fromUrl = new URLSearchParams(window.location.search).get('order');
  if (fromUrl) return fromUrl;
  // no order in the URL: make one, as in the parent
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 7);
  return `fb${timestamp}${random}`.substring(0, 12);
}

function resetCart() {
  if (window.updateDataLayer) {
    window.updateDataLayer({
      cart: {
        productCount: 0, products: {}, subTotal: 0, total: 0,
      },
      product: {},
      commerce: {},
    }, false);
  }
}

function scheduleCartReset() {
  let done = false;
  const runOnce = () => {
    if (done) return;
    done = true;
    resetCart();
  };
  const timer = window.setTimeout(runOnce, RESET_DELAY_MS);
  const onLeave = () => {
    window.clearTimeout(timer);
    runOnce();
  };
  window.addEventListener('pagehide', onLeave, { once: true });
  window.addEventListener('beforeunload', onLeave, { once: true });
}

function el(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

export default function decorate(block) {
  const config = readBlockConfig(block);
  const orderNumber = getPurchaseOrderNumber();

  const orderInfo = el('p', 'order-confirmation-number', 'Order No. ');
  const strong = document.createElement('strong');
  strong.textContent = orderNumber;
  orderInfo.append(strong);

  const message = el('div', 'order-confirmation-message');
  message.append(
    el('h1', 'order-confirmation-title', 'THANK YOU!'),
    el('p', 'order-confirmation-subtitle', 'WE RECEIVED YOUR ORDER'),
    orderInfo,
    el('p', 'order-confirmation-details', 'We are processing your order and a confirmation email has been sent to your email address.'),
    el('p', 'order-confirmation-details', 'Please check your inbox for further details on shipping and contacts.'),
    el('p', 'order-confirmation-support', 'If you experience any problems or just have a question, you can email us and we will get back to you shortly.'),
  );
  const homeButton = el('button', 'order-confirmation-btn', 'RETURN TO HOME PAGE');
  homeButton.type = 'button';
  homeButton.addEventListener('click', () => { window.location.href = '/'; });
  const content = el('div', 'order-confirmation-content');
  content.append(message, homeButton);
  const container = el('div', 'order-confirmation-container');
  container.append(content);
  block.replaceChildren(container);

  // purchase event first, the reset comes later so the event carries the whole order
  dispatchCustomEvent(config['purchase-event'] || 'purchaseOrder');
  scheduleCartReset();
}
