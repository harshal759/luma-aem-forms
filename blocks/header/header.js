import { fetchPlaceholders, getMetadata } from '../../scripts/aem.js';
import { loadFragment } from '../fragment/fragment.js';
import {
  AUTH_CHANGED_EVENT, getRegisteredUser, isLoggedIn, signOut,
} from '../../scripts/form-post-submit.js';

// media query match that indicates mobile/tablet width
const isDesktop = window.matchMedia('(min-width: 900px)');

function closeOnEscape(e) {
  if (e.code === 'Escape') {
    const nav = document.getElementById('nav');
    const navSections = nav.querySelector('.nav-sections');
    if (!navSections) return;
    const navSectionExpanded = navSections.querySelector('[aria-expanded="true"]');
    if (navSectionExpanded && isDesktop.matches) {
      // eslint-disable-next-line no-use-before-define
      toggleAllNavSections(navSections);
      navSectionExpanded.focus();
    } else if (!isDesktop.matches) {
      // eslint-disable-next-line no-use-before-define
      toggleMenu(nav, navSections);
      nav.querySelector('button').focus();
    }
  }
}

function closeOnFocusLost(e) {
  const nav = e.currentTarget;
  if (!nav.contains(e.relatedTarget)) {
    const navSections = nav.querySelector('.nav-sections');
    if (!navSections) return;
    const navSectionExpanded = navSections.querySelector('[aria-expanded="true"]');
    if (navSectionExpanded && isDesktop.matches) {
      // eslint-disable-next-line no-use-before-define
      toggleAllNavSections(navSections, false);
    } else if (!isDesktop.matches) {
      // eslint-disable-next-line no-use-before-define
      toggleMenu(nav, navSections, false);
    }
  }
}

function openOnKeydown(e) {
  const focused = document.activeElement;
  const isNavDrop = focused.className === 'nav-drop';
  if (isNavDrop && (e.code === 'Enter' || e.code === 'Space')) {
    const dropExpanded = focused.getAttribute('aria-expanded') === 'true';
    // eslint-disable-next-line no-use-before-define
    toggleAllNavSections(focused.closest('.nav-sections'));
    focused.setAttribute('aria-expanded', dropExpanded ? 'false' : 'true');
  }
}

function focusNavSection() {
  document.activeElement.addEventListener('keydown', openOnKeydown);
}

/**
 * Toggles all nav sections
 * @param {Element} sections The container element
 * @param {Boolean} expanded Whether the element should be expanded or collapsed
 */
function toggleAllNavSections(sections, expanded = false) {
  if (!sections) return;
  sections.querySelectorAll('.nav-sections .default-content-wrapper > ul > li').forEach((section) => {
    section.setAttribute('aria-expanded', expanded);
  });
}

/**
 * Toggles the entire nav
 * @param {Element} nav The container element
 * @param {Element} navSections The nav sections within the container element
 * @param {*} forceExpanded Optional param to force nav expand behavior when not null
 */
function toggleMenu(nav, navSections, forceExpanded = null) {
  const expanded = forceExpanded !== null ? !forceExpanded : nav.getAttribute('aria-expanded') === 'true';
  const button = nav.querySelector('.nav-hamburger button');
  document.body.style.overflowY = (expanded || isDesktop.matches) ? '' : 'hidden';
  nav.setAttribute('aria-expanded', expanded ? 'false' : 'true');
  toggleAllNavSections(navSections, expanded || isDesktop.matches ? 'false' : 'true');
  button.setAttribute('aria-label', expanded ? 'Open navigation' : 'Close navigation');
  // enable nav dropdown keyboard accessibility
  if (navSections) {
    const navDrops = navSections.querySelectorAll('.nav-drop');
    if (isDesktop.matches) {
      navDrops.forEach((drop) => {
        if (!drop.hasAttribute('tabindex')) {
          drop.setAttribute('tabindex', 0);
          drop.addEventListener('focus', focusNavSection);
        }
      });
    } else {
      navDrops.forEach((drop) => {
        drop.removeAttribute('tabindex');
        drop.removeEventListener('focus', focusNavSection);
      });
    }
  }

  // enable menu collapse on escape keypress
  if (!expanded || isDesktop.matches) {
    // collapse menu on escape press
    window.addEventListener('keydown', closeOnEscape);
    // collapse menu on focus lost
    nav.addEventListener('focusout', closeOnFocusLost);
  } else {
    window.removeEventListener('keydown', closeOnEscape);
    nav.removeEventListener('focusout', closeOnFocusLost);
  }
}

