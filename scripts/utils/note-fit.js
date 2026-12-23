import { MODULE_ID, fontBoostOf } from "../config.js";
import { resolveInk, getActiveTheme } from "./helpers.js";
import { parseMarks, stripMarks, placeMarks } from "./marks.js";

/**
 * Notes sized to their text.
 *  - Sticky: width and height follow the text.
 *  - Photo: the picture keeps its size, the strip under it grows with a long caption.
 *  - Index card: the width is kept, the height follows the text.
 *
 * The size is stored on the document (shape.width/height), so pins, yarn, selection and
 * every client agree on it. It is computed by whichever client writes the document, in
 * the preCreate/preUpdate hooks (main.js). Flag `autoFit`: true once fitted, false once
 * resized by hand ("Fit note to text" in the note's dialog switches it back on), absent
 * on notes from before this existed — those are fitted the next time their text changes.
 */

const FIT_TYPES = ["sticky", "photo", "index"];

/** Flags that change how much room the text needs. */
const FIT_KEYS = ["type", "text", "font", "fontSize", "pinColor", "pinScale", "autoFit"];

/** Preferred width / height of a fitted sticky. */
const TARGET_RATIO = 1.35;

/** Smallest rendered text, as a share of the note's normal text size. */
const MIN_SHRINK = 0.5;

/** Width / height of the photo and index card art. */
const PHOTO_RATIO = 225 / 290;
const INDEX_RATIO = 600 / 400;

/** Bottom of the picture, as a share of the polaroid's height (see custom-drawing.js). */
const PHOTO_BOTTOM = 1 - 0.30246 / 2;

/** The part of the frame art that stretches, as shares of its height. */
const PHOTO_STRETCH = [0.865, 0.885];   // plain strip right under the picture
const INDEX_STRETCH = [0.2, 0.85];      // below the header line, above the corners

/** Whether a flag's change matters: any pin image takes the same room, only "none" differs. */
const fitValue = (key, value) => key === "pinColor" ? value === "none" : value;

const setting = key => game.settings.get(MODULE_ID, key);

export const canFit = flags => FIT_TYPES.includes(flags?.type);

const noteText = flags => stripMarks(flags.text) || " ";

/** Text size is tied to the note width in the settings, not to the size of this note. */
function textSize(flags) {
  const font = flags.font || setting("font");
  const [base, size] = flags.type === "photo" ? [setting("photoNoteWidth") || 225, setting("baseFontSize")]
    : flags.type === "index" ? [setting("indexNoteWidth") || 600, 9]
    : [setting("stickyNoteWidth") || 200, setting("baseFontSize")];
  return { font, fontSize: (base / 200) * (flags.fontSize || size) * fontBoostOf(font) };
}

function measure(flags, fontSize, wrapWidth, breakWords = true) {
  const style = new PIXI.TextStyle({
    fontFamily: textSize(flags).font,
    fontSize,
    fill: resolveInk(flags.textColor),
    wordWrap: true,
    wordWrapWidth: Math.max(wrapWidth, 10),
    breakWords,
    align: "center",
  });
  return { style, metrics: PIXI.TextMetrics.measureText(noteText(flags), style) };
}

/* -------------------------------------------- */
/*  Margins around the text                     */
/* -------------------------------------------- */

function stickyMargins(flags) {
  const k = (setting("stickyNoteWidth") || 200) / 200;
  // The top pin only exists with the yarn style, and can be turned off
  const hasPin = flags.pinColor !== "none" && setting("pinColor") !== "none"
    && setting("connectionLineStyle") !== "circuit";
  // The pin's centre is 23 units below the top edge and it is 40 units tall
  return { k, side: 14 * k, top: hasPin ? 25 + 20 * (flags.pinScale ?? 1) : 14 * k, bottom: 14 * k };
}

/** @param {number} height  Height of the polaroid without its extra strip */
function photoMargins(width, height, extended) {
  return {
    side: width * 0.08,
    top: height * (PHOTO_BOTTOM + 0.017),
    // A longer strip leaves the art at the bottom of the frame clear (sci-fi: a border)
    bottom: height * (extended ? getActiveTheme().photoInset ?? 0.031 : 0.031),
  };
}

