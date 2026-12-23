import { MODULE_ID, NOTE_TYPE_LABELS, fontBoostOf } from "../config.js";
import { editLayout } from "../utils/note-fit.js";
import { getActiveTheme, resolveInk, resolveTint, resolvePinImage } from "../utils/helpers.js";
import { playerListText, mergeHiddenLines, pruneDone } from "../utils/list-note.js";
import { collaborativeUpdate, collaborativeDelete } from "../utils/socket-handler.js";
import { toggleMark } from "../utils/marks.js";
import { boardNotes, getBoardLayer } from "./board.js";

/**
 * Writing directly on a note: a sheet of the note's paper with a text field, laid over it
 * until the user clicks elsewhere. Never smaller than readable, whatever the zoom.
 */

const EDITABLE = ["sticky", "photo", "index", "list"];
const MIN_FONT_PX = 16;

/** The open editor, if any. */
let current = null;

export const canEditInline = flags => EDITABLE.includes(flags?.type) && !!getActiveTheme().paper;

export const editedNote = () => current?.note ?? null;

/** Yarn to or from a note. */
export function hasYarn(doc) {
  return !!doc.flags[MODULE_ID]?.connections?.length
    || boardNotes().some(n => n.document.flags[MODULE_ID]?.connections?.some(c => c.targetId === doc.id));
}

/** Run once the mouse button is up: a click that ends later would take the focus away. */
export function afterClick(callback) {
  let done = false;
  const run = () => {
    if (done) return;
    done = true;
    window.removeEventListener("pointerup", run, true);
    setTimeout(callback, 0);
  };
  window.addEventListener("pointerup", run, true);
  setTimeout(run, 300);
}

/** Put a circle around the selected words, opening the note first if needed. */
export function circleWords(note) {
  if (current?.note !== note) {
    editInline(note);
    ui.notifications.info("Select the words to circle, then click the circle again.");
  }
  else if (!toggleMark(current.field)) ui.notifications.info("Select the words to circle first.");
}

/**
 * @param {CustomDrawing} note
 * @param {object} [options]
 * @param {boolean} [options.isNew]  Just created: thrown away again if nothing is written
 */
export function editInline(note, { isNew = false } = {}) {
  if (current?.note === note) return current.field.focus();
  closeInline();
  if (!note || note.destroyed || !canEditInline(note.document.flags[MODULE_ID])) return;

  const doc = note.document;
  const flags = doc.flags[MODULE_ID];
  const isList = flags.type === "list";
  const box = document.createElement("div");
  box.className = `ib-inline ib-inline-${flags.type}`;

  let title = null;
  if (isList) {
    title = document.createElement("input");
    title.type = "text";
    title.placeholder = "Title";
    title.value = flags.title ?? "";
    title.addEventListener("keydown", event => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      field.focus();
    });
    box.append(title);
  }
  const field = document.createElement("textarea");
  field.spellcheck = false;
  field.placeholder = isList ? "One item per line" : flags.type === "photo" ? "Caption" : "Write here";
  field.setAttribute("aria-label", NOTE_TYPE_LABELS[flags.type]);
  field.value = isList && !game.user.isGM ? playerListText(flags.text) : (flags.text ?? "");
  box.append(field);

  if (flags.type !== "photo" && note.pinSprite && !note.pinSprite.destroyed && flags.pinColor && flags.pinColor !== "none") {
    const pin = document.createElement("img");
    pin.className = "ib-inline-pin";
    pin.src = resolvePinImage(flags.pinColor);
    pin.alt = "";
    box.append(pin);
  }

  const editor = current = { note, doc, box, field, title, isNew, before: [field.value, title?.value], layout: null };

  box.addEventListener("keydown", event => {
    event.stopPropagation();     // no Foundry shortcuts while writing
    if (event.key === "Escape" || (event.key === "Enter" && (event.ctrlKey || event.metaKey))) {
      event.preventDefault();
      closeInline();
    }
  });
  box.addEventListener("input", () => arrange(editor));
  // Switching to another window keeps the editor open
  box.addEventListener("focusout", event => {
    if (current !== editor || !document.hasFocus() || box.contains(event.relatedTarget)) return;
    closeInline();
  });
  document.addEventListener("pointerdown", onPointerDown, true);

  // The note hangs straight while it is written on, and its paper is the editor's
  note._ibEditing = true;
  note._placeShape();
  if (flags.type !== "photo") note.shape.renderable = false;

  document.body.append(box);
  arrange(editor);
  canvas.app.ticker.add(follow);
  field.focus();
  if (isNew) field.select();
  else field.setSelectionRange(field.value.length, field.value.length);
}

function onPointerDown(event) {
  if (!current || current.box.contains(event.target) || event.target.closest?.(".ib-note-bar")) return;
  closeInline();
}