function getDirectTextContent(menuItem) {
  const menuLink = menuItem.querySelector(':scope > a');
  if (menuLink) {
    return menuLink.textContent.trim();
  }
  return Array.from(menuItem.childNodes)
    .filter((n) => n.nodeType === Node.TEXT_NODE)
    .map((n) => n.textContent)
    .join(' ');
}

async function buildBreadcrumbsFromNavTree(nav, currentUrl) {
  const crumbs = [];

  const homeUrl = document.querySelector('.nav-brand a[href]').href;

  let menuItem = Array.from(nav.querySelectorAll('a')).find((a) => a.href === currentUrl);
  if (menuItem) {
    do {
      const link = menuItem.querySelector(':scope > a');
      crumbs.unshift({ title: getDirectTextContent(menuItem), url: link ? link.href : null });
      menuItem = menuItem.closest('ul')?.closest('li');
    } while (menuItem);
  } else if (currentUrl !== homeUrl) {
    crumbs.unshift({ title: getMetadata('og:title'), url: currentUrl });
  }

  const placeholders = await fetchPlaceholders();
  const homePlaceholder = placeholders.breadcrumbsHomeLabel || 'Home';

  crumbs.unshift({ title: homePlaceholder, url: homeUrl });

  // last link is current page and should not be linked
  if (crumbs.length > 1) {
    crumbs[crumbs.length - 1].url = null;
  }
  crumbs[crumbs.length - 1]['aria-current'] = 'page';
  return crumbs;
}

async function buildBreadcrumbs() {
  const breadcrumbs = document.createElement('nav');
  breadcrumbs.className = 'breadcrumbs';

  const crumbs = await buildBreadcrumbsFromNavTree(document.querySelector('.nav-sections'), document.location.href);

  const ol = document.createElement('ol');
  ol.append(...crumbs.map((item) => {
    const li = document.createElement('li');
    if (item['aria-current']) li.setAttribute('aria-current', item['aria-current']);
    if (item.url) {
      const a = document.createElement('a');
      a.href = item.url;
      a.textContent = item.title;
      li.append(a);
    } else {
      li.textContent = item.title;
    }
    return li;
  }));

  breadcrumbs.append(ol);
  return breadcrumbs;
}

/**
 * Adds a search icon to the nav tools. It opens a small field and sends the query to the
 * search page (/en/search?q=...), which reads /en/query-index.json (see helix-query.yaml).
 * @param {Element} navTools The nav tools section
 */
function addSearch(navTools) {
  const wrapper = navTools.querySelector('.default-content-wrapper') || navTools;
  const form = document.createElement('form');
  form.className = 'nav-search';
  form.setAttribute('role', 'search');
  form.action = '/en/search';
  form.innerHTML = `<input type="search" name="q" placeholder="Search" aria-label="Search" autocomplete="off">
    <button type="button" class="nav-search-toggle" aria-label="Search" aria-expanded="false"></button>`;
  const input = form.querySelector('input');
  const toggle = form.querySelector('button');
  const setOpen = (open) => {
    form.classList.toggle('open', open);
    toggle.setAttribute('aria-expanded', open);
    if (open) input.focus();
  };
  toggle.addEventListener('click', () => {
    if (form.classList.contains('open') && input.value.trim()) form.requestSubmit();
    else setOpen(!form.classList.contains('open'));
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      setOpen(false);
      toggle.focus();
    }
  });
  form.addEventListener('submit', (e) => {
    if (!input.value.trim()) e.preventDefault();
  });
  wrapper.prepend(form);
}

