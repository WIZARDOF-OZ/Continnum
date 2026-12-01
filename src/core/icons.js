/**
 * Continuum — Crisp Geometric SVG Icon System
 * Replaces Unicode symbols with accessible inline vector geometry matching currentColor.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

const ICON_PATHS = {
  brand: [
    ['circle', { cx: '12', cy: '12', r: '3.25', fill: 'currentColor', stroke: 'none' }],
    ['ellipse', { cx: '12', cy: '12', rx: '9.5', ry: '4.2', transform: 'rotate(-28 12 12)' }],
    ['ellipse', { cx: '12', cy: '12', rx: '9.5', ry: '4.2', transform: 'rotate(28 12 12)' }],
    ['circle', { cx: '20.4', cy: '7.5', r: '1.35', fill: 'currentColor', stroke: 'none' }],
  ],
  import: [
    ['path', { d: 'M12 3v11' }],
    ['path', { d: 'm7.5 10.5 4.5 4.5 4.5-4.5' }],
    ['path', { d: 'M4 16.5v2.25A2.25 2.25 0 0 0 6.25 21h11.5A2.25 2.25 0 0 0 20 18.75V16.5' }],
  ],
  memory: [
    ['circle', { cx: '12', cy: '12', r: '2.5' }],
    ['circle', { cx: '5.5', cy: '7.5', r: '1.75' }],
    ['circle', { cx: '18.5', cy: '7.5', r: '1.75' }],
    ['circle', { cx: '12', cy: '19.25', r: '1.75' }],
    ['path', { d: 'M9.8 10.7 7 8.6' }],
    ['path', { d: 'M14.2 10.7 17 8.6' }],
    ['path', { d: 'M12 14.5v3' }],
  ],
  chat: [
    ['path', { d: 'M4.5 6.5A2.5 2.5 0 0 1 7 4h10a2.5 2.5 0 0 1 2.5 2.5v7A2.5 2.5 0 0 1 17 16H9.2L4.5 20V6.5Z' }],
    ['path', { d: 'M8.5 9.5h7' }],
    ['path', { d: 'M8.5 12.5h4.5' }],
  ],
  handoff: [
    ['path', { d: 'M14 4h6v6' }],
    ['path', { d: 'M10 14 20 4' }],
    ['path', { d: 'M20 14v4.5A2.5 2.5 0 0 1 17.5 21h-12A2.5 2.5 0 0 1 3 18.5v-12A2.5 2.5 0 0 1 5.5 4H10' }],
  ],
  synthesize: [
    ['path', { d: 'M12 2.5 14.3 9.7 21.5 12l-7.2 2.3L12 21.5l-2.3-7.2L2.5 12l7.2-2.3Z' }],
  ],
  panelClose: [
    ['rect', { x: '3', y: '4', width: '18', height: '16', rx: '2' }],
    ['path', { d: 'M14.5 4v16' }],
    ['path', { d: 'm8.5 9.5 2.5 2.5-2.5 2.5' }],
  ],
  panelOpen: [
    ['rect', { x: '3', y: '4', width: '18', height: '16', rx: '2' }],
    ['path', { d: 'M14.5 4v16' }],
    ['path', { d: 'm11 9.5-2.5 2.5L11 14.5' }],
  ],
  crosshair: [
    ['circle', { cx: '12', cy: '12', r: '6.5' }],
    ['circle', { cx: '12', cy: '12', r: '1.25', fill: 'currentColor', stroke: 'none' }],
    ['path', { d: 'M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3' }],
  ],
  sample: [
    ['path', { d: 'm12 3 9 4.5-9 4.5-9-4.5Z' }],
    ['path', { d: 'm3 12 9 4.5 9-4.5' }],
    ['path', { d: 'm3 16.5 9 4.5 9-4.5' }],
  ],
  extension: [
    ['path', { d: 'M20.5 7.5 12 3 3.5 7.5v9L12 21l8.5-4.5Z' }],
    ['path', { d: 'M3.5 7.5 12 12l8.5-4.5' }],
    ['path', { d: 'M12 21v-9' }],
  ],
  upload: [
    ['path', { d: 'M12 15.5V4' }],
    ['path', { d: 'm7.5 8.5 4.5-4.5 4.5 4.5' }],
    ['path', { d: 'M4.5 16.5v2A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5v-2' }],
  ],
  pin: [
    ['path', { d: 'M15.5 4.5 19.5 8.5 15 13l.5 4.5-4-4-5 5-1-1 5-5-4-4L11 9l4.5-4.5Z' }],
  ],
  pinFilled: [
    ['path', { d: 'M15.5 4.5 19.5 8.5 15 13l.5 4.5-4-4-5 5-1-1 5-5-4-4L11 9l4.5-4.5Z', fill: 'currentColor' }],
  ],
  archive: [
    ['rect', { x: '3.5', y: '4.5', width: '17', height: '4', rx: '1' }],
    ['path', { d: 'M5 8.5v10A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5v-10' }],
    ['path', { d: 'M9.5 13h5' }],
  ],
  trash: [
    ['path', { d: 'M4.5 6.5h15' }],
    ['path', { d: 'M9 6.5V4.5h6v2' }],
    ['path', { d: 'M6.5 6.5v12A1.5 1.5 0 0 0 8 20h8a1.5 1.5 0 0 0 1.5-1.5v-12' }],
  ],
  plus: [
    ['path', { d: 'M12 5v14M5 12h14' }],
  ],
  arrowUp: [
    ['path', { d: 'M12 18V6M7 11l5-5 5 5' }],
  ],
  arrowDown: [
    ['path', { d: 'M12 6v12M7 13l5 5 5-5' }],
  ],
  chevronDown: [
    ['path', { d: 'm6 9 6 6 6-6' }],
  ],
  chevronUp: [
    ['path', { d: 'm6 15 6-6 6 6' }],
  ],
  copy: [
    ['rect', { x: '9', y: '9', width: '11', height: '11', rx: '2' }],
    ['path', { d: 'M5 15H4a1.5 1.5 0 0 1-1.5-1.5V4A1.5 1.5 0 0 1 4 2.5h9.5A1.5 1.5 0 0 1 15 4v1' }],
  ],
  check: [
    ['path', { d: 'm5 12.5 4.5 4.5L19.5 7' }],
  ],
  download: [
    ['path', { d: 'M12 4v11' }],
    ['path', { d: 'm7.5 11.5 4.5 4.5 4.5-4.5' }],
    ['path', { d: 'M4.5 19.5h15' }],
  ],
  zap: [
    ['path', { d: 'M13.5 2.5 5.5 13h6l-1 8.5 8-10.5h-6Z' }],
  ],
  send: [
    ['path', { d: 'M4.5 19.5 20 12 4.5 4.5v6l10 1.5-10 1.5Z' }],
  ],
  edit: [
    ['path', { d: 'M16.5 4.5a2.12 2.12 0 0 1 3 3L8.5 18.5 4 20l1.5-4.5Z' }],
  ],
  reset: [
    ['path', { d: 'M4 12a8 8 0 1 0 2.3-5.6L4 8.5' }],
    ['path', { d: 'M4 4v4.5h4.5' }],
  ],
};

/**
 * Creates a declarative geometric inline SVG element for the UI.
 * @param {keyof typeof ICON_PATHS} name
 * @param {{ size?: number, className?: string }} [opts]
 * @returns {SVGSVGElement}
 */
export function createIcon(name, { size = 16, className = '' } = {}) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.65');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.classList.add('c-icon');
  if (className) {
    for (const cls of className.split(' ').filter(Boolean)) {
      svg.classList.add(cls);
    }
  }

  const shapes = ICON_PATHS[name] || ICON_PATHS.memory;
  for (const [tag, attrs] of shapes) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      node.setAttribute(k, v);
    }
    svg.appendChild(node);
  }
  return svg;
}
