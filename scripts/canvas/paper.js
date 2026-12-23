/**
 * Paper for sticky notes, polaroids and index cards: drawn on a 2D canvas (outline with
 * lifted corners, texture, stains, shadow) and used as a plain texture. Nothing is
 * filtered live, so a board full of notes costs no more than a board full of images.
 *
 * Everything random comes from a seed derived from the note's id: every client draws the
 * same sheet, and it doesn't change from one refresh to the next.
 */

/** Finishes offered in the note's dialog. "auto" picks one from the note's seed. */
export const PAPER_FINISHES = {
  auto: "Auto",
  plain: "Plain",
  crumpled: "Crumpled",
  stained: "Coffee stain",
  torn: "Torn",
  ruled: "Ruled",
};

/** How often "auto" picks each finish, per note type (weights). */
const AUTO_FINISHES = {
  sticky: { plain: 10, crumpled: 5, stained: 2, torn: 3 },
  photo: { plain: 8, crumpled: 1, stained: 1 },
  index: { ruled: 8, stained: 2 },
};

/** Room around the sheet in its two textures (note units). */
const PAD = 4;
const SHADOW_PAD = 28;

/** Sheets kept ready. Dropping one only frees it once no note shows it any more. */
const CACHE_SIZE = 120;
const cache = new Map();

/** A blurred shadow needs few pixels. */
const SHADOW_SCALE = 0.6;

/* -------------------------------------------- */
/*  Seeded randomness                           */
/* -------------------------------------------- */

export function seedOf(id) {
  let h = 2166136261;
  for (const c of String(id)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** A small seeded generator (mulberry32): each call gives the next number in [0, 1). */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function finishOf(type, finish, seed) {
  if (finish && finish !== "auto" && finish in PAPER_FINISHES) return finish;
  const weights = Object.entries(AUTO_FINISHES[type] ?? { plain: 1 });
  let roll = rng(seed ^ 0x51ab)() * weights.reduce((sum, [, w]) => sum + w, 0);
  for (const [name, weight] of weights) if ((roll -= weight) < 0) return name;
  return "plain";
}

/* -------------------------------------------- */
/*  Texture tiles, built once                   */
/* -------------------------------------------- */

const TILE = 512;
const tiles = {};

function makeCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(width));
  canvas.height = Math.max(1, Math.ceil(height));
  return canvas;
}

function tileFrom(shade) {
  const canvas = makeCanvas(TILE, TILE);
  const ctx = canvas.getContext("2d");
  const image = ctx.createImageData(TILE, TILE);
  for (let i = 0; i < TILE * TILE; i++) {
    const v = Math.max(0, Math.min(255, shade[i]));
    image.data.set([v, v, v, 255], i * 4);
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/** Smooth noise that repeats at the tile's edges. */
function noise(random, cells) {
  const grid = Float32Array.from({ length: cells * cells }, random);
  const ease = t => t * t * (3 - 2 * t);
  return (x, y) => {
    const gx = (x / TILE) * cells, gy = (y / TILE) * cells;
    const x0 = Math.floor(gx), y0 = Math.floor(gy);
    const fx = ease(gx - x0), fy = ease(gy - y0);
    const at = (i, j) => grid[(j % cells) * cells + (i % cells)];
    return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy)
      + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
  };
}

/** Paper grain: soft clouds, fine grain and a few fibres. Multiplied over the color. */
function grainTile() {
  if (tiles.grain) return tiles.grain;
  const random = rng(7);
  const clouds = noise(random, 5), mottle = noise(random, 40);
  const shade = new Float32Array(TILE * TILE);
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      shade[y * TILE + x] = 255 - clouds(x, y) * 9 - mottle(x, y) * 7 - random() * 10;
    }
  }
  const canvas = tileFrom(shade);
  const ctx = canvas.getContext("2d");
  ctx.lineWidth = 0.7;
  for (let i = 0; i < 420; i++) {
    const x = random() * TILE, y = random() * TILE, a = random() * Math.PI, l = 4 + random() * 12;
    ctx.strokeStyle = random() < 0.5 ? "rgba(90,70,45,0.13)" : "rgba(255,255,255,0.35)";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + random() * 3, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
    ctx.stroke();
  }
  return (tiles.grain = canvas);
}