/**
 * Adds the cart icon with an item count badge after the search, on Luma themed pages.
 * The count is cart.productCount from the data layer (scripts/datalayer.js) and refreshes
 * on every dataLayerUpdated event.
 * @param {Element} navTools The nav tools section
 */
function addCartIcon(navTools) {
  if (!document.body.classList.contains('luma-theme')) return;
  const wrapper = navTools.querySelector('.default-content-wrapper') || navTools;
  const lang = window.location.pathname.split('/')[1] || 'en';

  const cartLink = document.createElement('a');
  cartLink.href = `/${lang}/cart`;
  cartLink.className = 'cart-icon';
  cartLink.title = 'Shopping Cart';
  const badge = document.createElement('span');
  badge.className = 'cart-badge';
  cartLink.append(badge);

  const update = () => {
    const count = window.getDataLayerProperty?.('cart')?.productCount || 0;
    badge.textContent = count;
    badge.hidden = count === 0;
    cartLink.setAttribute('aria-label', `Shopping Cart (${count} items)`);
  };
  update();
  document.addEventListener('dataLayerUpdated', update);

  const search = wrapper.querySelector('.nav-search');
  if (search) search.after(cartLink);
  else wrapper.prepend(cartLink);
}

/**
 * Shows a profile button (icon, first name, Sign out menu) in place of the Sign In link while the
 * visitor
 * is signed in, as on luma.adobedemosystem.com. The signed-in flag is set by scripts/form-post-
 * submit.js,
 * and the button follows the sign-in and sign-out without a reload.
 * @param {Element} navTools The nav tools section
 */
