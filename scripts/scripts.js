import {
  loadHeader,
  loadFooter,
  decorateIcons,
  decorateSections,
  decorateBlocks,
  decorateTemplateAndTheme,
  waitForFirstImage,
  loadSection,
  loadSections,
  loadCSS,
  fetchPlaceholders,
  getMetadata,
} from './aem.js';
import { picture, source, img } from './dom-helpers.js';
import './datalayer.js';
import { getAdobeImsUserDetails } from './utils/analytics.js';

import {
  getLanguage,
  formatDate,
  PATH_PREFIX,
} from './utils.js';

/**
 * Moves all the attributes from a given elmenet to another given element.
 * @param {Element} from the element to copy attributes from
 * @param {Element} to the element to copy attributes to
 */
export function moveAttributes(from, to, attributes) {
  if (!attributes) {
    // eslint-disable-next-line no-param-reassign
    attributes = [...from.attributes].map(({ nodeName }) => nodeName);
  }
  attributes.forEach((attr) => {
    const value = from.getAttribute(attr);
    if (value) {
      to.setAttribute(attr, value);
      from.removeAttribute(attr);
    }
  });
}

function whatBlockIsThis(element) {
  let currentElement = element;

  while (currentElement.parentElement) {
    if (currentElement.parentElement.classList.contains('block')) return currentElement.parentElement;
    currentElement = currentElement.parentElement;
    if (currentElement.classList.length > 0) return currentElement.classList[0];
  }
  return null;
}

/**
 * Move instrumentation attributes from a given element to another given element.
 * @param {Element} from the element to copy attributes from
 * @param {Element} to the element to copy attributes to
 */
export function moveInstrumentation(from, to) {
  moveAttributes(
    from,
    to,
    [...from.attributes]
      .map(({ nodeName }) => nodeName)
      .filter((attr) => attr.startsWith('data-aue-') || attr.startsWith('data-richtext-')),
  );
}

/**
 * load fonts.css and set a session storage flag
 */
async function loadFonts() {
  await loadCSS(`${window.hlx.codeBasePath}/styles/fonts.css`);
  try {
    if (!window.location.hostname.includes('localhost')) sessionStorage.setItem('fonts-loaded', 'true');
  } catch (e) {
    // do nothing
  }
}

/**
 * Decorates Dynamic Media images by modifying their URLs to include specific parameters
 * and creating a <picture> element with different sources for different image formats and sizes.
 *
 * @param {HTMLElement} main - The main container element that includes the links to be processed.
 */