/** Creased paper lit from the top left: grey is flat, for the "hard-light" blend. */
function creaseTile() {
  if (tiles.crease) return tiles.crease;
  const random = rng(23);
  const shade = new Float32Array(TILE * TILE).fill(128);
  for (let i = 0; i < 26; i++) {
    const angle = random() * Math.PI, nx = Math.cos(angle), ny = Math.sin(angle);
    const offset = (random() - 0.5) * TILE * 1.2 + (nx + ny) * TILE / 2;
    const facing = -(nx + ny) * (9 + random() * 9);     // the two sides of a fold face opposite ways
    const reach = 26 + random() * 60;
    const fade = noise(random, 3);
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) {
        const d = x * nx + y * ny - offset;
        if (Math.abs(d) > reach) continue;
        const here = Math.max(0, fade(x, y) - 0.3) * 1.5;
        const slope = (1 - Math.abs(d) / reach) * Math.sign(d) * facing;
        const ridge = Math.exp(-d * d / 1.6) * 24;
        shade[y * TILE + x] += here * (slope + ridge);
      }
    }
  }
  // Creases don't meet at the tile's edges: mirrored copies side by side do
  const tile = tileFrom(shade);
  const mirrored = makeCanvas(2 * TILE, 2 * TILE);
  const ctx = mirrored.getContext("2d");
  for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    ctx.setTransform(sx, 0, 0, sy, TILE, TILE);
    ctx.drawImage(tile, 0, 0);
  }
  return (tiles.crease = mirrored);
}

function layTile(ctx, tile, random, width, height, scale, blend, alpha) {
  ctx.save();
  ctx.globalCompositeOperation = blend;
  ctx.globalAlpha = alpha;
  const pattern = ctx.createPattern(tile, "repeat");
  pattern.setTransform(new DOMMatrix().translate(-random() * tile.width, -random() * tile.height).scale(scale));
  ctx.fillStyle = pattern;
  ctx.fillRect(-PAD, -PAD, width + 2 * PAD, height + 2 * PAD);
  ctx.restore();
}

/* -------------------------------------------- */
/*  Outline                                     */
/* -------------------------------------------- */

/**
 * The sheet's outline. A lifted corner comes towards the viewer: seen from above its tip
 * draws in a little, and its shadow (`cast`) moves away instead.
 */
function outline(ctx, { width, height, corners, tear }, cast = 0) {
  const { left, right } = corners;
  const tip = c => cast ? c * 0.3 * cast : -c * 0.2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(width, 0);
  if (tear) {
    ctx.lineTo(width, height - tear[0]);
    for (let i = 1; i < tear.length; i++) {
      ctx.lineTo(width * (1 - i / (tear.length - 1)), height - tear[i]);
    }
  } else {
    ctx.lineTo(width, height - right * 2.2);
    ctx.quadraticCurveTo(width, height - right * 0.9, width + tip(right), height + tip(right));
    ctx.quadraticCurveTo(width - right * 0.9, height, width - right * 2.2, height);
    ctx.lineTo(left * 2.2, height);
    ctx.quadraticCurveTo(left * 0.9, height, -tip(left), height + tip(left));
    ctx.quadraticCurveTo(0, height - left * 0.9, 0, height - left * 2.2);
  }
  ctx.closePath();
}

/** A ragged bottom edge: how far each point is above the note's bottom. */
function tearEdge(random, width) {
  const points = Math.max(12, Math.round(width / 4));
  const edge = [];
  let drift = 3;
  for (let i = 0; i <= points; i++) {
    drift = Math.max(0.5, Math.min(7, drift + (random() - 0.5) * 3));
    edge.push(drift + random() * 1.4);
  }
  return edge;
}

/* -------------------------------------------- */
/*  Drawing                                     */
/* -------------------------------------------- */

/** Light and shade of a lifted corner: a soft valley where it bends, light on the tip. */
function shadeCorner(ctx, size, x, y, direction) {
  if (!size) return;
  const reach = size * 2.4;
  const g = ctx.createLinearGradient(x, y, x + direction * reach * 0.7, y - reach * 0.7);
  g.addColorStop(0, "rgba(255,255,255,0.6)");
  g.addColorStop(0.3, "rgba(255,255,255,0.28)");
  g.addColorStop(0.55, "rgba(70,50,30,0.17)");
  g.addColorStop(1, "rgba(70,50,30,0)");
  ctx.fillStyle = g;
  ctx.fillRect(x - reach, y - reach, reach * 2, reach * 2);
}

