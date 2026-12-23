import de from './locales/de.js';
import en from './locales/en.js';

const messages = { de, en };
const preference = 'reel-studio:ui-language';
const supported = code => code === 'de' || code === 'en';
export let locale = 'en';

export function chooseLanguage(link, saved, languages) {
  if (supported(link)) return link;
  if (supported(saved)) return saved;
  return languages.map(tag => tag.toLowerCase().split('-')[0]).find(supported) || 'en';
}

export function t(key, values = {}) {
  const pattern = messages[locale][key];
  if (typeof pattern !== 'string') throw new Error('Missing translation: ' + key);
  return pattern.replace(/\{(\w+)\}/g, (_, name) => values[name]);
}

export function fileSize(bytes) {
  return (bytes / 1e6).toLocaleString(locale, { maximumFractionDigits: 1 }) + ' MB';
}

export function clock(seconds) {
  const ticks = Math.round(Math.max(0, seconds || 0) * 100);
  const two = value => String(value).padStart(2, '0');
  return two(Math.floor(ticks / 6000)) + ':' + two(Math.floor(ticks / 100) % 60) +
    (locale === 'de' ? ',' : '.') + two(ticks % 100);
}

// Update only localized text and attributes. Leave media, form values, selections
// and editor history in place. Removed rows can be garbage-collected.
const bindings = new WeakMap();
function paint(element, attribute, message) {
  const value = typeof message === 'function' ? message() : message ? t(message) : '';
  if (attribute) element.setAttribute(attribute, value);
  else if (element.textContent !== value) element.textContent = value;
}

export function bind(element, message, attribute = '') {
  if (!bindings.has(element)) bindings.set(element, new Map());
  bindings.get(element).set(attribute, message);
  paint(element, attribute, message);
}

export function label(element, message) {
  bind(element, message, 'aria-label');
  bind(element, message, 'title');
}

export function initLanguage() {
  const url = new URL(location.href);
  let saved;
  try { saved = localStorage.getItem(preference); } catch { /* Storage is optional. */ }
  locale = chooseLanguage(url.searchParams.get('lang'), saved, navigator.languages);
  const buttons = document.querySelectorAll('[data-locale]');
  function refresh() {
    document.documentElement.lang = locale;
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.locale === locale));
    const home = new URL('./', url);
    if (url.searchParams.has('lang')) home.searchParams.set('lang', locale);
    document.querySelector('.brand').href = home.href;
    for (const el of document.querySelectorAll('*')) {
      bindings.get(el)?.forEach((message, attribute) => paint(el, attribute, message));
    }
  }
  refresh();
  for (const el of document.querySelectorAll('[data-i18n]')) {
    for (const part of el.dataset.i18n.split(' ')) {
      const [key, attribute] = part.split(':');
      bind(el, key, attribute);
    }
  }
  for (const button of buttons) button.onclick = () => {
    locale = button.dataset.locale;
    let stored = false;
    try { localStorage.setItem(preference, locale); stored = true; } catch { /* Keep it in the URL. */ }
    if (!stored || url.searchParams.has('lang')) {
      url.searchParams.set('lang', locale);
      history.replaceState(history.state, '', url);
    }
    refresh();window.dispatchEvent(new Event('studio-locale'));
  };
}