export function decorateDMImages(main) {
  main.querySelectorAll('a[href^="https://delivery-p"]').forEach((a) => {
    const url = new URL(a.href.split('?')[0]);
    if (url.hostname.endsWith('.adobeaemcloud.com')) {
      const blockBeingDecorated = whatBlockIsThis(a);
      let blockName = '';
      let rotate = '';
      let flip = '';
      let crop = '';

      if (blockBeingDecorated) {
        blockName = Array.from(blockBeingDecorated.classList).find((className) => className !== 'block');
      }
      if (blockName && blockName === 'dynamicmedia-image') {
        rotate = blockBeingDecorated?.children[3]?.textContent?.trim();
        flip = blockBeingDecorated?.children[4]?.textContent?.trim();
        crop = blockBeingDecorated?.children[5]?.textContent?.trim();
      }

      const uuidPattern = /([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})/i;
      const match = url.href?.match(uuidPattern);
      if (!match) {
        throw new Error('No asset UUID found in URL');
      }
      const hrefWOExtn = url.href?.substring(0, url.href?.lastIndexOf('.'))?.replace(/\/original\/(?=as\/)/, '/');
      const pictureEl = picture(
        source({
          srcset: `${hrefWOExtn}.webp?width=1400&quality=85&preferwebp=true${rotate ? `&rotate=${rotate}` : ''}${flip ? `&flip=${flip.toLowerCase()}` : ''}${crop ? `&crop=${crop.toLowerCase()}` : ''}`,
          type: 'image/webp',
          media: '(min-width: 992px)',
        }),
        source({
          srcset: `${hrefWOExtn}.webp?width=1320&quality=85&preferwebp=true${rotate ? `&rotate=${rotate}` : ''}${flip ? `&flip=${flip.toLowerCase()}` : ''}${crop ? `&crop=${crop.toLowerCase()}` : ''}`,
          type: 'image/webp',
          media: '(min-width: 768px)',
        }),
        source({
          srcset: `${hrefWOExtn}.webp?width=780&quality=85&preferwebp=true${rotate ? `&rotate=${rotate}` : ''}${flip ? `&flip=${flip.toLowerCase()}` : ''}${crop ? `&crop=${crop.toLowerCase()}` : ''}`,
          type: 'image/webp',
          media: '(min-width: 320px)',
        }),
        source({
          srcset: `${hrefWOExtn}.webp?width=1400&quality=85${rotate ? `&rotate=${rotate}` : ''}${flip ? `&flip=${flip.toLowerCase()}` : ''}${crop ? `&crop=${crop.toLowerCase()}` : ''}`,
          media: '(min-width: 992px)',
        }),
        source({
          srcset: `${hrefWOExtn}.webp?width=1320&quality=85${rotate ? `&rotate=${rotate}` : ''}${flip ? `&flip=${flip.toLowerCase()}` : ''}${crop ? `&crop=${crop.toLowerCase()}` : ''}`,
          media: '(min-width: 768px)',
        }),
        source({
          srcset: `${hrefWOExtn}.webp?width=780&quality=85${rotate ? `&rotate=${rotate}` : ''}${flip ? `&flip=${flip.toLowerCase()}` : ''}${crop ? `&crop=${crop.toLowerCase()}` : ''}`,
          media: '(min-width: 320px)',
        }),
        img({
          src: `${hrefWOExtn}.webp?width=1400&quality=85${rotate ? `&rotate=${rotate}` : ''}${flip ? `&flip=${flip.toLowerCase()}` : ''}${crop ? `&crop=${crop.toLowerCase()}` : ''}`,
          alt: a.innerText,
        }),
      );
      a.replaceWith(pictureEl);
    }
  });
}

/**
 * Return the placeholder file specific to language
 * @returns
 */
export async function fetchLanguagePlaceholders() {
  const langCode = getLanguage();
  try {
    // Try fetching placeholders with the specified language
    return await fetchPlaceholders(`${PATH_PREFIX}/${langCode}`);
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error(`Error fetching placeholders for lang: ${langCode}. Will try to get en placeholders`, error);
    // Retry without specifying a language (using the default language)
    try {
      return await fetchPlaceholders(`${PATH_PREFIX}/en`);
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('Error fetching placeholders:', err);
    }
  }
  return {}; // default to empty object
}

// Theme: the site's tokens live in a structured-content JSON that the config placeholders
// sheet points at, and are applied as CSS custom properties on :root.
const THEME_CACHE_KEY = `theme:${window.location.hostname}`;

/**
 * Applies theme tokens as CSS custom properties on the document root. Names are limited to
 * simple identifiers and values go through the style API, so a token cannot add rules of its own.
 * @param {object} theme Token name to value
 */
function setThemeVariables(theme) {
  Object.entries(theme)
    .filter(([key, value]) => /^[a-zA-Z][a-zA-Z0-9_-]*$/.test(key)
      && typeof value === 'string'
      && value.trim())
    .forEach(([key, value]) => {
      const variableName = key.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
      document.documentElement.style.setProperty(`--${variableName}`, value.trim());
    });
}

/**
 * Builds the theme JSON URL from the EDS hostname and the config placeholders.
 * @returns {Promise<string|null>} The URL, or null when there is no theme to load
 */
async function getThemeUrl() {
  const match = window.location.hostname.match(/^.*?--([a-z0-9-]+)--([a-z0-9-]+)\.aem\.(?:page|live)$/i);
  if (!match) return null; // localhost or a custom domain
  const [, repo, org] = match;
  const config = await fetchPlaceholders('/config');
  if (!config.theme) return null;
  return `https://da-sc.adobeaem.workers.dev/live/${org}/${repo}${config.theme}`;
}

async function applyTheme() {
  try {
    // the last visit's theme first, so a repeat view does not flash the default look
    try {
      const cached = JSON.parse(window.sessionStorage.getItem(THEME_CACHE_KEY));
      if (cached) setThemeVariables(cached);
    } catch (e) {
      // no usable cached theme
    }

    const themeUrl = await getThemeUrl();
    if (!themeUrl) return;
    const response = await fetch(themeUrl);
    if (!response.ok) throw new Error(`Failed to fetch theme JSON: ${response.status}`);
    const theme = (await response.json())?.data;
    if (!theme) return;

    setThemeVariables(theme);
    try {
      window.sessionStorage.setItem(THEME_CACHE_KEY, JSON.stringify(theme));
    } catch (e) {
      // storage unavailable
    }
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Could not apply the theme:', error);
  }
}

