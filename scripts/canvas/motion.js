import { MODULE_ID } from "../config.js";

/**
 * Short animations on the board (a note being pinned, swinging after a move, a string
 * being pulled tight, a marker stroke). Each one is a function of its progress; when
 * animations are off it is called once with 1, which must be the resting state.
 */

const running = new Map();   // key → { step, frame }

export function motionEnabled() {
  return game.settings.get(MODULE_ID, "animations")
    && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/** Ends an animation at its resting state. */
export function finishMotion(key) {
  const motion = running.get(key);
  if (!motion) return;
  running.delete(key);
  canvas.app.ticker.remove(motion.step);
  try { motion.frame(1); }
  catch (err) { /* its note was destroyed meanwhile */ }
}

export const isMoving = key => running.has(key);

/**
 * @param {string} key         A new animation with the same key replaces the old one
 * @param {number} duration    In ms
 * @param {(progress: number) => void} frame
 */
export function animate(key, duration, frame) {
  finishMotion(key);
  if (!motionEnabled()) return frame(1);
  const start = performance.now();
  const step = () => {
    const progress = (performance.now() - start) / duration;
    if (progress >= 1) return finishMotion(key);
    try { frame(progress); }
    catch (err) {               // its note was destroyed meanwhile
      running.delete(key);
      canvas.app.ticker.remove(step);
    }
  };
  running.set(key, { step, frame });
  frame(0);
  canvas.app.ticker.add(step);
}

export const easeOut = t => 1 - (1 - t) ** 3;

/** A swing that dies out: starts at 0, ends at 0. */
export const swing = (t, turns = 2.5) => Math.sin(t * Math.PI * 2 * turns) * Math.exp(-4.5 * t) * (1 - t);