function indexMargins(width) {
  const u = width / 600;
  return { side: 36 * u, top: Math.max(70 * u, 46), bottom: 36 * u };
}

/**
 * Height of the polaroid itself. Only a fitted photo has an extra strip below; any other
 * is stretched as a whole, as the module always did.
 */
export function photoFrameHeight(flags, width, height) {
  const natural = Math.round(width / PHOTO_RATIO);
  return flags.autoFit === true && height > natural + 1 ? natural : height;
}

/** How to stretch the frame art: its unstretched height, and the band that gives. */
export function frameSlices(flags, width, height) {
  return flags.type === "photo"
    ? { natural: photoFrameHeight(flags, width, height), band: PHOTO_STRETCH }
    : { natural: width / INDEX_RATIO, band: INDEX_STRETCH };
}

/* -------------------------------------------- */
/*  Size from text                              */
/* -------------------------------------------- */

/** The width that brings a sticky closest to TARGET_RATIO, trimmed to its longest line. */
function fitSticky(flags) {
  const { k, side, top, bottom } = stickyMargins(flags);
  const { fontSize } = textSize(flags);
  const minWidth = 100 * k;
  const maxWidth = 400 * k;

  let best = null;
  for (let width = minWidth; width <= maxWidth; width += 10 * k) {
    const { metrics } = measure(flags, fontSize, width - 2 * side, false);
    if (metrics.maxLineWidth > width - 2 * side) continue;   // a word wider than the note
    const score = Math.abs(Math.log(width / (top + metrics.height + bottom) / TARGET_RATIO));
    if (!best || score < best.score) best = { metrics, score };
  }
  // One word (an address, say) wider than the widest note: break it
  const metrics = best?.metrics ?? measure(flags, fontSize, maxWidth - 2 * side).metrics;

  // A little slack, so the lines still break in the same place on a client whose copy
  // of a system font is slightly wider
  const width = metrics.maxLineWidth * 1.03 + 2 * side;
  return {
    width: Math.ceil(Math.clamp(width, minWidth, maxWidth)),
    height: Math.ceil(top + metrics.height + bottom),
  };
}

function fitPhoto(flags, width) {
  const natural = Math.round(width / PHOTO_RATIO);
  const heightWith = extended => {
    const { side, top, bottom } = photoMargins(width, natural, extended);
    return top + measure(flags, textSize(flags).fontSize, width - 2 * side).metrics.height + bottom;
  };
  if (heightWith(false) <= natural + 1) return { width, height: natural };
  // Past twice the height, the caption shrinks instead
  return { width, height: Math.ceil(Math.clamp(heightWith(true), natural + 2, natural * 2)) };
}

function fitIndex(flags, width) {
  const { side, top, bottom } = indexMargins(width);
  const text = measure(flags, textSize(flags).fontSize, width - 2 * side).metrics.height;
  // A whole journal page can land on a card: past twice the width, the text shrinks instead
  return { width, height: Math.ceil(Math.clamp(top + text + bottom, width * 0.3, width * 2)) };
}

/**
 * The size a note needs to show all its text.
 * @param {object} flags  flags[MODULE_ID] of a sticky, photo or index note
 * @param {number} width  Its current width, which photos and index cards keep
 * @returns {{width: number, height: number}}
 */
export function fitNote(flags, width) {
  return flags.type === "photo" ? fitPhoto(flags, width)
    : flags.type === "index" ? fitIndex(flags, width)
    : fitSticky(flags);
}

/* -------------------------------------------- */
/*  Text in a note of a given size              */
/* -------------------------------------------- */

/**
 * Text, style and centre point to draw in a note. Text too long for the note (resized by
 * hand, or not fitted since the settings changed) gets smaller first, and is only cut
 * when it would become unreadable. Also where its circled words are, and its lines (the
 * first one's baseline and the distance between them), for ruled paper.
 */
