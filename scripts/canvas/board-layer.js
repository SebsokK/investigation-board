import { MODULE_ID } from "../config.js";
import { BOARD_LAYER, getBoardLayer, noteAt } from "./board.js";
import { isInConnectionMode, resetPinConnectionState, clearConnectionNumbers, requestGlobalRedraw } from "./connection-manager.js";
import { collaborativeCreateMany, collaborativeDelete } from "../utils/socket-handler.js";
import { createNote, getNoteDimensions, openNoteFilePicker } from "../utils/creation-utils.js";
import { popupMenu } from "../utils/popup-menu.js";
import { finishWriting } from "./note-writer.js";
import { BatchEditDialog } from "../apps/batch-edit-dialog.js";
import { CaseFiles } from "../apps/case-files.js";

const DrawingsLayer = foundry.canvas.layers.DrawingsLayer;
const MouseInteractionManager = foundry.canvas.interaction.MouseInteractionManager;

/** Is this Drawing document (or source data) an Investigation Board note? */
export function isNoteDocument(doc) {
  return !!doc?.flags?.[MODULE_ID]?.type;
}

const canBrowse = () => game.user.isGM || game.user.can("FILES_BROWSE");

/** A photo starts with its picture; its caption is then written on it. */
function createPhoto() {
  if (!canBrowse()) return createNote("photo");
  const FilePicker = foundry.applications.apps.FilePicker.implementation;
  new FilePicker({ type: "image", callback: image => createNote("photo", { image }) }).render(true);
}

/** A menu beside a button of the toolbar. */
function openToolMenu(name, event, items) {
  const tool = event?.target?.closest?.("button") ?? document.querySelector(`#scene-controls [data-tool="${name}"]`);
  const { right = 100, top = 100 } = tool?.getBoundingClientRect() ?? {};
  popupMenu({ x: right + 6, y: top }, items);
}

/** Can this user write the note directly (no GM socket round-trip)? */
function canWriteDirectly(doc) {
  return game.user.isGM || doc.testUserPermission(game.user, "OWNER");
}

/**
 * The Investigation Board's own canvas layer (`canvas.investigation`) and toolbar group.
 * Notes are still Drawing documents: CONFIG.Drawing.documentClass sends them here
 * (see registerBoardLayer), and the Drawings layer skips them. Extending DrawingsLayer
 * keeps documentName "Drawing", rotation, the shape controls and drag previews.
 */
export class BoardLayer extends DrawingsLayer {

  /** @override */
  static get layerOptions() {
    return foundry.utils.mergeObject(super.layerOptions, {
      name: BOARD_LAYER,
      zIndex: 510   // just above drawings; only matters for hit-testing while active
    });
  }

  /** No drawing palette: notes aren't styled with the core drawing defaults. */
  static paletteClass = null;

  /** @override */
  get hookName() {
    return "BoardLayer";
  }

  /** Right-click opens the note's own menu, never the Drawing HUD. */
  get hud() {
    return null;
  }

  /** Only notes. */
  * viewedDocuments() {
    for (const doc of super.viewedDocuments()) {
      if (isNoteDocument(doc)) yield doc;
    }
  }

  /* -------------------------------------------- */
  /*  Toolbar                                     */
  /* -------------------------------------------- */