/**
 * Builds all synthetic blocks in a container element.
 * @param {Element} main The container element
 */
function buildAutoBlocks(main) {
  try {
    // auto load `*/fragments/*` references
    const fragments = [...main.querySelectorAll('a[href*="/fragments/"]')].filter((f) => !f.closest('.fragment'));
    if (fragments.length > 0) {
      // eslint-disable-next-line import/no-cycle
      import('../blocks/fragment/fragment.js').then(({ loadFragment }) => {
        fragments.forEach(async (fragment) => {
          try {
            const { pathname } = new URL(fragment.href);
            const frag = await loadFragment(pathname);
            console.log('frag', frag);
            fragment.parentElement.replaceWith(...frag.children);
          } catch (error) {
            // eslint-disable-next-line no-console
            console.error('Fragment loading failed', error);
          }
        });
      });
    }
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Auto Blocking failed', error);
  }
}

/**
 * Decorates formatted links to style them as buttons.
 * @param {HTMLElement} main The main container element
 */
export function decorateButtons(main) {
  main.querySelectorAll('p a[href]').forEach((a) => {
    a.title = a.title || a.textContent;
    const p = a.closest('p');
    const text = a.textContent.trim();

    // quick structural checks
    if (a.querySelector('img') || p.textContent.trim() !== text) return;

    // skip URL display links
    try {
      if (new URL(a.href).href === new URL(text, window.location).href) return;
    } catch { /* continue */ }

    // require authored formatting for buttonization
    const strong = a.closest('strong');
    const em = a.closest('em');
    if (!strong && !em) return;

    p.className = 'button-wrapper';
    a.className = 'button';
    if (strong && em) { // high-impact call-to-action
      a.classList.add('accent');
      const outer = strong.contains(em) ? strong : em;
      outer.replaceWith(a);
    } else if (strong) {
      a.classList.add('primary');
      strong.replaceWith(a);
    } else {
      a.classList.add('secondary');
      em.replaceWith(a);
    }
  });
}

/**
 * Section metadata "sec-item-widths | 70,30" puts the section's children side by side with those
 * relative widths on wide screens (for example the article text and a narrow product column).
 * @param {Element} main The main element
 */
function decorateSectionWidths(main) {
  main.querySelectorAll('.section[data-sec-item-widths]').forEach((section) => {
    const widths = section.dataset.secItemWidths.split(',').map((w) => parseFloat(w));
    if (!widths.length || widths.some((w) => !(w > 0))) return;
    section.classList.add('section-horizontal-widths');
    section.style.setProperty('--sec-item-widths', widths.map((w) => `${w}fr`).join(' '));
  });
}

/**
 * Decorates the main element.
 * @param {Element} main The main element
 */
// eslint-disable-next-line import/prefer-default-export
export function decorateMain(main) {
  decorateIcons(main);
  buildAutoBlocks(main);
  decorateSections(main);
  decorateSectionWidths(main);
  decorateBlocks(main);
  decorateDMImages(main);
  decorateButtons(main);
}

async function renderWBDataLayer() {
  const lastPubDateStr = getMetadata('published-time');
  const firstPubDateStr = getMetadata('content_date') || lastPubDateStr;
  window.wbgData.page = {
    pageInfo: {
      pageCategory: getMetadata('pagecategory'),
      channel: getMetadata('channel'),
      themecfreference: getMetadata('theme_cf_reference'),
      contentType: getMetadata('content_type'),
      pageUid: getMetadata('pageuid'),
      pageName: getMetadata('pagename'),
      hostName: getMetadata('hostname'),
      pageFirstPub: formatDate(firstPubDateStr),
      pageLastMod: formatDate(lastPubDateStr),
      webpackage: '',
    },
  };

  window.wbgData.refdemoanalytics = getAdobeImsUserDetails();
}

/**
 * Loads everything needed to get to LCP.
 * @param {Element} doc The container element
 */
