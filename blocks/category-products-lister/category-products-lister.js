import { readBlockConfig } from '../../scripts/aem.js';
import {
  fetchProducts,
  findProduct,
  formatCategory,
  productCategories,
  productUrl,
  productPicture,
  cartItem,
  addProductToCart,
  fireProductEvent,
  configFlag,
} from '../../scripts/products.js';

const CARD_BREAKPOINTS = [{ width: '500' }];

/**
 * Reads a path from a config value that may be plain text or an autolinked URL.
 * @param {string} value Config value
 * @returns {string} Path without trailing slash, or an empty string
 */
function toPath(value) {
  if (!value) return '';
  const raw = Array.isArray(value) ? value[0] : value;
  return new URL(raw.trim(), window.location.origin).pathname.replace(/\/$/, '');
}

/**
 * Keeps the products that match the folder and/or category settings.
 * @param {object[]} products Index rows
 * @param {string} folder Folder path, e.g. /products-structured-content/gear
 * @param {string[]} categories Tag ids, e.g. lumaproducts:men
 * @returns {object[]} Matching rows
 */
function filterProducts(products, folder, categories) {
  return products.filter((p) => {
    if (folder && !p.path.startsWith(`${folder}/`)) return false;
    if (categories.length) {
      const tags = productCategories(p.category).map((t) => t.toLowerCase());
      return categories.some((c) => tags.some((t) => t === c || t.startsWith(`${c}/`)));
    }
    return true;
  });
}

/**
 * Creates the Add to Cart button for a card.
 * @param {object} product Index row
 * @param {string} eventName Analytics event to fire
 * @returns {HTMLButtonElement}
 */
function createAddToCartButton(product, eventName) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'cpl-card-add-to-cart';
  button.textContent = 'Add to Cart';
  button.addEventListener('click', () => {
    addProductToCart(cartItem(product));
    fireProductEvent(eventName);
    button.textContent = 'Added to Cart ✓';
    setTimeout(() => {
      button.textContent = 'Add to Cart';
    }, 2000);
  });
  return button;
}

/**
 * Creates one product card.
 * @param {object} product Index row
 * @param {object} options Rendering options
 * @returns {HTMLLIElement}
 */
function createCard(product, { detailPage, addToCart, addToCartEvent }) {
  const li = document.createElement('li');
  li.className = 'cpl-card';

  const link = document.createElement('a');
  link.className = 'cpl-card-link';
  link.href = productUrl(detailPage, product);

  const media = document.createElement('div');
  media.className = 'cpl-card-media';
  const alt = product.imageAlt || product.name;
  media.append(productPicture(product.image, alt, false, CARD_BREAKPOINTS));

  const meta = document.createElement('div');
  meta.className = 'cpl-card-meta';
  if (product.category) {
    const category = document.createElement('p');
    category.className = 'cpl-card-category';
    category.textContent = formatCategory(product.category);
    meta.append(category);
  }
  const title = document.createElement('h3');
  title.className = 'cpl-card-title';
  title.textContent = product.name;
  meta.append(title);

  link.append(media, meta);
  li.append(link);
  if (addToCart) li.append(createAddToCartButton(product, addToCartEvent));
  return li;
}

/**
 * Renders the products as a grid of cards.
 * @param {object[]} products Rows to show
 * @param {number} columns Cards per row on wide screens
 * @param {object} options Card options
 * @returns {HTMLUListElement}
 */
function renderGrid(products, columns, options) {
  const ul = document.createElement('ul');
  ul.className = 'cpl-grid';
  ul.style.setProperty('--cpl-columns', columns);
  ul.append(...products.map((p) => createCard(p, options)));
  return ul;
}

/**
 * Renders the products as a sliding row (style: slider): a few cards at a time, arrows move one
 * card.
 * It scrolls natively, so touch swipe and keyboard scrolling work too.
 * @param {object[]} products Rows to show
 * @param {number} columns Cards visible at once on wide screens
 * @param {object} options Card options
 * @returns {HTMLDivElement}
 */
function renderSlider(products, columns, options) {
  const slider = document.createElement('div');
  slider.className = 'cpl-slider';
  slider.style.setProperty('--cpl-columns', columns);

  const track = renderGrid(products, columns, options);
  track.classList.add('cpl-slider-track');

  const arrow = (direction, label) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `cpl-slider-btn cpl-slider-btn-${direction}`;
    button.setAttribute('aria-label', label);
    button.addEventListener('click', () => {
      const card = track.querySelector('.cpl-card');
      const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
      const step = (card ? card.getBoundingClientRect().width : track.clientWidth) + gap;
      track.scrollBy({ left: direction === 'next' ? step : -step, behavior: 'smooth' });
    });
    return button;
  };
  const prev = arrow('prev', 'Previous products');
  const next = arrow('next', 'Next products');

  // arrows only when the row overflows, and each one is off at its end
  const update = () => {
    const overflow = track.scrollWidth - track.clientWidth > 1;
    slider.classList.toggle('cpl-slider-static', !overflow);
    prev.disabled = track.scrollLeft <= 1;
    next.disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 1;
  };
  track.addEventListener('scroll', update, { passive: true });
  // sizes change once the styles and images are in, so measure on every resize of the row or a card
  const observer = new ResizeObserver(update);
  observer.observe(track);
  [...track.children].forEach((card) => observer.observe(card));
  slider.append(prev, track, next);
  return slider;
}

