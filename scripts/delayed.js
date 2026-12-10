// add delayed functionality here
import { getMetadata, loadScript } from './aem.js';
import { initializeCustomEvents } from './custom-events.js';

// Adobe Target - start

window.targetGlobalSettings = {
  bodyHidingEnabled: false,
};

function loadAT() {
  loadScript(`${window.hlx.codeBasePath}/scripts/at-lsig.js`);
}
// Adobe Target - end

/**
 * Finds and embeds custom JS and css
 */
function embedCustomLibraries() {
  const externalLibs = getMetadata('js-files');
  const libsArray = externalLibs?.split(',').map((url) => url.trim());

  libsArray.forEach((url) => {
    loadScript(`${url}`);
  });
}

function initializeCustomEventsWhenLaunchReady(timeoutMs = 1000) {
  if (window._launchReady === true || typeof window._satellite !== 'undefined') {
    initializeCustomEvents();
    return;
  }

  let initialized = false;
  const initOnce = () => {
    if (initialized) return;
    initialized = true;
    initializeCustomEvents();
  };

  document.addEventListener('launchReady', initOnce, { once: true });
  window.setTimeout(initOnce, timeoutMs);
}

initializeCustomEventsWhenLaunchReady();

if (!window.location.hostname.includes('localhost')) {
  loadAT();
  embedCustomLibraries();
}