async function loadEager(doc) {
  document.documentElement.lang = 'en';
  decorateTemplateAndTheme();
  renderWBDataLayer();
  const main = doc.querySelector('main');
  if (main) {
    decorateMain(main);
    document.body.classList.add('appear');
    await loadSection(main.querySelector('.section'), waitForFirstImage);
  }

  try {
    /* if desktop (proxy for fast connection) or fonts already loaded, load fonts.css */
    if (window.innerWidth >= 900 || sessionStorage.getItem('fonts-loaded')) {
      loadFonts();
    }
  } catch (e) {
    // do nothing
  }
}

const CONSENT_MODAL_KEY = 'consentModalDecision';

function getStoredConsentDecision() {
  try {
    return sessionStorage.getItem(CONSENT_MODAL_KEY);
  } catch (error) {
    return null;
  }
}

function storeConsentDecision(value) {
  if (!value) return;
  try {
    sessionStorage.setItem(CONSENT_MODAL_KEY, value);
  } catch (error) {
    // ignore storage errors
  }
}

function hideConsentModal(modal) {
  if (!modal) return;
  modal.classList.remove('consent-visible');
}

function initConsentModal() {
  const modal = document.getElementById('consentModal');
  if (!modal || modal.dataset.consentInitialized === 'true') return false;
  const stored = getStoredConsentDecision();
  if (stored) {
    hideConsentModal(modal);
    modal.dataset.consentInitialized = 'true';
    return true;
  }
  modal.classList.add('consent-visible');
  const attachHandler = (id, decisionValue) => {
    const button = modal.querySelector(`#${id}`);
    if (!button) return;
    button.addEventListener('click', (event) => {
      event.preventDefault();
      storeConsentDecision(decisionValue);
      hideConsentModal(modal);
    });
  };
  attachHandler('allow', 'allow');
  attachHandler('disable', 'disable');
  modal.dataset.consentInitialized = 'true';
  return true;
}

function ensureConsentModalHandled() {
  if (initConsentModal()) return;
  const observer = new MutationObserver(() => {
    if (initConsentModal()) {
      observer.disconnect();
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
}

/**
 * Loads Adobe Launch (URL from the `launch` key in /placeholders) once the LCP is done, so its
 * script work does not hold up the first render. Code that needs it waits for `launchReady`.
 */
async function loadLaunch() {
  const { launch } = await fetchPlaceholders();
  if (!launch) {
    // eslint-disable-next-line no-console
    console.warn('[launch] not loaded: "launch" key missing in /placeholders.json');
    return;
  }
  const script = document.createElement('script');
  script.src = launch;
  script.async = true;
  script.onload = () => {
    window._launchReady = true;
    document.dispatchEvent(new CustomEvent('launchReady'));
  };
  document.head.append(script);
}

/**
 * Loads everything that doesn't need to be delayed.
 * @param {Element} doc The container element
 */
async function loadLazy(doc) {
  const header = doc.querySelector('header');
  if (header && !header.querySelector(':scope > .header')) loadHeader(header);

  const main = doc.querySelector('main');
  await loadSections(main);

  // the Summary box on a checkout form
  if (main.querySelector('.form.checkout')) import('./checkout-summary.js');

  const { hash } = window.location;
  const element = hash ? doc.getElementById(hash.substring(1)) : false;
  if (hash && element) element.scrollIntoView();

  const footer = doc.querySelector('footer');
  if (footer && !footer.querySelector(':scope > .footer')) loadFooter(footer);

  loadCSS(`${window.hlx.codeBasePath}/styles/lazy-styles.css`);
  loadFonts();
  ensureConsentModalHandled();
}

/**
 * Loads everything that happens a lot later,
 * without impacting the user experience.
 */
function loadDelayed() {
  // eslint-disable-next-line import/no-cycle
  window.setTimeout(() => { loadLaunch(); import('./delayed.js'); }, 3000);
  // load anything that can be postponed to the latest here
}

async function loadPage() {
  window.wbgData ||= {};

  applyTheme(); // not awaited: it must not hold up rendering, and it handles its own errors

  await loadEager(document);
  await loadLazy(document);
  loadDelayed();
}

loadPage();

(async function loadDa() {
  if (!new URL(window.location.href).searchParams.get('dapreview')) return;
  // eslint-disable-next-line import/no-unresolved
  import('https://da.live/scripts/dapreview.js').then(({ default: daPreview }) => daPreview(loadPage));
}());
