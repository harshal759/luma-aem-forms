module.exports = {
  root: true,
  extends: 'airbnb-base',
  env: {
    browser: true,
  },
  parser: '@babel/eslint-parser',
  parserOptions: {
    allowImportExportEverywhere: true,
    sourceType: 'module',
    requireConfigFile: false,
  },
  rules: {
    'import/extensions': ['error', { js: 'always' }], // require js file extensions in imports
    'linebreak-style': ['error', 'unix'], // enforce unix linebreaks
    'no-param-reassign': [2, { props: false }], // allow modifying properties of param
    // Lit components keep private reactive state on this._x; Adobe globals and the XDM tenant
    // field (_demosystem4) are names we do not own
    'no-underscore-dangle': ['error', {
      allowAfterThis: true,
      allow: ['_satellite', '_dataLayer', '_dataLayerQueue', '_dataLayerReady', '_dataLayerUpdating',
        '_launchReady', '_demosystem4', '__contentAssistantAnalytics',
        '__DEMO_PILOT_IMAGE_PROXY_BASE__', '__DEMO_PILOT_SCRAPE_PROXY__'],
    }],
    // function declarations are hoisted
    'no-use-before-define': ['error', { functions: false }],
    // DA tools load the SDK and Lit from URLs / the da-lit import map at runtime
    'import/no-unresolved': ['error', { ignore: ['^https?://', '^da-lit$'] }],
  },
  overrides: [{
    // DA authoring tools run steps one after another on purpose (uploads, API pages)
    files: ['tools/**/*.js', 'drafts/**/*.js'],
    rules: {
      'no-restricted-syntax': 'off',
      'no-await-in-loop': 'off',
      'no-continue': 'off',
      'class-methods-use-this': 'off',
      'import/prefer-default-export': 'off',
    },
  }],
};
