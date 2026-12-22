/*
 * Cart block, ported from migration-parent-repo blocks/cart.
 * The cart lives in the data layer (scripts/datalayer.js, key "cart"); this block reads and
 * writes it and redraws on every dataLayerUpdated event, as in the parent.
 * DA changes: recommendations come from the product query index (scripts/products.js) instead of
 * AEM GraphQL, page paths are authored, and the author (.html) and citi-signal code is gone.
 *
 * Authored config (key / value rows, all optional):
 *   checkout-page          page the CHECKOUT button opens (default /en/checkout)
 *   continue-shopping      link of the empty cart button (default /)
 *   recommendations        true / false, "You may also like" under the cart (default true)
 *   recommendations-title  heading of that section (default YOU MAY ALSO LIKE)
 *   detail-page            product page the recommendations link to (default /en/product)
 */
import { readBlockConfig } from '../../scripts/aem.js';
import {
  DEFAULT_DETAIL_PAGE,
  configFlag,
  fetchProducts,
  formatCategory,
  productPicture,
  productUrl,
} from '../../scripts/products.js';

const MAX_RECOMMENDATIONS = 5;

function getEmptyCart() {
  return {
    productCount: 0, products: {}, subTotal: 0, total: 0,
  };
}

function getCartSnapshot() {
  const cart = typeof window.getDataLayerProperty === 'function'
    ? window.getDataLayerProperty('cart')
    : null;
  return (cart && typeof cart === 'object' && cart.products) ? cart : getEmptyCart();
}

function saveCartSnapshot(cart) {
  if (typeof window.updateDataLayer === 'function') {
    window.updateDataLayer({ cart }, false);
  }
}

function withTotals(cart, products) {
  const vals = Object.values(products);
  const subTotal = vals.reduce((s, p) => s + ((p.price || 0) * (p.quantity || 0)), 0);
  return {
    ...cart,
    products,
    productCount: vals.reduce((s, p) => s + (p.quantity || 0), 0),
    subTotal,
    total: subTotal,
  };
}

function removeProductFromCart(cart, productId) {
  const products = { ...(cart.products || {}) };
  delete products[productId];
  return withTotals(cart, products);
}

function setCartItemQuantity(cart, productId, quantity) {
  const products = { ...(cart.products || {}) };
  if (!products[productId]) return { ...cart, products };
  const safeQty = Math.max(1, parseInt(quantity, 10) || 1);
  products[productId] = { ...products[productId], quantity: safeQty };
  return withTotals(cart, products);
}

function formatPrice(amount) {
  return `$${amount.toFixed(2)}`;
}

function updateCartTotals(block, cartData) {
  const subtotalEl = block.querySelector('.cart-subtotal-value');
  const totalEl = block.querySelector('.cart-total-value');
  if (subtotalEl) subtotalEl.textContent = formatPrice(cartData.subTotal || 0);
  if (totalEl) totalEl.textContent = formatPrice(cartData.total || 0);
}

/* the dataLayerUpdated listener redraws the list after each save, as in the parent */
function removeFromCart(productId) {
  const currentCart = getCartSnapshot();
  if (currentCart.products[productId]) {
    saveCartSnapshot(removeProductFromCart(currentCart, productId));
  }
}

function updateQuantity(productId, newQuantity) {
  const quantity = parseInt(newQuantity, 10);
  if (quantity < 1) {
    removeFromCart(productId);
    return;
  }
  const currentCart = getCartSnapshot();
  if (currentCart.products[productId]) {
    saveCartSnapshot(setCartItemQuantity(currentCart, productId, quantity));
  }
}

