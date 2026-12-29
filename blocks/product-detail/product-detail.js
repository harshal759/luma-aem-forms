import { readBlockConfig, loadScript } from '../../scripts/aem.js';
import {
  fetchProducts,
  fetchProductDocument,
  findProduct,
  formatCategory,
  formatPrice,
  productCategories,
  productUrl,
  productPicture,
  cartItem,
  addProductToCart,
  fireProductEvent,
  configFlag,
} from '../../scripts/products.js';

const MAX_RELATED = 5;

/**
 * Shows a status message in place of the product.
 * @param {Element} block The block element
 * @param {string} message Text to show
 * @param {string} className pd-error or pd-loading
 */
function showMessage(block, message, className = 'pd-error') {
  const p = document.createElement('p');
  p.className = className;
  p.textContent = message;
  block.replaceChildren(p);
}

/**
 * Sanitizes the rich text description before it goes into the page.
 * @param {string} html Description HTML from da-sc
 * @returns {Promise<string>} Safe HTML
 */
async function sanitize(html) {
  await loadScript(`${window.hlx?.codeBasePath || ''}/scripts/dompurify.min.js`);
  return window.DOMPurify.sanitize(html, { USE_PROFILES: { html: true } });
}

/**
 * Creates a button.
 * @param {string} label Button text
 * @param {string} className Extra class
 * @param {Function} onClick Click handler
 * @returns {HTMLButtonElement}
 */
function createButton(label, className, onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `pd-btn ${className}`;
  button.textContent = label;
  button.addEventListener('click', () => onClick(button));
  return button;
}

/**
 * Creates the quantity select.
 * @param {number} max Highest quantity offered
 * @returns {HTMLDivElement}
 */
function createQuantity(max) {
  const wrapper = document.createElement('div');
  wrapper.className = 'pd-quantity';
  const label = document.createElement('label');
  label.className = 'pd-quantity-title';
  label.htmlFor = 'pd-quantity-select';
  label.textContent = 'Quantity';
  const selectWrapper = document.createElement('div');
  selectWrapper.className = 'pd-quantity-select-wrapper';
  const select = document.createElement('select');
  select.id = 'pd-quantity-select';
  select.className = 'pd-quantity-select';
  for (let i = 1; i <= max; i += 1) select.add(new Option(String(i), String(i)));
  selectWrapper.append(select);
  wrapper.append(label, selectWrapper);
  return wrapper;
}

/**
 * Creates the "You may also like" section.
 * @param {object[]} products Index rows
 * @param {object} product Current product
 * @param {string} title Section heading
 * @param {string} detailPage Detail page path for links
 * @returns {HTMLElement|null}
 */
function createRelated(products, product, title, detailPage) {
  // related = the same set of category tags
  const key = (p) => productCategories(p.category).map((t) => t.toLowerCase()).sort().join();
  const productKey = key(product);
  const related = products
    .filter((p) => p.path !== product.path && productKey && key(p) === productKey)
    .slice(0, MAX_RELATED);
  if (!related.length) return null;

  const section = document.createElement('section');
  section.className = 'pd-recommendations';
  const h2 = document.createElement('h2');
  h2.className = 'pd-rec-title';
  h2.textContent = title;
  const list = document.createElement('ul');
  list.className = 'pd-rec-grid';
  related.forEach((p) => {
    const li = document.createElement('li');
    li.className = 'pd-rec-card';
    const a = document.createElement('a');
    a.href = productUrl(detailPage, p);
    const media = document.createElement('div');
    media.className = 'pd-rec-card-media';
    media.append(productPicture(p.image, p.imageAlt || p.name, false, [{ width: '500' }]));
    const meta = document.createElement('div');
    meta.className = 'pd-rec-card-meta';
    const category = document.createElement('p');
    category.className = 'pd-rec-card-category';
    category.textContent = formatCategory(p.category);
    const name = document.createElement('h3');
    name.className = 'pd-rec-card-title';
    name.textContent = p.name;
    meta.append(category, name);
    a.append(media, meta);
    li.append(a);
    list.append(li);
  });
  section.append(h2, list);
  return section;
}