  /**
   * The only selectable tool is named "select": core starts box-select for a left-drag
   * with that tool, while any other selectable tool would start drawing a core shape.
   * Every other tool is a button.
   * @override
   */
  static prepareSceneControls() {
    const button = (order, title, icon, onChange, extra = {}) => ({ order, title, icon, onChange, button: true, ...extra });
    const tools = {
      select: {
        name: "select",
        order: 1,
        title: "Select Notes",
        icon: "fa-solid fa-expand",
        interaction: true,
        control: true
      },
      createStickyNote: button(2, "Sticky Note (or double-click the board)", "fas fa-sticky-note", () => createNote("sticky")),
      createPhotoNote: button(3, "Photo", "fa-solid fa-camera-polaroid", createPhoto),
      createCard: button(4, "Index Card or List", "fa-solid fa-list-check", event => openToolMenu("createCard", event, [
        { label: "Index Card", icon: "fa-regular fa-subtitles", onClick: () => createNote("index") },
        { label: "List", icon: "fa-solid fa-list-check", onClick: () => createNote("list") },
      ])),
      moreNotes: button(5, "More", "fa-solid fa-ellipsis", event => openToolMenu("moreNotes", event, [
        { label: "Handout", icon: "fas fa-file-image", onClick: () => createNote("handout") },
        { label: "Audio", icon: "fas fa-cassette-tape", onClick: () => createNote("media") },
        { label: "Video", icon: "fas fa-film", onClick: () => createNote("media", { mediaMode: "video" }) },
        { label: "Pin", icon: "fas fa-thumbtack", onClick: () => createNote("pin") },
        // Browsing needs FILES_BROWSE; without it the picker can't list anything.
        ...(canBrowse() ? [{ label: "Notes from Files", icon: "fa-solid fa-folder-open", onClick: () => openNoteFilePicker() }] : []),
        { label: "Batch Edit Notes", icon: "fas fa-layer-group", onClick: () => new BatchEditDialog().render(true), separator: true },
      ])),
      caseFiles: button(6, "Case Files", "fa-solid fa-box-archive", () => CaseFiles.open(), { visible: game.user.isGM })
    };
    for (const [name, tool] of Object.entries(tools)) tool.name = name;

    return {
      name: BOARD_LAYER,
      order: 3.5,   // right after Drawings
      title: "Investigation Board",
      layer: BOARD_LAYER,
      icon: "fa-solid fa-magnifying-glass",
      onChange: (event, active) => {
        if (active) getBoardLayer()?.activate();
      },
      onToolChange: (_event, tool, active) => {
        const layer = getBoardLayer();
        layer?.setAllRenderFlags({ refreshState: true });
        if (active && !tool.control) layer?.releaseAll();
      },
      tools,
      activeTool: "select"
    };
  }

  /* -------------------------------------------- */
  /*  Activation                                  */
  /* -------------------------------------------- */

  /** @override */
  _activate() {
    super._activate();
    document.body.classList.add("investigation-board-mode");
    requestGlobalRedraw();
  }

  /** @override */
  _deactivate() {
    finishWriting();
    super._deactivate();
    resetPinConnectionState();
    clearConnectionNumbers();
    document.body.classList.remove("investigation-board-mode");
  }

  /** A click on the bare board deselects, whatever core's "Left-Click to Release" setting. */
  _onClickLeft(event) {
    super._onClickLeft(event);
    if (game.activeTool === "select" && !event.shiftKey && !this.hover && !isInConnectionMode()) this.releaseAll();
  }

  /**
   * Double-click on the bare board: a sticky note pinned there, ready to write on
   * (note-writer.js). A double-click on a note is handled by the note.
   * @override
   */
  _onClickLeft2(event) {
    if (game.activeTool !== "select" || isInConnectionMode()) return super._onClickLeft2(event);
    const { x, y } = event.interactionData.origin;
    // Locked notes let clicks through to the board
    if (noteAt({ x, y })) return;
    if (game.paused && !game.user.isGM) {
      ui.notifications.warn("GAME.PausedWarning", { localize: true });
      return;
    }
    createNote("sticky", {
      x: Math.round(x - getNoteDimensions("sticky").width / 2),
      y: Math.round(y - 23),      // where the pin is (see CustomDrawing#_getPinPosition)
      write: true
    });
  }

  /** There is no "clear" tool; deleting every note at once isn't offered. */
  async deleteAll() {
    return [];
  }

  /* -------------------------------------------- */
  /*  Delete key                                  */
  /* -------------------------------------------- */

  /**
   * Any selected, unlocked note is deleted, for every user, the same as the
   * right-click Delete (core would only delete the user's own notes).
   * @override
   */
  _onDeleteKey(event) {
    const objects = this.controlled;
    if (!objects.length) return false;
    if (game.paused && !game.user.isGM) {
      ui.notifications.warn("GAME.PausedWarning", { localize: true });
      return true;
    }
    const DRAG = MouseInteractionManager.INTERACTION_STATES.DRAG;
    const docs = objects
      .filter(o => o.interactionState !== DRAG && !o.document.locked)
      .map(o => o.document);
    if (!docs.length) return true;
    if (this.hover && docs.includes(this.hover.document)) this.hover = null;

    // One operation (one undo step) for what this user may delete directly; the rest
    // goes through the GM, note by note.
    const direct = docs.filter(canWriteDirectly).map(d => d.id);
    if (direct.length) canvas.scene.deleteEmbeddedDocuments("Drawing", direct, { ibDelete: true });
    for (const doc of docs) {
      if (!canWriteDirectly(doc)) collaborativeDelete(doc.id);
    }
    return true;
  }

  /* -------------------------------------------- */
  /*  Copy / cut / paste                          */
  /* -------------------------------------------- */

