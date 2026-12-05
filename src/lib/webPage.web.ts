/**
 * The web build only, once, at start: the page's own CSS that React Native styles can't reach.
 *
 * Text fields lose the browser's focus ring. Every field here draws its own edge (a pill, a box),
 * and the browser's square ring drew inside it, as on no phone. The caret still shows where you
 * are typing.
 */
if (typeof document !== 'undefined' && !document.getElementById('damage-web-page')) {
  const style = document.createElement('style');
  style.id = 'damage-web-page';
  style.textContent = 'input, textarea { outline: none; }';
  document.head.appendChild(style);
}

export {};