/**
 * loads and decorates the block
 * @param {Element} block The block element
 */
export default async function decorate(block) {
  const config = readBlockConfig(block);
  const settings = {
    viewEvent: config['product-view-event'],
    showAddToCart: configFlag(config['add-to-cart'], true),
    addToCartEvent: config['add-to-cart-event'],
    showWishlist: configFlag(config.wishlist, true),
    wishlistEvent: config['wishlist-event'],
    showRelated: configFlag(config.related, true),
    relatedTitle: config['related-title'] || 'You may also like',
    showQuantity: configFlag(config.quantity, false),
    maxQuantity: Math.max(parseInt(config['max-quantity'], 10) || 5, 1),
  };

  const productId = new URLSearchParams(window.location.search).get('productId');
  if (!productId) {
    showMessage(block, 'Product not found. Missing product ID in URL.');
    return;
  }
  showMessage(block, 'Loading product details...', 'pd-loading');

  let products;
  try {
    products = await fetchProducts();
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('product-detail: could not load products', error);
    showMessage(block, 'Product not found or failed to load.');
    return;
  }
  const row = findProduct(products, productId);
  if (!row) {
    showMessage(block, 'Product not found.');
    return;
  }

  // The index row has everything except the full rich text description.
  const doc = await fetchProductDocument(row.path);
  const product = {
    ...row,
    description: doc?.description || row.description,
    // the schema field was damImageURL; it is now image
    imageAlt: (doc?.image || doc?.damImageURL)?.alt || row.imageAlt || row.name,
  };
  document.title = product.name;

  const container = document.createElement('div');
  container.className = 'pd-container';

  const imageCol = document.createElement('div');
  imageCol.className = 'pd-image';
  imageCol.append(productPicture(product.image, product.imageAlt, true, [
    { media: '(min-width: 900px)', width: '1200' },
    { width: '750' },
  ]));

  const content = document.createElement('div');
  content.className = 'pd-content';
  if (product.category) {
    const category = document.createElement('p');
    category.className = 'pd-category';
    category.textContent = formatCategory(product.category);
    content.append(category);
  }
  const name = document.createElement('h1');
  name.className = 'pd-name';
  name.textContent = product.name;
  content.append(name);

  const price = formatPrice(product.price);
  if (price) {
    const priceEl = document.createElement('p');
    priceEl.className = 'pd-price';
    priceEl.textContent = price;
    content.append(priceEl);
  }

  const description = document.createElement('div');
  description.className = 'pd-description';
  if (doc?.description) {
    description.innerHTML = await sanitize(doc.description);
  } else {
    const p = document.createElement('p');
    p.textContent = product.description || '';
    description.append(p);
  }
  content.append(description);

  const quantity = settings.showQuantity ? createQuantity(settings.maxQuantity) : null;
  if (quantity) content.append(quantity);

  const actions = document.createElement('div');
  actions.className = 'pd-actions';
  if (settings.showAddToCart) {
    actions.append(createButton('Add to Cart', 'pd-btn-primary', (button) => {
      const qty = parseInt(quantity?.querySelector('select').value, 10) || 1;
      addProductToCart(cartItem(product, qty));
      fireProductEvent(settings.addToCartEvent);
      button.textContent = 'Added to Cart ✓';
      setTimeout(() => { button.textContent = 'Add to Cart'; }, 2000);
    }));
  }
  if (settings.showWishlist) {
    actions.append(createButton('Add to Wishlist', 'pd-btn-secondary', () => {
      fireProductEvent(settings.wishlistEvent);
    }));
  }
  if (actions.children.length) content.append(actions);

  container.append(imageCol, content);
  block.replaceChildren(container);

  if (settings.showRelated) {
    const { pathname } = window.location;
    const related = createRelated(products, product, settings.relatedTitle, pathname);
    if (related) block.append(related);
  }

  if (typeof window.updateDataLayer === 'function') {
    const item = cartItem(product);
    delete item.quantity;
    window.updateDataLayer({ product: item });
  }
  fireProductEvent(settings.viewEvent);
}