/** Close the editor and keep what was written. */
export function closeInline() {
  if (!current) return;
  const { note, doc, box, field, title, isNew, before } = current;
  current = null;
  document.removeEventListener("pointerdown", onPointerDown, true);
  canvas.app?.ticker?.remove(follow);
  box.remove();
  note._ibEditing = false;
  if (!note.destroyed && note.shape && !note.shape.destroyed) {
    note.shape.renderable = true;
    note._placeShape();
  }
  if (!doc.parent?.drawings.has(doc.id)) return;

  const flags = doc.flags[MODULE_ID];
  let text = field.value.trimEnd();
  if (isNew && !text.trim() && ["sticky", "index"].includes(flags.type) && !hasYarn(doc)) {
    return collaborativeDelete(doc.id, doc.parent.id);
  }
  const updates = {};
  if (field.value !== before[0]) {
    if (flags.type === "list") {
      if (!game.user.isGM) text = mergeHiddenLines(flags.text, text);
      Object.assign(updates, pruneDone(flags, text));
    }
    updates[`flags.${MODULE_ID}.text`] = text;
  }
  if (title && title.value !== before[1]) {
    updates[`flags.${MODULE_ID}.title`] = title.value;
    updates.name = title.value.trim() || NOTE_TYPE_LABELS.list;
  }
  if (!foundry.utils.isEmpty(updates)) return collaborativeUpdate(doc.id, updates, doc.parent.id);
}

/** Colours, margins and size, in world units: the size the note will have. */
function arrange(editor) {
  const { doc, box, field, title } = editor;
  const flags = { ...doc.flags[MODULE_ID], text: field.value };
  const { type } = flags;
  const paper = getActiveTheme().paper;
  const style = box.style;
  style.background = type === "sticky" ? resolveTint(flags.tint) : (paper[type] ?? paper.index);
  style.color = resolveInk(flags.textColor);

  let layout;
  if (type === "list") {
    const { width, height } = doc.shape;
    const font = flags.font || game.settings.get(MODULE_ID, "font");
    const refWidth = game.settings.get(MODULE_ID, "indexNoteWidth") || 600;
    const fontSize = (refWidth / 200) * (flags.fontSize || 9) * fontBoostOf(font);
    layout = { width, height, side: width * 0.06, top: Math.max(55, height * 0.075), bottom: height * 0.06,
      font, fontSize, lineHeight: fontSize * 1.45 };
    title.style.fontSize = `${fontSize * 1.35}px`;
    title.style.height = `${fontSize * 2}px`;
  }
  else {
    layout = editLayout(flags, doc.shape.width, doc.shape.height);
    if (type === "sticky") layout.width = Math.max(layout.width, 150);
  }
  // On a photo, only the strip under the picture
  layout.offset = type === "photo" ? layout.top - 2 : 0;
  editor.layout = layout;

  Object.assign(style, {
    width: `${layout.width}px`,
    minHeight: `${layout.height - layout.offset}px`,
    padding: `${layout.top - layout.offset}px ${layout.side}px ${layout.bottom}px`,
    fontFamily: `"${layout.font}"`,
    fontSize: `${layout.fontSize}px`,
    lineHeight: `${layout.lineHeight}px`,
  });
  if (type === "list") field.style.height = `${layout.height - layout.top - layout.bottom - layout.fontSize * 2}px`;
  else {
    field.style.height = "0px";
    field.style.height = `${Math.max(field.scrollHeight, layout.lineHeight)}px`;
  }
  follow();
}

/** Stay on the note while the view moves. */
function follow() {
  if (!current) return;
  const { note, doc, box, layout } = current;
  if (note.destroyed || !layout) return closeInline();
  const { x, y, shape } = doc;
  const at = canvas.clientCoordinatesFromCanvas({ x: x + shape.width / 2, y: y + layout.offset });
  const height = box.offsetHeight;
  const scale = Math.min(
    Math.max(canvas.stage.scale.x, MIN_FONT_PX / layout.fontSize),
    (window.innerHeight - 90) / height, (window.innerWidth - 16) / layout.width);
  const left = Math.max(8, Math.min(at.x - layout.width * scale / 2, window.innerWidth - layout.width * scale - 8));
  const top = Math.max(60, Math.min(at.y, window.innerHeight - height * scale - 8));
  const transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px) scale(${scale.toFixed(4)})`;
  if (box.style.transform !== transform) box.style.transform = transform;
}

/** Where the editor is on screen, for the note bar. */
export function editorRect(note) {
  return current?.note === note ? current.box.getBoundingClientRect() : null;
}

export function registerInlineEditor() {
  Hooks.on("updateDrawing", doc => { if (current?.doc === doc) arrange(current); });
  Hooks.on("deleteDrawing", doc => { if (current?.doc === doc) closeInline(); });
  Hooks.on("canvasTearDown", closeInline);
}

/** A note just made by this user: select it and write on it. */
export function startNewNote(doc) {
  const note = getBoardLayer()?.get(doc.id);
  if (!note) return;
  afterClick(() => {
    if (note.destroyed) return;
    note.control({ releaseOthers: true });
    editInline(note, { isNew: true });
  });
}
