import { DEFAULT_THANK_YOU_MESSAGE, getSubmitBaseUrl } from './constant.js';
import { runPostSubmit, showSuccessToast } from '../../scripts/form-post-submit.js';
import { dispatchCustomEvent } from '../../scripts/custom-events.js';

const ENABLE_SHEET_POST_SUBMIT = false;

/**
 * The submitted values by field name, read before the form is reset. The ids AEM puts in front of
 * a radio group name (radiobutton-1a2b3c_paymentType) are removed so the names match the data
 * layer.
 */
function readSubmittedValues(form) {
  const values = {};
  new FormData(form).forEach((value, name) => {
    if (typeof value === 'string') values[name.replace(/^[a-z]+-[0-9a-f]+_/, '')] = value;
  });
  return values;
}

export async function submitSuccess(e, form) {
  const { payload } = e;
  const redirectUrl = form.dataset.redirectUrl || payload?.body?.redirectUrl;
  const thankYouMsg = form.dataset.thankYouMsg || payload?.body?.thankYouMessage;
  const message = form.dataset.successMessage || '';
  // save the visitor, webhook, data sheet (scripts/form-post-submit.js). With a success-message
  //   row the message is
  // shown as a toast and, when a redirect is set, the module opens the page after it. Without the
  //   row the redirect
  // and the thank-you message stay below, as AEM sets them.
  const values = readSubmittedValues(form);
  let redirectTo = '';
  try {
    const settings = JSON.parse(form.dataset.postSubmit || '{}');
    const outcome = await runPostSubmit({
      config: message ? { ...settings, 'success-message': message, redirect: redirectUrl } : settings,
      values,
    });
    if (outcome.error) {
      // the sign-in could not load the profile: show why and stay on the page
      submitFailure(e, form, outcome.error);
      return;
    }
    ({ redirectTo } = outcome);
    // an event held back until the sign-in was accepted (trackSubmit in functions.js)
    if (form.dataset.launchEvent) dispatchCustomEvent(form.dataset.launchEvent);
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('post submit failed', err);
  }
  showSuccessToast(message);
  if (message && redirectTo) return; // the page changes once the message has been read
  if (redirectUrl) {
    window.location.assign(encodeURI(redirectUrl));
  } else if (message) {
    form.reset();
  } else {
    let thankYouMessage = form.parentNode.querySelector('.form-message.success-message');
    if (!thankYouMessage) {
      thankYouMessage = document.createElement('div');
      thankYouMessage.className = 'form-message success-message';
    }
    thankYouMessage.innerHTML = thankYouMsg || DEFAULT_THANK_YOU_MESSAGE;
    form.parentNode.insertBefore(thankYouMessage, form);
    if (thankYouMessage.scrollIntoView) {
      thankYouMessage.scrollIntoView({ behavior: 'smooth' });
    }
    form.reset();
  }
  form.setAttribute('data-submitting', 'false');
  form.querySelector('button[type="submit"]').disabled = false;
}

export function submitFailure(e, form, message) {
  let errorMessage = form.querySelector('.form-message.error-message');
  if (!errorMessage) {
    errorMessage = document.createElement('div');
    errorMessage.className = 'form-message error-message';
  }
  const submitButton = form.querySelector('button[type="submit"]');
  if (message && submitButton) {
    // as on the reference: a banner just above the button that goes after five seconds
    errorMessage.remove();
    const banner = document.createElement('div');
    banner.className = 'form-message error-message above-button';
    banner.textContent = message;
    submitButton.before(banner);
    setTimeout(() => banner.remove(), 5000);
  } else {
    errorMessage.innerHTML = 'Some error occured while submitting the form'; // TODO: translation
    form.prepend(errorMessage);
    errorMessage.scrollIntoView({ behavior: 'smooth' });
  }
  form.setAttribute('data-submitting', 'false');
  form.querySelector('button[type="submit"]').disabled = false;
}

function generateUnique() {
  return new Date().valueOf() + Math.random();
}

function getFieldValue(fe, payload) {
  if (fe.type === 'radio') {
    return fe.form.elements[fe.name].value;
  } if (fe.type === 'checkbox') {
    if (payload[fe.name]) {
      if (fe.checked) {
        return `${payload[fe.name]},${fe.value}`;
      }
      return payload[fe.name];
    } if (fe.checked) {
      return fe.value;
    }
  } else if (fe.type !== 'file') {
    return fe.value;
  }
  return null;
}

function constructPayload(form) {
  const payload = { __id__: generateUnique() };
  [...form.elements].forEach((fe) => {
    if (fe.name && !fe.matches('button') && !fe.disabled && fe.tagName !== 'FIELDSET') {
      const value = getFieldValue(fe, payload);
      if (fe.closest('.repeat-wrapper')) {
        payload[fe.name] = payload[fe.name] ? `${payload[fe.name]},${fe.value}` : value;
      } else {
        payload[fe.name] = value;
      }
    }
  });
  return { payload };
}

async function prepareRequest(form) {
  const { payload } = constructPayload(form);
  const headers = {
    'Content-Type': 'application/json',
    // eslint-disable-next-line comma-dangle
    'x-adobe-form-hostname': window?.location?.hostname
  };
  const body = { data: payload };
  let url;
  let baseUrl = getSubmitBaseUrl();
  if (!baseUrl) {
    // eslint-disable-next-line prefer-template
    baseUrl = 'https://forms.adobe.com/adobe/forms/af/submit/';
    url = baseUrl + btoa(`${form.dataset.action}.json`);
  } else {
    url = form.dataset.action;
  }
  return { headers, body, url };
}

async function submitDocBasedForm(form, captcha) {
  try {
    const { headers, body, url } = await prepareRequest(form, captcha);
    let token = null;
    if (captcha) {
      token = await captcha.getToken();
      body.data['g-recaptcha-response'] = token;
    }
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    if (response.ok) {
      submitSuccess(response, form);
    } else {
      const error = await response.text();
      throw new Error(error);
    }
  } catch (error) {
    submitFailure(error, form);
  }
}

export async function handleSubmit(e, form, captcha) {
  e.preventDefault();
  const valid = form.checkValidity();
  if (valid) {
    e.submitter?.setAttribute('disabled', '');
    if (form.getAttribute('data-submitting') !== 'true') {
      form.setAttribute('data-submitting', 'true');

      // hide error message in case it was shown before
      form.querySelectorAll('.form-message.show').forEach((el) => el.classList.remove('show'));

      if (form.dataset.source === 'sheet') {
        if (!ENABLE_SHEET_POST_SUBMIT) {
          form.setAttribute('data-submitting', 'false');
          const submitButton = form.querySelector('button[type="submit"]');
          if (submitButton) submitButton.disabled = false;
          return;
        }
        await submitDocBasedForm(form, captcha);
      }
    }
  } else {
    const firstInvalidEl = form.querySelector(':invalid:not(fieldset)');
    if (firstInvalidEl) {
      firstInvalidEl.focus();
      firstInvalidEl.scrollIntoView({ behavior: 'smooth' });
    }
  }
}