/**
 * Renders the products as a one-at-a-time carousel.
 * @param {object[]} products Rows to show
 * @param {object} options Carousel options
 * @returns {HTMLDivElement}
 */
function renderCarousel(products, { heading, learnMoreLabel, detailPage }) {
  const carousel = document.createElement('div');
  carousel.className = 'cpl-carousel';

  if (heading) {
    const h2 = document.createElement('h2');
    h2.className = 'cpl-carousel-heading';
    h2.textContent = heading;
    carousel.append(h2);
  }

  const stage = document.createElement('div');
  stage.className = 'cpl-carousel-stage';
  const track = document.createElement('div');
  track.className = 'cpl-carousel-track';
  track.setAttribute('aria-live', 'polite');
  const slides = products.map((p, i) => {
    const slide = document.createElement('div');
    slide.className = 'cpl-carousel-slide';
    slide.hidden = i !== 0;
    slide.append(productPicture(p.image, p.imageAlt || p.name, false, [{ width: '1000' }]));
    track.append(slide);
    return slide;
  });

  const name = document.createElement('h3');
  name.className = 'cpl-carousel-name';
  const learnMore = document.createElement('a');
  learnMore.className = 'cpl-carousel-learn-more button';
  learnMore.textContent = learnMoreLabel;

  let current = 0;
  const show = (index) => {
    current = (index + products.length) % products.length;
    slides.forEach((slide, i) => { slide.hidden = i !== current; });
    name.textContent = products[current].name;
    learnMore.href = productUrl(detailPage, products[current]);
    learnMore.setAttribute('aria-label', `${learnMoreLabel}: ${products[current].name}`);
  };

  const navButton = (direction, label) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `cpl-carousel-btn cpl-carousel-btn-${direction}`;
    button.setAttribute('aria-label', label);
    button.addEventListener('click', () => show(current + (direction === 'next' ? 1 : -1)));
    return button;
  };

  if (products.length > 1) stage.append(navButton('prev', 'Previous product'));
  stage.append(track);
  if (products.length > 1) stage.append(navButton('next', 'Next product'));

  const meta = document.createElement('div');
  meta.className = 'cpl-carousel-meta';
  meta.append(name, learnMore);
  carousel.append(stage, meta);
  show(0);
  return carousel;
}

/**
 * loads and decorates the block
 * @param {Element} block The block element
 */
export default async function decorate(block) {
  const config = readBlockConfig(block);
  block.textContent = '';

  const toList = (value) => [value].flat().filter(Boolean)
    .flatMap((v) => v.split(','))
    .map((v) => v.trim())
    .filter(Boolean);
  const folder = toPath(config.folder);
  const categories = toList(config.category).map((c) => c.toLowerCase());
  // Hand-picked products, shown in this order (like the reference site's New Arrivals)
  const skus = toList(config.skus);
  const limit = parseInt(config.limit, 10) || 0;
  // layout | vertical stacks the cards in one column (for a narrow side column)
  const vertical = (config.layout || '').trim().toLowerCase() === 'vertical';
  const columns = vertical ? 1 : Math.min(Math.max(parseInt(config['cards-per-row'], 10) || 4, 1), 6);
  const style = (config.style || '').trim().toLowerCase();
  if (style) block.classList.add(style);
  if (vertical) block.classList.add('vertical');

  const options = {
    detailPage: config['detail-page'] ? toPath(config['detail-page']) : undefined,
    addToCart: configFlag(config['add-to-cart'], false),
    addToCartEvent: config['add-to-cart-event'],
    heading: config.heading,
    learnMoreLabel: config['learn-more-label'] || 'Learn more',
  };

  let products = [];
  try {
    products = filterProducts(await fetchProducts(), folder, categories);
    if (skus.length) products = skus.map((sku) => findProduct(products, sku)).filter(Boolean);
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('category-products-lister: could not load products', error);
  }
  if (limit > 0) products = products.slice(0, limit);

  if (!products.length) {
    const empty = document.createElement('p');
    empty.className = 'cpl-empty';
    empty.textContent = 'No products found.';
    block.append(empty);
    return;
  }

  if (block.classList.contains('carousel')) {
    block.append(renderCarousel(products, options));
  } else if (block.classList.contains('slider') && !vertical) {
    block.append(renderSlider(products, columns, options));
  } else {
    block.append(renderGrid(products, columns, options));
  }
}
