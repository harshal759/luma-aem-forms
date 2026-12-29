/*
 * Shared helpers for the product blocks (category-products-lister, product-detail).
 * Product data comes from DA structured content:
 * - the product query index (one row per published product)
 * - the da-sc delivery endpoint (one full product document as JSON)
 */
import { createOptimizedPicture } from './aem.js';
import { dispatchCustomEvent } from './custom-events.js';

export const PRODUCT_INDEX = '/products-structured-content/query-index.json';
export const DEFAULT_DETAIL_PAGE = '/en/product';
// ponytail: org/site are fixed for this site; read them from config if the code is reused elsewhere
const DA_SC_BASE = 'https://da-sc.adobeaem.workers.dev/live/harshal759/luma-aem-forms';

let indexPromise;

/**
 * Loads every row of the product query index once per page.
 * @returns {Promise<object[]>} Index rows
 */
export function fetchProducts() {
  if (!indexPromise) {
    indexPromise = fetch(`${PRODUCT_INDEX}?limit=1000`)
      .then((resp) => {
        if (!resp.ok) throw new Error(`Product index failed: ${resp.status}`);
        return resp.json();
      })
      .then((json) => json.data || [])
      .catch((error) => {
        indexPromise = undefined;
        throw error;
      });
  }
  return indexPromise;
}

/**
 * Loads one full product document (rich text description, image alt).
 * @param {string} path Product page path, e.g. /products-structured-content/gear/24-mg01
 * @returns {Promise<object|null>} The product data, or null when it cannot be loaded
 */
export async function fetchProductDocument(path) {
  try {
    const resp = await fetch(`${DA_SC_BASE}${path}`);
    if (!resp.ok) return null;
    const json = await resp.json();
    return json.data || null;
  } catch {
    return null;
  }
}

/**
 * Finds a product by SKU, falling back to its id.
 * @param {object[]} products Index rows
 * @param {string} productId SKU or id from the URL
 * @returns {object|undefined} The matching row
 */
export function findProduct(products, productId) {
  const wanted = String(productId).trim().toLowerCase();
  return products.find((p) => p.sku?.toLowerCase() === wanted)
    || products.find((p) => p.id?.toLowerCase() === wanted);
}

/**
 * Reads the tag ids of a product's category: one tag (lumaproducts:women/bottoms), several tags
 * joined by commas, spaces or new lines, or an array of tags (multi-select).
 * @param {string|string[]} category Category value from the index or da-sc
 * @returns {string[]} Tag ids
 */
export function productCategories(category) {
  return [category].flat()
    .flatMap((value) => String(value || '').split(/[\s,;]+/))
    .filter((tag) => tag.includes(':'));
}

/**
 * Turns tag ids into a display label, matching the reference site.
 * lumaproducts:men/tops -> "Men / tops"; [luma:women, luma:bottoms] -> "Women / bottoms"
 * @param {string|string[]} category Tag id(s)
 * @returns {string} Label
 */
export function formatCategory(category = '') {
  return productCategories(category)
    .flatMap((tag) => tag.split(':').pop().replace(/-/g, ' ').split('/'))
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part, i) => (i === 0 ? part.charAt(0).toUpperCase() + part.slice(1) : part))
    .join(' / ');
}

/**
 * Formats a price the way the reference site shows it: $54, $74.10.
 * @param {string|number} price Price value from the index
 * @returns {string} Formatted price, or an empty string
 */
export function formatPrice(price) {
  const n = Number(price);
  if (price === '' || price === undefined || Number.isNaN(n)) return '';
  return Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`;
}

/**
 * Builds the product detail page link for a product.
 * @param {string} detailPage Detail page path or URL
 * @param {object} product Index row
 * @returns {string} Link with ?productId=<sku>
 */
export function productUrl(detailPage, product) {
  const url = new URL(detailPage || DEFAULT_DETAIL_PAGE, window.location.origin);
  url.searchParams.set('productId', product.sku || product.id);
  return url.origin === window.location.origin ? `${url.pathname}${url.search}` : url.href;
}

/**
 * Creates an optimized picture for a product image, or a placeholder when it has none.
 * @param {string} image Image URL from the index or da-sc
 * @param {string} alt Alt text
 * @param {boolean} eager Load eagerly (the main detail image)
 * @param {object[]} breakpoints createOptimizedPicture breakpoints
 * @returns {Element} picture or placeholder div
 */
export function productPicture(image, alt, eager = false, breakpoints = [{ width: '750' }]) {
  if (!image || !/^(https?:|\/|\.)/.test(image)) {
    const placeholder = document.createElement('div');
    placeholder.className = 'product-image-placeholder';
    placeholder.setAttribute('role', 'img');
    placeholder.setAttribute('aria-label', alt || 'No image available');
    return placeholder;
  }
  const url = new URL(image, window.location.href);
  // Images picked from AEM Assets (or any other host) are served by that host as they are.
  if (url.origin !== window.location.origin && !/\.aem\.(page|live)$/.test(url.hostname)) {
    const picture = document.createElement('picture');
    const img = document.createElement('img');
    img.src = url.href;
    img.alt = alt || '';
    img.loading = eager ? 'eager' : 'lazy';
    picture.append(img);
    return picture;
  }
  // Index image URLs point at the live host; keep the path so it loads from this host.
  return createOptimizedPicture(url.pathname, alt, eager, breakpoints);
}

/**
 * Builds the object window.addToCart expects.
 * @param {object} product Index row, optionally merged with da-sc data
 * @param {number} quantity Quantity to add
 * @returns {object} Cart item
 */
export function cartItem(product, quantity = 1) {
  const image = product.image || '';
  return {
    id: product.id || product.sku,
    sku: product.sku || product.id,
    name: product.name,
    image,
    thumbnail: image,
    category: formatCategory(product.category),
    description: product.description || '',
    price: Number(product.price) || 0,
    quantity,
  };
}

/**
 * Fires an analytics event for Adobe Launch rules.
 * @param {string} eventName Event name set by the author; nothing happens when empty
 */
export function fireProductEvent(eventName) {
  // queued until Launch is ready, like every other site event
  dispatchCustomEvent(eventName);
}

/**
 * Adds a product to the cart through the site data layer, when it is loaded.
 * @param {object} item Cart item from cartItem()
 * @returns {boolean} True when the data layer handled it
 */
export function addProductToCart(item) {
  if (typeof window.addToCart !== 'function') return false;
  window.addToCart(item);
  return true;
}

/**
 * Turns a config value into a boolean.
 * @param {string} value Config value
 * @param {boolean} fallback Value when not set
 * @returns {boolean}
 */
export function configFlag(value, fallback) {
  if (value === undefined || value === '') return fallback;
  return ['true', 'yes', 'on', '1'].includes(String(value).trim().toLowerCase());
}
