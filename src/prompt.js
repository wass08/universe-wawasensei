import { LINES, promptAt } from './timeline.js';

// The design kit's prompt window (version A). Text, title and question are easy to change here; the sizes are in style.css.
export const TITLE = 'New chat', ASK = 'What do you want to make?';
const ARROW = 'M12 20V5M5 12l7-7 7 7', PLUS = 'M12 4v16M4 12h16';

const el = (tag, className, ...children) => { const e = document.createElement(tag); e.className = className; e.append(...children); return e; };
const icon = (className, d) => {
  const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', className); p.setAttribute('d', d); s.append(p);
  return s;
};

// The whole text is always laid out, so typing never moves it.
export function createPrompt(root) {
  const chars = [], caret = el('span', 'caret', el('i', '')), send = el('div', 'send', icon('arrow', ARROW));
  send.dataset.testid = 'send';
  let end;
  const rows = LINES.map(line => {
    const letters = [...line].map(c => el('span', '', c));
    chars.push(...letters);
    end = el('span', 'end');
    return el('div', 'line', ...letters, end);
  });
  const win = el('div', 'window',
    el('div', 'bar', el('div', 'dots', el('i', ''), el('i', ''), el('i', '')), el('div', 'title', el('span', '', TITLE))),
    el('div', 'body', el('div', 'ask', el('span', '', ASK)), el('div', 'input', el('div', 'text', ...rows), el('div', 'tools', icon('plus', PLUS), send))));
  root.append(win);
  let last = '';
  // arriving: null while typing, or 0..1 as the empty page fades in on the monitor at the end of the loop.
  return (t, visible = true, arriving = null) => {
    const p = promptAt(t), here = arriving === null, typed = here ? p.typed : 0, press = here ? p.press : 0;
    const shown = visible ? (here ? 1 : arriving) : 0, gone = here ? 1 - p.opacity : 0, key = `${typed}|${p.caret}|${shown}|${press}|${gone}`;
    if (key === last) return;
    last = key;
    chars.forEach((c, i) => { c.style.visibility = i < typed ? 'inherit' : 'hidden'; });
    (chars[typed] ?? end).before(caret);
    caret.style.opacity = p.caret ? 1 : 0;
    send.style.transform = press ? `scale(${1 - 0.14 * press})` : '';
    send.style.filter = press ? `brightness(${1 - 0.28 * press})` : '';
    // On send the window falls back into the dark, together with the ink behind it.
    win.style.transform = gone ? `scale(${1 - 0.05 * gone})` : '';
    win.style.opacity = 1 - gone;
    root.style.backgroundColor = gone ? `rgb(7 6 13 / ${1 - gone})` : '';
    root.style.opacity = shown;
    root.style.visibility = shown > 0 && gone < 1 ? 'inherit' : 'hidden';
  };
}

// The same window, painted on a canvas for the 3D monitor from the layout the browser really gives it.
// Returns where the caret is, in page pixels, so the scene can blink it.
export function paintPrompt(g, root) {
  const o = root.getBoundingClientRect(), $ = s => root.querySelector(s);
  const rect = e => { const r = e.getBoundingClientRect(); return [r.left - o.left, r.top - o.top, r.width, r.height]; };
  const box = e => {
    const s = getComputedStyle(e), [x, y, w, h] = rect(e), b = parseFloat(s.borderTopWidth) || 0, r = Math.min(parseFloat(s.borderTopLeftRadius) || 0, w / 2);
    const round = s.borderTopLeftRadius.endsWith('%') ? w / 2 : r;
    g.beginPath(); g.roundRect(x, y, w, h, round); g.fillStyle = s.backgroundColor; g.fill();
    if (b) { g.beginPath(); g.roundRect(x + b / 2, y + b / 2, w - b, h - b, Math.max(round - b / 2, 0)); g.lineWidth = b; g.strokeStyle = s.borderTopColor; g.stroke(); }
  };
  const words = e => {
    const s = getComputedStyle(e), [x, y, w, h] = rect(e);
    if (!w) return;
    g.font = `600 ${s.fontSize} Inter`; g.letterSpacing = s.letterSpacing; g.fillStyle = s.color; g.textBaseline = 'alphabetic';
    const m = g.measureText(e.textContent);
    g.fillText(e.textContent, x, y + (h - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + m.fontBoundingBoxAscent);
  };
  const draw = (e, d) => {
    const [x, y, w] = rect(e), s = getComputedStyle(e);
    if (!w) return;
    g.save(); g.translate(x, y); g.scale(w / 24, w / 24); g.lineWidth = parseFloat(s.strokeWidth); g.strokeStyle = s.stroke; g.stroke(new Path2D(d)); g.restore();
  };
  g.fillStyle = getComputedStyle(root).backgroundColor; g.fillRect(-o.width * 4, -o.height * 4, o.width * 9, o.height * 9);
  box($('.window'));
  // The title bar sits inside the window's rounded border.
  const [bx, by, bw, bh] = rect($('.bar')), bar = getComputedStyle($('.bar')), line = parseFloat(bar.borderBottomWidth), r = parseFloat(getComputedStyle($('.window')).borderTopLeftRadius) - line;
  g.beginPath(); g.roundRect(bx, by, bw, bh, [r, r, 0, 0]); g.fillStyle = bar.backgroundColor; g.fill();
  g.fillStyle = bar.borderBottomColor; g.fillRect(bx, by + bh - line, bw, line);
  root.querySelectorAll('.dots i').forEach(box);
  words($('.title span')); words($('.ask span'));
  box($('.input')); draw($('.plus'), PLUS); box($('.send')); draw($('.arrow'), ARROW);
  return rect($('.caret i'));
}
