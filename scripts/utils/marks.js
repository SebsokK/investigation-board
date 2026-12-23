import { rng } from "../canvas/paper.js";

/**
 * Circled words: `((like this))` in a note's text is drawn without the parentheses, ringed
 * with a red marker. Sticky notes, photos and index cards.
 */

const MARK_RE = /\(\(([\s\S]+?)\)\)/g;

/** Text without its markup, and the [start, end) of each circled passage in it. */
export function parseMarks(raw) {
  const marks = [];
  let text = "", last = 0;
  for (const m of String(raw ?? "").matchAll(MARK_RE)) {
    text += raw.slice(last, m.index);
    marks.push([text.length, text.length + m[1].length]);
    text += m[1];
    last = m.index + m[0].length;
  }
  return { text: text + String(raw ?? "").slice(last), marks };
}

export const stripMarks = raw => parseMarks(raw).text;

/** The text as safe HTML, each circled passage in a span. */
export function markedHTML(raw) {
  const { text, marks } = parseMarks(raw);
  const escape = foundry.utils.escapeHTML;
  let html = "", last = 0;
  for (const [start, end] of marks) {
    html += `${escape(text.slice(last, start))}<span class="ib-circled">${escape(text.slice(start, end))}</span>`;
    last = end;
  }
  return html + escape(text.slice(last));
}

/** Put (or take away) the circle around the selection of a text field. */
export function toggleMark(textarea) {
  const { value } = textarea;
  let { selectionStart: start, selectionEnd: end } = textarea;
  if (start === end) {            // no selection: the word under the caret
    while (start > 0 && /[^\s()]/.test(value[start - 1])) start--;
    while (end < value.length && /[^\s()]/.test(value[end])) end++;
  }
  while (start < end && /\s/.test(value[start])) start++;
  while (end > start && /\s/.test(value[end - 1])) end--;
  if (start === end) return false;

  const picked = value.slice(start, end);
  let from = start, to = end, next;
  if (value.slice(start - 2, start) === "((" && value.slice(end, end + 2) === "))") {
    [from, to, next] = [start - 2, end + 2, picked];
  }
  else if (stripMarks(picked) !== picked) next = stripMarks(picked);
  else next = `((${picked}))`;

  textarea.setRangeText(next, from, to, "select");
  textarea.focus();
  textarea.dispatchEvent(new Event("input", { bubbles: true }));
  return true;
}

/* -------------------------------------------- */
/*  Placing the circles                         */
/* -------------------------------------------- */

let measureCtx = null;

/**
 * Where the circles go, from the text as PIXI wrapped it.
 * @param {string} text                  The text without markup
 * @param {[number, number][]} marks     From parseMarks()
 * @param {PIXI.TextMetrics} metrics     Of the text as drawn (it may have been cut)
 * @param {PIXI.TextStyle} style
 * @returns {{x, y, width, height}[]}    Centred boxes, from the top left of the text
 */
export function placeMarks(text, marks, metrics, style) {
  if (!marks.length) return [];
  measureCtx ??= document.createElement("canvas").getContext("2d");
  measureCtx.font = style.toFontString();
  const widthOf = s => measureCtx.measureText(s).width;
  const fontSize = style.fontSize;

  const boxes = [];
  let at = 0;     // position in `text`; wrapping only drops or adds white space
  metrics.lines.forEach((line, row) => {
    const source = [];
    for (const [i, c] of [...line].entries()) {
      if (/\s/.test(c)) continue;
      const found = text.indexOf(c, at);
      if (found < 0) break;       // the "…" of a cut text
      source.push([i, found]);
      at = found + c.length;
    }
    for (const [start, end] of marks) {
      const inside = source.filter(([, pos]) => pos >= start && pos < end);
      if (!inside.length) continue;
      const chars = [...line];
      const before = widthOf(chars.slice(0, inside[0][0]).join(""));
      const width = widthOf(chars.slice(inside[0][0], inside.at(-1)[0] + 1).join(""));
      boxes.push({
        x: (metrics.maxLineWidth - metrics.lineWidths[row]) / 2 + before + width / 2,
        y: row * metrics.lineHeight + metrics.fontProperties.ascent - fontSize * 0.3,
        width: width + fontSize * 0.9,
        height: Math.min(fontSize * 1.75, metrics.lineHeight * 1.12),     // clear of the next line
      });
    }
  });
  return boxes;
}

/**
 * Draw the circles as a marker would: one stroke, not quite closed, overshooting.
 * @param {PIXI.Graphics} graphics
 * @param {{x, y, width, height}[]} boxes
 * @param {object} options
 * @param {number|string} options.color
 * @param {number} options.width      Of the stroke
 * @param {number} options.seed
 * @param {number} [options.progress] How much of it is drawn, 0 to 1
 */
export function drawMarks(graphics, boxes, { color, width, seed, progress = 1 }) {
  const random = rng(seed);
  graphics.clear();
  boxes.forEach((box, i) => {
    const start = -2.5 + random() * 0.5, turn = Math.PI * 2 + 0.45 + random() * 0.35;
    const lean = (random() - 0.5) * 0.1, wobble = random() * 6;
    const share = Math.max(0, Math.min(1, progress * boxes.length - i));   // one after the other
    if (!share) return;
    // Around a long passage the ring is squarer, or it would cut through its ends
    const square = Math.max(0.68, Math.min(1, 2.3 * box.height / box.width));
    const bend = v => Math.sign(v) * Math.abs(v) ** square;
    const steps = 72, points = [];
    for (let s = 0; s <= steps * share; s++) {
      const t = s / steps, a = start + turn * t;
      const r = 0.94 + t * 0.11 + Math.sin(a * 2 + wobble) * 0.025;     // spirals outwards
      const x = bend(Math.cos(a)) * box.width / 2 * r, y = bend(Math.sin(a)) * box.height / 2 * r;
      points.push([box.x + x, box.y + y + x * lean]);
    }
    for (const [w, alpha] of [[width * 1.7, 0.22], [width, 0.88]]) {
      graphics.lineStyle({ width: w, color, alpha, cap: PIXI.LINE_CAP.ROUND, join: PIXI.LINE_JOIN.ROUND });
      points.forEach(([x, y], n) => n ? graphics.lineTo(x, y) : graphics.moveTo(x, y));
    }
  });
}