  /** Everyone may copy any note (core: drawing owners with DRAWING_CREATE only). */
  _getCopyableObjects(options) {
    return this.controlled;
  }

  /** Cut would delete the originals directly; players get a copy instead. */
  copyObjects({ cut = false } = {}) {
    return super.copyObjects({ cut: cut && game.user.isGM });
  }

  /**
   * Copies are created through collaborativeCreateMany, so players without
   * DRAWING_CREATE can paste (the GM's client creates them). The GM's cut keeps core's
   * behaviour (move in place, or across scenes keeping ids).
   * @override
   */
  async pasteObjects(position, { hidden = false, snap = true } = {}) {
    const { objects, cut } = this.clipboard;
    if (cut) return super.pasteObjects(position, { hidden, snap });
    if (!objects.length) return [];
    if (game.paused && !game.user.isGM) {
      ui.notifications.warn("GAME.PausedWarning", { localize: true });
      return [];
    }

    const origin = this.constructor.placeableClass._getCopiedObjectsOrigin(objects);
    const offset = { x: position.x - origin.x, y: position.y - origin.y };
    const data = objects.map(object => {
      const d = object._pasteObject(offset, { hidden, snap, cut: false });
      const copy = object.document.clone(d, { parent: canvas.scene, discardInvalidEmbedded: true }).toObject();
      delete copy._id;
      if (object.scene !== canvas.scene) delete copy.levels;   // onto the level being viewed
      // A copy starts unconnected (its targets are the originals' targets).
      if (copy.flags?.[MODULE_ID]) copy.flags[MODULE_ID].connections = [];
      return copy;
    });

    if (!Hooks.call("pasteDrawing", objects, data, { cut: false })) return [];

    const pasted = await collaborativeCreateMany(data, { skipAutoOpen: true });
    if (pasted?.length) {
      ui.notifications.info("CONTROLS.PastedObjects", { format: {
        count: pasted.length, type: _loc(getDocumentClass("Drawing").metadata.label) } });
    }
    return pasted ?? [];
  }

  /* -------------------------------------------- */
  /*  Undo                                        */
  /* -------------------------------------------- */

  // History is filed on canvas.drawings by core; the Drawings layer subclass below
  // forwards note events here. Undo then has to work for players without DRAWING_CREATE.

  /** @override */
  async _onUndoCreate(event) {
    const docs = event.data.map(d => canvas.scene.drawings.get(d._id)).filter(Boolean);
    const direct = docs.filter(canWriteDirectly).map(d => d.id);
    const deleted = direct.length
      ? await canvas.scene.deleteEmbeddedDocuments("Drawing", direct, { isUndo: true, ibDelete: true })
      : [];
    for (const doc of docs) {
      if (!canWriteDirectly(doc)) collaborativeDelete(doc.id, null, { isUndo: true });
    }
    return deleted;
  }

  /** @override */
  async _onUndoDelete(event) {
    return collaborativeCreateMany(event.data, { isUndo: true, keepId: true, skipAutoOpen: true });
  }
}

/**
 * The Drawings layer without notes. Its history still receives every Drawing event
 * (core files them under canvas.drawings), so note events are moved to the board
 * layer: Ctrl+Z on Drawings never touches a note, Ctrl+Z on the board undoes notes.
 * @param {typeof DrawingsLayer} Base  The configured Drawings layer class (a system's own is kept).
 */
function makeDrawingsLayer(Base) {
  return class DrawingsLayerWithoutNotes extends Base {
    * viewedDocuments() {
      for (const doc of super.viewedDocuments()) {
        if (!isNoteDocument(doc)) yield doc;
      }
    }

    storeHistory(type, data, options = {}) {
      // Create events carry only ids, and the new documents aren't in the collection
      // yet: file the event as usual, then move the notes out once they exist (they
      // are created synchronously after this call, before any microtask runs).
      if (type === "create") {
        super.storeHistory(type, data, options);
        const entry = this.history.at(-1);
        if (entry?.type === "create" && entry.data === data) {
          queueMicrotask(() => this.#moveCreatedNotes(entry, options));
        }
        return;
      }

      // Update events: the documents still hold their old data; delete events carry it.
      const scene = canvas.scene;
      const isNote = d => isNoteDocument(type === "delete" ? d : scene?.drawings.get(d._id));
      const notes = data.filter(isNote);
      const others = data.filter(d => !isNote(d));
      if (others.length) super.storeHistory(type, others, options);
      if (notes.length && !options?.ibSocket) getBoardLayer()?.storeHistory(type, notes, options);
    }

    #moveCreatedNotes(entry, options) {
      const scene = canvas.scene;
      const notes = entry.data.filter(d => isNoteDocument(scene?.drawings.get(d._id)));
      if (!notes.length) return;
      entry.data = entry.data.filter(d => !notes.includes(d));
      if (!entry.data.length) {
        const i = this.history.indexOf(entry);
        if (i >= 0) this.history.splice(i, 1);
      }
      // Notes the GM created for a player (socket) aren't the GM's to undo.
      if (!options?.ibSocket) getBoardLayer()?.storeHistory("create", notes, options);
    }
  };
}