function addUserProfile(navTools) {
  const wrapper = navTools.querySelector('.default-content-wrapper') || navTools;
  const signInLink = wrapper.querySelector('a[href*="sign-in"]');
  const signInItem = signInLink?.closest('p, li') || signInLink;
  let host = wrapper.querySelector('.user-profile-host');

  const render = () => {
    if (!isLoggedIn()) {
      host?.remove();
      host = null;
      if (signInItem) signInItem.hidden = false;
      return;
    }
    const firstName = window.getDataLayerProperty?.('person.name.firstName')
      || getRegisteredUser()?.profile?.person?.name?.firstName
      || 'User';
    if (signInItem) signInItem.hidden = true;
    if (!host) {
      host = document.createElement('div');
      host.className = 'user-profile-host';
      if (signInItem) signInItem.after(host);
      else wrapper.append(host);
    }
    host.innerHTML = `<div class="user-profile">
      <button type="button" class="user-profile-btn" aria-haspopup="menu" aria-expanded="false">
        <svg class="user-icon" width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 3c1.66 0 3 1.34 3 3s-1.34 3-3 3-3-1.34-3-3 1.34-3 3-3zm0 14.2c-2.5 0-4.71-1.28-6-3.22.03-1.99 4-3.08 6-3.08 1.99 0 5.97 1.09 6 3.08-1.29 1.94-3.5 3.22-6 3.22z"/></svg>
        <span class="user-name"></span>
      </button>
      <div class="user-menu" role="menu"><button type="button" class="sign-out-btn" role="menuitem">Sign out</button></div>
    </div>`;
    const profile = host.querySelector('.user-profile');
    const button = host.querySelector('.user-profile-btn');
    host.querySelector('.user-name').textContent = firstName;
    button.setAttribute('aria-label', `User menu for ${firstName}`);
    const setOpen = (open) => {
      profile.classList.toggle('open', open);
      button.setAttribute('aria-expanded', open ? 'true' : 'false');
    };
    button.addEventListener('click', (e) => {
      e.stopPropagation();
      setOpen(!profile.classList.contains('open'));
    });
    host.querySelector('.sign-out-btn').addEventListener('click', () => {
      signOut();
      window.resetDataLayerToInitial?.();
      window.location.href = '/';
    });
    document.addEventListener('click', (e) => { if (!profile.contains(e.target)) setOpen(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
  };

  render();
  window.addEventListener(AUTH_CHANGED_EVENT, render);
  // the data layer can finish loading after the header, so the first name is read again then
  document.addEventListener('dataLayerUpdated', () => { if (isLoggedIn()) render(); });
}

/**
 * loads and decorates the header, mainly the nav
 * @param {Element} block The header block element
 */
export default async function decorate(block) {
  // load nav as fragment
  const navMeta = getMetadata('nav');
  const navPath = navMeta ? new URL(navMeta, window.location).pathname : '/nav';
  const fragment = await loadFragment(navPath);

  // decorate nav DOM
  block.textContent = '';
  const nav = document.createElement('nav');
  nav.id = 'nav';
  while (fragment.firstElementChild) nav.append(fragment.firstElementChild);

  const classes = ['brand', 'sections', 'tools'];
  classes.forEach((c, i) => {
    const section = nav.children[i];
    if (section) section.classList.add(`nav-${c}`);
  });

  // Section metadata Style "TopRibbon" arrives lower-cased; experience decisioning fills
  // `.TopRibbon` (the class the reference site uses), so give the section that exact class.
  const ribbon = nav.querySelector(':scope > .topribbon');
  if (ribbon) {
    ribbon.classList.add('TopRibbon');
    // the offer's markup comes from Adobe without alt text: treat its images as decorative
    new MutationObserver(() => ribbon.querySelectorAll('img:not([alt])')
      .forEach((img) => img.setAttribute('alt', '')))
      .observe(ribbon, { childList: true, subtree: true });
  }

  const navBrand = nav.querySelector('.nav-brand');
  const brandLink = navBrand.querySelector('.button');
  if (brandLink) {
    brandLink.className = '';
    brandLink.closest('.button-container').className = '';
  }

  const navSections = nav.querySelector('.nav-sections');
  if (navSections) {
    navSections.querySelectorAll(':scope .default-content-wrapper > ul > li').forEach((navSection) => {
      if (navSection.querySelector('ul')) navSection.classList.add('nav-drop');
      navSection.addEventListener('click', () => {
        if (isDesktop.matches) {
          const expanded = navSection.getAttribute('aria-expanded') === 'true';
          toggleAllNavSections(navSections);
          navSection.setAttribute('aria-expanded', expanded ? 'false' : 'true');
        }
      });
    });
  }

  const navTools = nav.querySelector('.nav-tools');
  if (navTools) {
    const search = navTools.querySelector('a[href*="search"]');
    if (search && search.textContent === '') {
      search.setAttribute('aria-label', 'Search');
    }
  }

  if (navTools) {
    addSearch(navTools);
    addCartIcon(navTools);
    addUserProfile(navTools);
  }

  // hamburger for mobile
  const hamburger = document.createElement('div');
  hamburger.classList.add('nav-hamburger');
  hamburger.innerHTML = `<button type="button" aria-controls="nav" aria-label="Open navigation">
      <span class="nav-hamburger-icon"></span>
    </button>`;
  hamburger.addEventListener('click', () => toggleMenu(nav, navSections));
  nav.prepend(hamburger);
  nav.setAttribute('aria-expanded', 'false');
  // prevent mobile nav behavior on window resize
  toggleMenu(nav, navSections, isDesktop.matches);
  isDesktop.addEventListener('change', () => toggleMenu(nav, navSections, isDesktop.matches));

  const navWrapper = document.createElement('div');
  navWrapper.className = 'nav-wrapper';
  navWrapper.append(nav);
  block.append(navWrapper);

  if (getMetadata('breadcrumbs').toLowerCase() === 'true') {
    navWrapper.append(await buildBreadcrumbs());
  }
}
