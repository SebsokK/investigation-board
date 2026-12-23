import { MODULE_ID } from "../config.js";
import { getActiveTheme, resolveTint, mediaModeOf } from "../utils/helpers.js";
import { collaborativeUpdate } from "../utils/socket-handler.js";
import { canFit } from "../utils/note-fit.js";
import { NotePreviewer } from "../apps/note-previewer.js";
import { VideoPlayer } from "../apps/video-player.js";
import { getBoardLayer, isBoardActive } from "./board.js";
import { beginConnectionFrom } from "./connection-manager.js";
import { canEditInline, circleWords, closeInline, editorRect } from "./inline-editor.js";

/**
 * The row of buttons above the selected note(s): what is used all the time. The rest is in
 * the note's menu ("…", or a right-click). Pins keep their own menu.
 */

const GAP = 12;
let bar = null;
let notes = [];

/** Large view of a note: the player for a video, the preview for any other. */
export function viewNote(doc) {
  const flags = doc.flags[MODULE_ID];
  const isVideo = flags.type === "media" && mediaModeOf(flags) === "video" && flags.videoPath;
  new (isVideo ? VideoPlayer : NotePreviewer)(doc).render(true);
}

/** Choose the picture of a photo or handout note. */
function pickPicture(doc) {
  const FilePicker = foundry.applications.apps.FilePicker.implementation;
  new FilePicker({
    type: "image",
    current: doc.flags[MODULE_ID].image ?? "",
    callback: path => collaborativeUpdate(doc.id, { [`flags.${MODULE_ID}.image`]: path }, doc.parent.id),
  }).render(true);
}

function button(icon, label, onClick, { active = false } = {}) {
  const el = document.createElement("button");
  el.type = "button";
  el.className = active ? "active" : "";
  el.innerHTML = `<i class="${icon}" inert></i>`;
  el.dataset.tooltip = "";
  el.dataset.tooltipDirection = "UP";
  el.setAttribute("aria-label", label);
  el.addEventListener("click", event => {
    event.preventDefault();
    game.tooltip.deactivate();
    onClick(event);
  });
  return el;
}

const separator = () => Object.assign(document.createElement("span"), { className: "ib-note-bar-separator" });

function build() {
  const single = notes.length === 1 ? notes[0] : null;
  const flagsOf = note => note.document.flags[MODULE_ID];
  const flags = single && flagsOf(single);
  bar.replaceChildren();

  if (notes.every(n => flagsOf(n).type === "sticky")) {
    const tints = notes.map(n => resolveTint(flagsOf(n).tint).toLowerCase());
    for (const [name, color] of Object.entries(getActiveTheme().stickyTints)) {
      const label = name.charAt(0).toUpperCase() + name.slice(1);
      const swatch = button("", label, () => {
        for (const n of notes) collaborativeUpdate(n.document.id, { [`flags.${MODULE_ID}.tint`]: color });
      }, { active: tints.every(t => t === color.toLowerCase()) });
      swatch.classList.add("ib-note-bar-swatch");
      swatch.style.setProperty("--swatch", color);
      bar.append(swatch);
    }
    bar.append(separator());
  }

  if (single) {
    const { type } = flags;
    if (canFit(flags) && canEditInline(flags)) {
      bar.append(button("fa-regular fa-circle ib-note-bar-ring", "Circle words", () => circleWords(single)));
    }
    if ((type === "photo" || type === "handout") && (game.user.isGM || game.user.can("FILES_BROWSE"))) {
      bar.append(button("fa-solid fa-image", "Change picture", () => pickPicture(single.document)));
    }
    if (flags.pinColor !== "none" && game.settings.get(MODULE_ID, "pinColor") !== "none") {
      bar.append(button("fa-solid fa-share-nodes", "Pull a yarn to another note", () => {
        closeInline();
        beginConnectionFrom(single);
      }));
    }
  }
  if (game.user.isGM) {
    const hidden = notes.every(n => n.document.hidden);
    bar.append(button(`fa-solid ${hidden ? "fa-eye-slash" : "fa-eye"}`, hidden ? "Reveal to players" : "Hide from players",
      () => canvas.scene.updateEmbeddedDocuments("Drawing", notes.map(n => ({ _id: n.document.id, hidden: !hidden }))),
      { active: hidden }));
  }
  if (single) {
    const isMedia = flags.type === "media";
    bar.append(
      button(isMedia ? "fa-solid fa-play" : "fa-solid fa-magnifying-glass-plus", isMedia ? "Play" : "View large", () => {
        closeInline();
        viewNote(single.document);
      }),
      button("fa-solid fa-ellipsis", "More", event => {
        closeInline();
        const { left, bottom } = event.currentTarget.getBoundingClientRect();
        single._showContextMenu({ nativeEvent: { clientX: left, clientY: bottom + 4 }, fromBar: true });
      }),
    );
  }
}

