import type { RankingStore } from "./ranking";
import type { FolderId } from "./ui";

export type UIOverlayApi = {
  openRanking: (folder: FolderId) => void;
  showSaveMenu: (clientX: number, clientY: number) => void;
  showTooltip: (args: { text: string; clientX: number; clientY: number }) => void;
  hideTooltip: () => void;
  refresh: () => void;
};

export function createUIOverlay(args: {
  root: HTMLElement;
  getRanking: () => RankingStore;
  onSaveHighScore: (name: string) => void;
}): UIOverlayApi {
  const windows = new Map<FolderId, HTMLElement>();

  const tooltip = el("div", { className: "daf-tooltip" });
  tooltip.style.display = "none";
  args.root.appendChild(tooltip);

  const contextMenu = el("div", { className: "daf-contextmenu" });
  contextMenu.style.display = "none";
  contextMenu.addEventListener("pointerdown", (ev) => {
    ev.stopPropagation();
  });
  const saveItem = el("button", { className: "daf-menuitem", textContent: "名前を付けて保存..." });
  contextMenu.appendChild(saveItem);
  args.root.appendChild(contextMenu);

  const modal = buildNameModal(args.root);

  const hideContext = () => {
    contextMenu.style.display = "none";
  };
  window.addEventListener("pointerdown", hideContext);
  window.addEventListener("blur", hideContext);
  window.addEventListener("resize", hideContext);

  saveItem.addEventListener("click", async (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    hideContext();
    const name = await modal.prompt("名前を付けて保存...", "Player");
    if (!name) return;
    args.onSaveHighScore(name);
  });

  function openRanking(folder: FolderId) {
    const existing = windows.get(folder);
    if (existing) {
      existing.style.display = "block";
      existing.style.zIndex = `${Date.now()}`;
      refreshOne(folder);
      return;
    }

    const win = buildRankingWindow({
      folder,
      onClose: () => {
        win.style.display = "none";
      }
    });
    win.style.zIndex = `${Date.now()}`;
    args.root.appendChild(win);
    windows.set(folder, win);
    refreshOne(folder);
  }

  function refreshOne(folder: FolderId) {
    const win = windows.get(folder);
    if (!win) return;
    const tbody = win.querySelector("tbody");
    if (!tbody) return;
    tbody.textContent = "";

    const store = args.getRanking();
    for (const e of store.entries) {
      const tr = document.createElement("tr");
      tr.appendChild(td(e.name));
      tr.appendChild(td(e.score.toLocaleString(), "right"));
      tr.appendChild(td(new Date(e.atMs).toLocaleString(), "right"));
      tbody.appendChild(tr);
    }
  }

  function refresh() {
    refreshOne("local");
    refreshOne("online");
  }

  function showSaveMenu(clientX: number, clientY: number) {
    contextMenu.style.display = "block";
    // いったん表示してサイズ確定→画面内に収める
    const pad = 8;
    const w = contextMenu.offsetWidth;
    const h = contextMenu.offsetHeight;
    const left = clamp(clientX, pad, window.innerWidth - w - pad);
    const top = clamp(clientY, pad, window.innerHeight - h - pad);
    contextMenu.style.left = `${left}px`;
    contextMenu.style.top = `${top}px`;
    contextMenu.style.zIndex = `${Date.now() + 10}`;
  }

  function showTooltip(t: { text: string; clientX: number; clientY: number }) {
    tooltip.textContent = t.text;
    tooltip.style.display = "block";
    const pad = 10;
    const offsetX = 14;
    const offsetY = 18;
    const w = tooltip.offsetWidth;
    const h = tooltip.offsetHeight;
    const left = clamp(t.clientX + offsetX, pad, window.innerWidth - w - pad);
    const top = clamp(t.clientY + offsetY, pad, window.innerHeight - h - pad);
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
    tooltip.style.zIndex = `${Date.now() + 20}`;
  }

  function hideTooltip() {
    tooltip.style.display = "none";
  }

  return { openRanking, showSaveMenu, showTooltip, hideTooltip, refresh };
}