export function layoutNote(flags, width, height) {
  let margins;
  if (flags.type === "photo") {
    const frame = photoFrameHeight(flags, width, height);
    margins = photoMargins(width, frame, frame < height);
  }
  else margins = flags.type === "index" ? indexMargins(width) : stickyMargins(flags);
  const { side, top, bottom } = margins;
  const room = Math.max(height - top - bottom, 10);

  const fullSize = textSize(flags).fontSize;
  let fontSize = fullSize;
  let fitted;
  while (true) {
    fitted = measure(flags, fontSize, width - 2 * side);
    if (fitted.metrics.height <= room + 2 || fontSize <= fullSize * MIN_SHRINK) break;
    fontSize = Math.max(fontSize * 0.93, fullSize * MIN_SHRINK);
  }

  let text = noteText(flags);
  const { style, metrics } = fitted;
  if (metrics.height > room + 2) {
    const lines = Math.max(Math.floor(room / metrics.lineHeight), 1);
    if (lines < metrics.lines.length) {
      text = `${metrics.lines.slice(0, lines).join("\n").trimEnd().slice(0, -1)}…`;
    }
  }
  const drawn = PIXI.TextMetrics.measureText(text, style);
  const x = width / 2, y = top + room / 2;
  const left = x - drawn.maxLineWidth / 2, first = y - drawn.height / 2;
  const { text: plain, marks } = parseMarks(flags.text);
  return {
    text, style, x, y,
    circles: placeMarks(plain, marks, drawn, style).map(c => ({ ...c, x: c.x + left, y: c.y + first })),
    lines: { first: first + drawn.fontProperties.ascent + style.fontSize * 0.14, step: drawn.lineHeight },
  };
}

/** Size, margins and type of a note with these flags, for writing on it (inline-editor.js). */
export function editLayout(flags, width, height) {
  const size = flags.autoFit === false ? { width, height } : fitNote(flags, width);
  let margins;
  if (flags.type === "photo") {
    const frame = photoFrameHeight(flags, size.width, size.height);
    margins = photoMargins(size.width, frame, frame < size.height);
  }
  else margins = flags.type === "index" ? indexMargins(size.width) : stickyMargins(flags);
  const { font, fontSize } = textSize(flags);
  const { lineHeight } = measure(flags, fontSize, size.width - 2 * margins.side).metrics;
  return { ...size, side: margins.side, top: margins.top, bottom: margins.bottom, font, fontSize, lineHeight };
}

/* -------------------------------------------- */
/*  Document changes                            */
/* -------------------------------------------- */

/** The geometry that fits an existing note, its pin staying where it is. */
export function fitUpdate(doc, flags = doc.flags[MODULE_ID], currentWidth = doc.shape.width) {
  const { width, height } = fitNote(flags, currentWidth);
  return { x: doc.x + Math.round((doc.shape.width - width) / 2), width, height };
}

/** preCreateDrawing: a note made with our tools starts at the size of its text. */
export function fitOnCreate(doc) {
  const flags = doc.flags[MODULE_ID];
  if (!canFit(flags) || flags.autoFit === false) return;
  const { x, width, height } = fitUpdate(doc);
  doc.updateSource({ x, shape: { width, height }, [`flags.${MODULE_ID}.autoFit`]: true });
}

/**
 * preUpdateDrawing: adds the new size to an update that changes a note's text, or notes
 * that the user has sized it by hand. `changes` may hold unchanged values.
 */
export function fitOnUpdate(doc, changes, options = {}) {
  if (options.isUndo || options.ibKeepSize) return;
  const current = doc.flags[MODULE_ID] ?? {};
  const changed = changes.flags?.[MODULE_ID] ?? {};
  const next = { ...current, ...changed };
  if (!canFit(next)) return;

  const newWidth = changes.shape?.width ?? doc.shape.width;
  const newHeight = changes.shape?.height ?? doc.shape.height;

  if (FIT_KEYS.some(key => key in changed && fitValue(key, changed[key]) !== fitValue(key, current[key]))) {
    if (next.autoFit === false) return;
    const { x, width, height } = fitUpdate(doc, next, newWidth);
    changes.x ??= x;
    changes.shape = { ...changes.shape, width, height };
    changed.autoFit = true;
    return;
  }

  if (newWidth === doc.shape.width && newHeight === doc.shape.height) return;
  const fit = fitNote(next, newWidth);
  const fits = Math.abs(newWidth - fit.width) <= 1 && Math.abs(newHeight - fit.height) <= 1;
  foundry.utils.setProperty(changes, `flags.${MODULE_ID}.autoFit`, fits);
}