/** Bounds of the selected notes on screen. */
function screenBounds() {
  const editor = notes.length === 1 ? editorRect(notes[0]) : null;
  // Written on, a note can be larger than itself; a photo only has its caption covered
  let { left, right, top, bottom } = editor ?? { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
  for (const { document: { x, y, shape, rotation } } of notes) {
    const cos = Math.abs(Math.cos(Math.toRadians(rotation))), sin = Math.abs(Math.sin(Math.toRadians(rotation)));
    const w = (shape.width * cos + shape.height * sin) / 2, h = (shape.width * sin + shape.height * cos) / 2;
    const cx = x + shape.width / 2, cy = y + shape.height / 2;
    const a = canvas.clientCoordinatesFromCanvas({ x: cx - w, y: cy - h });
    const b = canvas.clientCoordinatesFromCanvas({ x: cx + w, y: cy + h });
    left = Math.min(left, a.x); top = Math.min(top, a.y);
    right = Math.max(right, b.x); bottom = Math.max(bottom, b.y);
  }
  return { left, right, top, bottom };
}

function place() {
  if (!bar) return;
  if (!isBoardActive() || notes.some(n => n.destroyed)) return refresh();
  const { left, right, top, bottom } = screenBounds();
  const away = right < 0 || left > window.innerWidth || bottom < 0 || top > window.innerHeight;
  const dragging = notes.some(n => n.mouseInteractionManager?.isDragging);
  const visibility = away || dragging ? "hidden" : "";
  if (bar.style.visibility !== visibility) bar.style.visibility = visibility;
  if (visibility) return;
  const { offsetWidth: width, offsetHeight: height } = bar;
  let y = top - height - GAP;
  if (y < 8) y = Math.min(bottom + GAP, window.innerHeight - height - 8);
  const x = Math.max(8, Math.min((left + right) / 2 - width / 2, window.innerWidth - width - 8));
  const transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  if (bar.style.transform !== transform) bar.style.transform = transform;
}

/** Show the bar for the current selection, or take it away. */
function refresh() {
  notes = isBoardActive() ? (getBoardLayer()?.controlled ?? []).filter(n => !n.destroyed) : [];
  if (!notes.length || notes.some(n => n.document.flags[MODULE_ID]?.type === "pin")) {
    canvas.app?.ticker?.remove(place);
    bar?.remove();
    bar = null;
    return;
  }
  if (!bar) {
    bar = document.createElement("div");
    bar.className = "ib-note-bar";
    bar.setAttribute("role", "toolbar");
    bar.setAttribute("aria-label", "Note");
    // Keeps the text field's focus and selection
    bar.addEventListener("mousedown", event => event.preventDefault());
    document.body.append(bar);
    canvas.app.ticker.add(place);
  }
  build();
  place();
}

export function registerNoteBar() {
  const update = foundry.utils.debounce(refresh, 20);    // selecting several fires once per note
  Hooks.on("controlDrawing", update);
  Hooks.on("activateBoardLayer", update);
  Hooks.on("deactivateBoardLayer", update);
  Hooks.on("updateDrawing", doc => { if (notes.some(n => n.document === doc)) update(); });
  Hooks.on("deleteDrawing", update);
  Hooks.on("canvasTearDown", () => { notes = []; bar?.remove(); canvas.app?.ticker?.remove(place); bar = null; });
}