/**
 * The Placeables sidebar's Drawing tab, split by layer. The sidebar builds one tab per
 * layer from the layer's document type, so the Drawings tab and the Investigation Board
 * tab are both this class, both reading `canvas.drawings` and listing every drawing.
 * Here the board's tab lists only notes and works on the board layer (selection, Hide/Show
 * and Lock on the selected notes), and the Drawings tab lists no notes.
 * @param {typeof foundry.applications.sidebar.tabs.DrawingTab} Base  The configured tab class.
 */
function makeDrawingTab(Base) {
  return class DrawingTabByLayer extends Base {
    /** @inheritDoc */
    _initializeApplicationOptions(options) {
      const appOptions = super._initializeApplicationOptions(options);
      // The directory creates the tab for the layer it has selected at that moment.
      if (options.directory?.tabGroups?.sheet === BOARD_LAYER) {
        appOptions.ibBoard = true;
        // Core would give both tabs the id "drawings-tab".
        appOptions.uniqueId = `${BOARD_LAYER}-tab${options.directory.isPopout ? "-popout" : ""}`;
        appOptions.classes.push(`${BOARD_LAYER}-tab`);
      }
      return appOptions;
    }

    /** Lists the board's notes (true) or the other drawings (false). */
    get isBoardTab() {
      return this.options.ibBoard === true;
    }

    /** @override */
    get layer() {
      return this.isBoardTab ? getBoardLayer() : super.layer;
    }

    /** @inheritDoc */
    async _prepareDirectoryContext(context, options) {
      context = await super._prepareDirectoryContext(context, options);
      const board = this.isBoardTab;
      const keep = entry => isNoteDocument(canvas.scene?.drawings.get(entry.id)) === board;
      context.entries = context.entries.filter(keep);
      context.groups = context.groups
        .map(group => ({ ...group, entries: group.entries.filter(keep) }))
        .filter(group => group.entries.length);
      return context;
    }

    /**
     * A note that isn't selected would be refused by the bulk-deletion guard
     * (preDeleteDrawing); deleting it from its own row is deliberate.
     * @inheritDoc
     */
    async _onDeleteEntry(event, target) {
      const doc = this._getPlaceableFromElement(target);
      if (!this.isBoardTab || !doc || doc.object?.controlled) return super._onDeleteEntry(event, target);
      return doc.deleteDialog({}, { ibDelete: true });
    }
  };
}

/**
 * Put notes on their own layer. Called in `init`, before any document or layer exists.
 * Both classes extend whatever is configured at that moment.
 */
export function registerBoardLayer() {
  CONFIG.Canvas.layers[BOARD_LAYER] = { layerClass: BoardLayer, group: "interface" };
  CONFIG.Canvas.layers.drawings.layerClass = makeDrawingsLayer(CONFIG.Canvas.layers.drawings.layerClass);
  // Core's cut & paste keeps the old scene's levels: in another scene, notes go on the viewed one
  Hooks.on("pasteDrawing", (objects, data, { cut } = {}) => {
    if (!cut || objects[0]?.scene === canvas.scene) return;
    const levels = canvas.level && canvas.scene.levels?.size > 1 ? [canvas.level.id] : [];
    for (const d of data) if (d.flags?.[MODULE_ID]?.type) d.levels = [...levels];
  });
  const sidebar = CONFIG.Drawing.sidebar;
  if (sidebar?.applicationClass) sidebar.applicationClass = makeDrawingTab(sidebar.applicationClass);

  const BaseDocument = CONFIG.Drawing.documentClass;
  CONFIG.Drawing.documentClass = class BoardDrawingDocument extends BaseDocument {
    /** Notes live on the board layer; every other drawing where core puts it. */
    get layer() {
      if (isNoteDocument(this)) return getBoardLayer() ?? super.layer;
      return super.layer;
    }
  };
}