function buildCartItem(product) {
  const {
    id, name, image, quantity, price,
  } = product;

  const row = document.createElement('div');
  row.className = 'cart-item';
  row.dataset.productId = id;

  const productCell = document.createElement('div');
  productCell.className = 'cart-item-product';
  const imageWrap = document.createElement('div');
  imageWrap.className = 'cart-item-image';
  if (image) imageWrap.append(productPicture(image, name || 'Product image', false, [{ width: '200' }]));
  const nameEl = document.createElement('div');
  nameEl.className = 'cart-item-name';
  nameEl.textContent = name || '';
  productCell.append(imageWrap, nameEl);

  const qtyCell = document.createElement('div');
  qtyCell.className = 'cart-item-qty';
  const qtyInput = document.createElement('input');
  qtyInput.type = 'number';
  qtyInput.min = '1';
  qtyInput.value = quantity;
  qtyInput.className = 'cart-qty-input';
  qtyInput.setAttribute('aria-label', `Quantity for ${name}`);
  qtyInput.addEventListener('change', (e) => updateQuantity(id, e.target.value));
  qtyCell.append(qtyInput);

  const priceCell = document.createElement('div');
  priceCell.className = 'cart-item-price';
  priceCell.textContent = formatPrice((price || 0) * (quantity || 0));

  const removeCell = document.createElement('div');
  removeCell.className = 'cart-item-remove';
  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.className = 'cart-remove-btn';
  removeBtn.textContent = '×';
  removeBtn.setAttribute('aria-label', `Remove ${name} from cart`);
  removeBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    removeFromCart(id);
  });
  removeCell.append(removeBtn);

  row.append(productCell, qtyCell, priceCell, removeCell);
  return row;
}

function buildEmptyCart(continueShopping) {
  const empty = document.createElement('div');
  empty.className = 'cart-empty';
  empty.innerHTML = `<div class="cart-empty-icon" aria-hidden="true">🛒</div>
    <h2 class="cart-empty-message">Your cart is empty</h2>
    <p class="cart-empty-text">Add some products to get started</p>`;
  const shopButton = document.createElement('a');
  shopButton.className = 'cart-empty-button button primary';
  shopButton.href = continueShopping;
  shopButton.textContent = 'Continue Shopping';
  empty.append(shopButton);
  return empty;
}

function renderCartItems(block, cartData, settings) {
  const itemsContainer = block.querySelector('.cart-items');
  if (!itemsContainer) return;
  itemsContainer.textContent = '';

  const productValues = Object.values(cartData.products || {});
  const isEmpty = productValues.length === 0;

  block.querySelector('.cart-summary').style.display = isEmpty ? 'none' : 'block';
  block.querySelector('.cart-main').classList.toggle('cart-empty-state', isEmpty);
  block.querySelector('.cart-content').classList.toggle('cart-is-empty', isEmpty);

  if (isEmpty) {
    itemsContainer.append(buildEmptyCart(settings.continueShopping));
    return;
  }

  const header = document.createElement('div');
  header.className = 'cart-item cart-header';
  header.innerHTML = `<div class="cart-item-product">PRODUCT</div>
    <div class="cart-item-qty">QTY</div>
    <div class="cart-item-price">PRICE</div>
    <div class="cart-item-remove"></div>`;
  itemsContainer.append(header);
  productValues.forEach((product) => itemsContainer.append(buildCartItem(product)));
}

/* ponytail: discount is a stub in the parent too; it only shows feedback */
function applyDiscount(block) {
  const discountValueEl = block.querySelector('.cart-discount-value');
  if (discountValueEl) discountValueEl.textContent = '----';
  const applyBtn = block.querySelector('.cart-apply-discount');
  if (applyBtn) {
    const originalText = applyBtn.textContent;
    applyBtn.textContent = 'Applied!';
    setTimeout(() => { applyBtn.textContent = originalText; }, 2000);
  }
}

function handleCheckout(checkoutPage) {
  const cartData = getCartSnapshot();
  if (!cartData.productCount) {
    // eslint-disable-next-line no-alert
    alert('Your cart is empty');
    return;
  }
  window.location.href = checkoutPage;
}

function buildCartSummary(cartData, settings) {
  const summary = document.createElement('div');
  summary.className = 'cart-summary';
  summary.innerHTML = `<div class="cart-discount">
      <label class="cart-discount-label" for="discount-code-input">Discount code</label>
      <div class="cart-discount-input-wrap">
        <input type="text" id="discount-code-input" class="cart-discount-input">
        <button type="button" class="cart-apply-discount">APPLY</button>
      </div>
    </div>
    <div class="cart-totals">
      <div class="cart-total-row"><span>Subtotal</span><span class="cart-subtotal-value"></span></div>
      <div class="cart-total-row"><span>Shipping</span><span>---</span></div>
      <div class="cart-total-row"><span>Discount</span><span class="cart-discount-value">----</span></div>
      <div class="cart-total-row cart-total-row-final"><span>Total</span><span class="cart-total-value"></span></div>
    </div>
    <button type="button" class="cart-checkout-btn">CHECKOUT</button>`;

  summary.querySelector('.cart-apply-discount').addEventListener('click', () => {
    if (summary.querySelector('.cart-discount-input').value.trim()) {
      applyDiscount(summary.closest('.cart'));
    }
  });
  summary.querySelector('.cart-checkout-btn')
    .addEventListener('click', () => handleCheckout(settings.checkoutPage));
  updateCartTotals(summary, cartData);
  return summary;
}

