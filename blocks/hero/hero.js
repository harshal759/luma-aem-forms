import { toClassName } from '../../scripts/aem.js';

// Alignment rows come after the others: text, horizontal, vertical. An empty cell or "default"
// keeps what the layout does on its own.
function applyAlignment(block) {
  [
    ['text', ['left', 'center', 'right']],
    ['horizontal', ['left', 'center', 'right']],
    ['vertical', ['top', 'middle', 'bottom']],
  ].forEach(([axis, allowed], i) => {
    const row = block.querySelector(`:scope > div:nth-child(${9 + i})`);
    if (!row) return;
    const value = row.textContent.trim().toLowerCase();
    if (allowed.includes(value)) block.classList.add(`hero--${axis}-${value}`);
    row.style.display = 'none';
  });
}

/**
 * Hero. One row per property, in this order. Rows at the end can be left out.
 *  1 image
 *  2 text
 *  3 enable underline   true (default) | false
 *  4 layout             overlay (default) | image-left | image-right | image-top | image-bottom
 *  5 CTA style          default | button | button-secondary | minimal | link
 *  6 background style   default | theme-dark | theme-light
 *  7 height             e.g. 350px (a bare number is read as pixels)
 *  8 text overlay       true (default) | false
 *  9 text alignment     default | left | center | right
 * 10 horizontal alignment  default | left | center | right
 * 11 vertical alignment    default | top | middle | bottom
 *
 * The same order in the Luma and SecurFinancial repositories, so a hero table works in both.
 * image-background-text-left and -right are no longer offered in the editor (use overlay with
 * the alignment rows). Older pages still carry them and keep their own styles.
 *
 * @param {Element} block
 */
export default function decorate(block) {
  applyAlignment(block);
  const rows = [...block.children];
  const value = (n) => rows[n - 1]?.textContent.trim() || '';

  if (value(3).toLowerCase() === 'false') block.classList.add('removeunderline');
  block.classList.add(toClassName(value(4)) || 'overlay');
  if (value(6)) block.classList.add(toClassName(value(6)));
  if (value(8).toLowerCase() === 'false') block.classList.add('hero--text-overlay-off');

  const height = value(7);
  if (height) block.style.minHeight = /^\d+$/.test(height) ? `${height}px` : height;
  // only set when the browser accepted the value; lets the styles drop a theme's fixed height
  if (block.style.minHeight) block.classList.add('hero--has-height');

  block.querySelector('p.button-container')?.classList.add(`cta-${toClassName(value(5)) || 'default'}`);

  rows.slice(2).forEach((row) => { row.style.display = 'none'; });
}
