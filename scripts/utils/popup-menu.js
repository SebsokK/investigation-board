/** Keep a fixed-position menu on screen. */
export function keepOnScreen(menu) {
  const { left, top, width, height } = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(4, Math.min(left, window.innerWidth - width - 4))}px`;
  menu.style.top = `${Math.max(4, Math.min(top, window.innerHeight - height - 4))}px`;
}

/**
 * A small menu in the look of the note menu.
 * @param {{x: number, y: number}} at                                      Client coordinates
 * @param {{label: string, icon: string, onClick: Function, separator?: boolean}[]} items
 */
export function popupMenu({ x, y }, items) {
  game.tooltip.deactivate();      // the button's own would cover the menu
  document.querySelectorAll(".ib-context-menu").forEach(el => el.remove());
  const menu = document.createElement("div");
  menu.className = "ib-context-menu";
  Object.assign(menu.style, { position: "fixed", left: `${x}px`, top: `${y}px`, zIndex: 10000 });
  for (const { label, icon, onClick, separator } of items) {
    if (separator) {
      const line = document.createElement("div");
      line.className = "ib-context-separator";
      menu.append(line);
    }
    const item = document.createElement("div");
    item.className = "ib-context-menu-item";
    item.innerHTML = `<i class="${icon}"></i> `;
    item.append(label);
    item.addEventListener("click", event => {
      event.stopPropagation();
      close();
      onClick();
    });
    menu.append(item);
  }
  const outside = event => { if (!menu.contains(event.target)) close(); };
  const close = () => {
    menu.remove();
    document.removeEventListener("pointerdown", outside, true);
    window.removeEventListener("wheel", outside, true);
  };
  document.body.append(menu);
  keepOnScreen(menu);
  setTimeout(() => {
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("wheel", outside, true);
  }, 0);
}