function buildRecommendationCard(product, detailPage) {
  const card = document.createElement('a');
  card.className = 'cart-rec-card';
  card.href = productUrl(detailPage, product);

  const imgWrap = document.createElement('div');
  imgWrap.className = 'cart-rec-card-media';
  imgWrap.append(productPicture(product.image, product.imageAlt || product.name));

  const meta = document.createElement('div');
  meta.className = 'cart-rec-card-meta';
  const cat = document.createElement('p');
  cat.className = 'cart-rec-card-category';
  cat.textContent = formatCategory(product.category).toUpperCase();
  const title = document.createElement('h3');
  title.className = 'cart-rec-card-title';
  title.textContent = product.name || '';
  meta.append(cat, title);

  card.append(imgWrap, meta);
  return card;
}

/**
 * Up to 5 products that share a category with a cart item and are not in the cart yet.
 * Cart items keep the category as formatCategory() wrote it (see cartItem in products.js).
 */
function buildRecommendations(allProducts, cartData, settings) {
  const cartItems = Object.values(cartData.products || {});
  const cartCategories = new Set(cartItems.map((p) => p.category).filter(Boolean));
  const inCart = new Set(cartItems.flatMap((p) => [p.id, p.sku]));

  const recommendations = allProducts
    .filter((p) => !inCart.has(p.sku) && !inCart.has(p.id))
    .filter((p) => cartCategories.has(formatCategory(p.category)))
    .slice(0, MAX_RECOMMENDATIONS);
  if (!recommendations.length) return null;

  const section = document.createElement('div');
  section.className = 'cart-recommendations';
  const title = document.createElement('h2');
  title.className = 'cart-rec-title';
  title.textContent = settings.recommendationsTitle;
  const grid = document.createElement('div');
  grid.className = 'cart-rec-grid';
  recommendations.forEach((p) => grid.append(buildRecommendationCard(p, settings.detailPage)));
  section.append(title, grid);
  return section;
}

function renderRecommendations(container, allProducts, cartData, settings) {
  container.querySelector('.cart-recommendations')?.remove();
  if (!settings.recommendations || !allProducts.length) return;
  const recommendations = buildRecommendations(allProducts, cartData, settings);
  if (recommendations) container.append(recommendations);
}

/**
 * loads and decorates the block
 * @param {Element} block The block element
 */
export default async function decorate(block) {
  const config = readBlockConfig(block);
  const settings = {
    checkoutPage: config['checkout-page'] || '/en/checkout',
    continueShopping: config['continue-shopping'] || '/',
    recommendations: configFlag(config.recommendations, true),
    recommendationsTitle: config['recommendations-title'] || 'YOU MAY ALSO LIKE',
    detailPage: config['detail-page'] || DEFAULT_DETAIL_PAGE,
  };

  block.textContent = '';
  const container = document.createElement('div');
  container.className = 'cart-container';
  const title = document.createElement('h1');
  title.className = 'cart-title';
  title.textContent = 'SHOPPING CART';

  const mainSection = document.createElement('div');
  mainSection.className = 'cart-main';
  const itemsContainer = document.createElement('div');
  itemsContainer.className = 'cart-items';
  mainSection.append(itemsContainer);

  const currentCart = getCartSnapshot();
  const cartContent = document.createElement('div');
  cartContent.className = 'cart-content';
  cartContent.append(mainSection, buildCartSummary(currentCart, settings));
  container.append(title, cartContent);
  block.append(container);

  renderCartItems(block, currentCart, settings);

  const allProducts = settings.recommendations ? await fetchProducts() : [];
  renderRecommendations(container, allProducts, getCartSnapshot(), settings);

  document.addEventListener('dataLayerUpdated', (event) => {
    const cart = event.detail?.dataLayer?.cart;
    if (!cart) return;
    const cartData = cart.products ? cart : getEmptyCart();
    renderCartItems(block, cartData, settings);
    updateCartTotals(block, cartData);
    renderRecommendations(container, allProducts, cartData, settings);
  });
}