function coffeeRing(ctx, random, width, height) {
  const r = Math.min(width, height) * (0.24 + random() * 0.12);
  const x = random() < 0.5 ? width * 0.08 : width * 0.92;
  const y = height * (0.45 + random() * 0.5);
  ctx.save();
  ctx.globalCompositeOperation = "multiply";
  ctx.fillStyle = "rgba(150,104,58,0.09)";
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  const phase = random() * 6;
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * Math.PI * 2;
    const strength = 0.5 + 0.5 * Math.sin(a * 2 + phase) * Math.sin(a * 3 + phase * 2);
    ctx.strokeStyle = `rgba(122,78,38,${0.1 + 0.3 * strength})`;
    ctx.lineWidth = r * (0.025 + 0.06 * strength);
    ctx.beginPath();
    ctx.arc(x, y, r * (1 + Math.sin(a * 5 + phase) * 0.008), a, a + Math.PI * 2 / 88);
    ctx.stroke();
  }
  ctx.fillStyle = "rgba(122,78,38,0.28)";
  for (let i = 0; i < 5; i++) {
    const a = random() * Math.PI * 2, d = r * (1.15 + random() * 0.6);
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, r * (0.02 + random() * 0.035), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Rules under the lines of text, on the whole sheet below `from`. */
function rules(ctx, { width, height, lines }, from, color) {
  if (!lines?.step || lines.step < 5) return;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(0.6, lines.step * 0.03);
  let y = lines.first;
  while (y - lines.step > from) y -= lines.step;
  for (; y < height - 6; y += lines.step) {
    if (y <= from) continue;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
}

/** The polaroid's window: a recess around the picture, which is a sprite of its own. */
function photoWindow(ctx, { x, y, width, height }) {
  ctx.fillStyle = "#17130f";
  ctx.fillRect(x, y, width, height);
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = "rgba(60,45,30,0.4)";
  ctx.strokeRect(x - 0.7, y - 0.7, width + 1.4, height + 1.4);
  ctx.strokeStyle = "rgba(255,255,255,0.75)";
  ctx.beginPath();
  ctx.moveTo(x - 1, y + height + 1.6);
  ctx.lineTo(x + width + 1.6, y + height + 1.6);
  ctx.lineTo(x + width + 1.6, y - 1);
  ctx.stroke();
}

function draw(spec, scale) {
  const { type, width, height, tint, finish, seed, picture } = spec;
  const random = rng(seed);
  // Stiff card lifts less than a sticky, which curls away from its glued top edge
  const lift = Math.min(width, height, 200) * (type === "sticky" ? 0.12 : 0.055);
  const corners = finish === "torn" ? { left: 0, right: 0 } : {
    left: lift * (random() < 0.5 ? 0.15 : 0.6 + random() * 0.4),
    right: lift * (0.6 + random() * 0.5),
  };
  const sheet = { width, height, corners, tear: finish === "torn" ? tearEdge(random, width) : null };

  const surface = (pad, scale) => {
    const canvas = makeCanvas((width + 2 * pad) * scale, (height + 2 * pad) * scale);
    const ctx = canvas.getContext("2d");
    ctx.scale(scale, scale);
    ctx.translate(pad, pad);
    return { canvas, ctx };
  };

  const paper = surface(PAD, scale);
  {
    const { ctx } = paper;
    ctx.save();
    outline(ctx, sheet);
    ctx.clip();
    ctx.fillStyle = tint;
    ctx.fillRect(-PAD, -PAD, width + 2 * PAD, height + 2 * PAD);
    layTile(ctx, grainTile(), random, width, height, 0.5, "multiply", type === "photo" ? 0.55 : 1);
    if (finish === "crumpled") layTile(ctx, creaseTile(), random, width, height, 0.55, "hard-light", 0.75);

    if (type === "index") {
      const header = Math.min(60 * width / 600, height * 0.4);
      rules(ctx, spec, header + 4, "rgba(70,105,140,0.26)");
      ctx.strokeStyle = "rgba(165,50,45,0.6)";
      ctx.lineWidth = Math.max(1, width / 380);
      ctx.beginPath();
      ctx.moveTo(0, header);
      ctx.lineTo(width, header);
      ctx.stroke();
    }
    else if (finish === "ruled") rules(ctx, spec, type === "photo" ? picture.y + picture.height : 0, "rgba(70,105,140,0.3)");
    if (finish === "stained") coffeeRing(ctx, random, width, height);

    // The glued strip of a sticky, then light falling from the top left
    if (type === "sticky") {
      const g = ctx.createLinearGradient(0, 0, 0, height);
      g.addColorStop(0, "rgba(70,50,30,0.12)");
      g.addColorStop(Math.min(0.3, 24 / height), "rgba(70,50,30,0.03)");
      g.addColorStop(0.6, "rgba(255,255,255,0.10)");
      g.addColorStop(1, "rgba(70,50,30,0.05)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, width, height);
    }
    const light = ctx.createLinearGradient(0, 0, width, height);
    light.addColorStop(0, "rgba(255,255,255,0.12)");
    light.addColorStop(1, "rgba(60,40,20,0.08)");
    ctx.fillStyle = light;
    ctx.fillRect(-PAD, -PAD, width + 2 * PAD, height + 2 * PAD);
    shadeCorner(ctx, corners.left, 0, height, 1);
    shadeCorner(ctx, corners.right, width, height, -1);
    if (picture) photoWindow(ctx, picture);
    ctx.restore();

    // Edge of the sheet; on a tear, the white core of the paper shows
    outline(ctx, sheet);
    ctx.strokeStyle = "rgba(70,50,30,0.22)";
    ctx.lineWidth = 0.7;
    ctx.stroke();
    if (sheet.tear) {
      ctx.save();
      ctx.clip();
      ctx.beginPath();
      sheet.tear.forEach((up, i) => ctx.lineTo(width * (1 - i / (sheet.tear.length - 1)), height - up));
      ctx.strokeStyle = "rgba(255,252,244,0.85)";
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.restore();
    }
  }

  // Canvas shadows: the outline is drawn far to the left, only its blurred shadow lands here
  const shadow = surface(SHADOW_PAD, SHADOW_SCALE);
  {
    const scale = SHADOW_SCALE;
    const { ctx, canvas } = shadow;
    const far = canvas.width * 2;
    ctx.translate(-far / scale, 0);
    ctx.fillStyle = "#000";
    const pass = (dx, dy, blur, alpha, cast) => {
      ctx.shadowColor = `rgba(20,12,6,${alpha})`;
      ctx.shadowBlur = blur * scale;
      ctx.shadowOffsetX = far + dx * scale;
      ctx.shadowOffsetY = dy * scale;
      outline(ctx, sheet, cast);
      ctx.fill();
    };
    pass(1, 1.5, 3, 0.4, 0);        // contact
    pass(4, 6, 11, 0.42, 1);        // cast, longer under the lifted corners
  }
  return { paper: paper.canvas, shadow: shadow.canvas };
}

function toTexture(canvas, scale) {
  const base = new PIXI.BaseTexture(canvas, {
    resolution: scale,
    mipmap: PIXI.MIPMAP_MODES.ON,
    scaleMode: PIXI.SCALE_MODES.LINEAR,
  });
  return new PIXI.Texture(base);
}

/**
 * The textures of a sheet.
 * @param {object} spec
 * @param {"sticky"|"photo"|"index"} spec.type
 * @param {number} spec.width
 * @param {number} spec.height
 * @param {string} spec.tint           Color of the paper
 * @param {string} spec.finish         A key of PAPER_FINISHES other than "auto"
 * @param {number} spec.seed
 * @param {{x, y, width, height}} [spec.picture]  A polaroid's window
 * @param {{first: number, step: number}} [spec.lines]  Where the rules go
 * @returns {{paper: PIXI.Texture, shadow: PIXI.Texture, pad: number, shadowPad: number}}
 */
export function getPaper(spec) {
  const key = JSON.stringify(spec);
  let sheet = cache.get(key);
  if (sheet) cache.delete(key);     // put back last: the oldest entries go first
  else {
    // Twice the note's size, less for big notes: they fill the screen sooner
    const scale = Math.max(1, Math.min(2, 1400 / Math.max(spec.width, spec.height)));
    const { paper, shadow } = draw(spec, scale);
    sheet = { paper: toTexture(paper, scale), shadow: toTexture(shadow, SHADOW_SCALE), pad: PAD, shadowPad: SHADOW_PAD };
  }
  cache.set(key, sheet);
  if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value);
  return sheet;
}