function buildRankingWindow(args: { folder: FolderId; onClose: () => void }) {
  const win = el("div", { className: "daf-window" });
  win.addEventListener("contextmenu", (ev) => {
    ev.preventDefault();
  });
  win.style.left = args.folder === "local" ? "72px" : "120px";
  win.style.top = args.folder === "local" ? "88px" : "132px";
  win.style.width = "520px";
  win.style.height = "360px";

  const title =
    args.folder === "local" ? "Local Ranking" : "Online Ranking（仮：ローカルデータ）";
  const header = el("div", { className: "daf-window-header" });
  const caption = el("div", { className: "daf-window-title", textContent: title });
  const close = el("button", { className: "daf-window-close", textContent: "×" });
  close.addEventListener("pointerdown", (ev) => {
    // ヘッダーのドラッグ開始に巻き込まれないようにする
    ev.stopPropagation();
  });
  close.addEventListener("click", (ev) => {
    ev.preventDefault();
    args.onClose();
  });
  header.appendChild(caption);
  header.appendChild(close);

  const body = el("div", { className: "daf-window-body" });
  const table = el("table", { className: "daf-table" });
  table.innerHTML =
    "<thead><tr><th>名前</th><th class='right'>スコア</th><th class='right'>日時</th></tr></thead><tbody></tbody>";
  body.appendChild(table);

  win.appendChild(header);
  win.appendChild(body);

  enableDragMove(win, header);
  return win;
}

function buildNameModal(root: HTMLElement) {
  const overlay = el("div", { className: "daf-modal-overlay" });
  overlay.style.display = "none";
  const dialog = el("div", { className: "daf-modal" });
  const title = el("div", { className: "daf-modal-title" });
  const input = el("input", { className: "daf-modal-input" }) as HTMLInputElement;
  input.maxLength = 20;
  const row = el("div", { className: "daf-modal-actions" });
  const ok = el("button", { className: "daf-btn primary", textContent: "保存" });
  const cancel = el("button", { className: "daf-btn", textContent: "キャンセル" });
  row.appendChild(cancel);
  row.appendChild(ok);
  dialog.appendChild(title);
  dialog.appendChild(input);
  dialog.appendChild(row);
  overlay.appendChild(dialog);
  root.appendChild(overlay);

  let resolve: ((v: string | null) => void) | null = null;

  const close = (v: string | null) => {
    overlay.style.display = "none";
    const r = resolve;
    resolve = null;
    r?.(v);
  };

  overlay.addEventListener("pointerdown", (ev) => {
    if (ev.target === overlay) close(null);
  });
  cancel.addEventListener("click", (ev) => {
    ev.preventDefault();
    close(null);
  });
  ok.addEventListener("click", (ev) => {
    ev.preventDefault();
    const v = input.value.trim();
    close(v.length ? v : null);
  });
  input.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") {
      ev.preventDefault();
      const v = input.value.trim();
      close(v.length ? v : null);
    } else if (ev.key === "Escape") {
      ev.preventDefault();
      close(null);
    }
  });

  async function prompt(captionText: string, defaultValue: string) {
    if (resolve) return null;
    title.textContent = captionText;
    input.value = defaultValue;
    overlay.style.display = "flex";
    requestAnimationFrame(() => {
      input.focus();
      input.select();
    });
    return await new Promise<string | null>((res) => {
      resolve = res;
    });
  }

  return { prompt };
}

function enableDragMove(win: HTMLElement, handle: HTMLElement) {
  let isDown = false;
  let startX = 0;
  let startY = 0;
  let baseLeft = 0;
  let baseTop = 0;

  handle.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0) return;
    // ヘッダー内のボタン操作を邪魔しない
    if (ev.target instanceof HTMLElement && ev.target.closest("button")) return;
    isDown = true;
    win.style.zIndex = `${Date.now()}`;
    const rect = win.getBoundingClientRect();
    baseLeft = rect.left;
    baseTop = rect.top;
    startX = ev.clientX;
    startY = ev.clientY;
    handle.setPointerCapture(ev.pointerId);
  });
  handle.addEventListener("pointermove", (ev) => {
    if (!isDown) return;
    const dx = ev.clientX - startX;
    const dy = ev.clientY - startY;
    win.style.left = `${baseLeft + dx}px`;
    win.style.top = `${baseTop + dy}px`;
  });
  const end = () => {
    isDown = false;
  };
  handle.addEventListener("pointerup", end);
  handle.addEventListener("pointercancel", end);
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: Partial<HTMLElementTagNameMap[K] & { textContent: string }>
) {
  const n = document.createElement(tag);
  if (props) Object.assign(n, props);
  return n;
}

function td(text: string, align?: "right" | "left") {
  const n = document.createElement("td");
  n.textContent = text;
  if (align === "right") n.classList.add("right");
  return n;
}

function clamp(v: number, lo: number, hi: number) {
  if (hi < lo) return lo;
  return Math.max(lo, Math.min(hi, v));
}

