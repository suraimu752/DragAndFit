(function () {
  "use strict";

  // ---- shape ----
  function rectWidth(r) {
    return Math.max(0, r.right - r.left);
  }
  function rectHeight(r) {
    return Math.max(0, r.bottom - r.top);
  }
  function normalizeRect(a, b) {
    const left = Math.min(a.x, b.x);
    const right = Math.max(a.x, b.x);
    const top = Math.min(a.y, b.y);
    const bottom = Math.max(a.y, b.y);
    return { left, top, right, bottom };
  }

  // ---- input ----
  function createInputState() {
    return {
      pointer: { x: 0, y: 0 },
      drag: { isDown: false, start: null, now: null, rect: null, downAtMs: null, released: null }
    };
  }
  function attachInput(canvas, input) {
    const onPointerDown = (ev) => {
      if (ev.button !== 0) return;
      canvas.setPointerCapture(ev.pointerId);
      const p = clientToCanvas(canvas, ev.clientX, ev.clientY);
      input.pointer = p;
      input.drag.isDown = true;
      input.drag.start = p;
      input.drag.now = p;
      input.drag.rect = { left: p.x, right: p.x, top: p.y, bottom: p.y };
      input.drag.downAtMs = performance.now();
      input.drag.released = null;
    };
    const onPointerMove = (ev) => {
      const p = clientToCanvas(canvas, ev.clientX, ev.clientY);
      input.pointer = p;
      if (!input.drag.isDown || !input.drag.start) return;
      input.drag.now = p;
      input.drag.rect = normalizeRect(input.drag.start, p);
    };
    const onPointerUp = (ev) => {
      if (ev.button !== 0) return;
      if (!input.drag.isDown || !input.drag.start || !input.drag.now || !input.drag.rect) {
        resetDrag(input.drag);
        return;
      }
      const upAtMs = performance.now();
      const downAtMs = input.drag.downAtMs ?? upAtMs;
      const tSec = Math.max(0, (upAtMs - downAtMs) / 1000);
      input.drag.released = { rect: input.drag.rect, tSec };
      resetDrag(input.drag);
    };
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerUp);
    return () => {
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
    };
  }
  function resetDrag(drag) {
    drag.isDown = false;
    drag.start = null;
    drag.now = null;
    drag.rect = null;
    drag.downAtMs = null;
  }
  function clientToCanvas(canvas, clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    const x = ((clientX - r.left) / r.width) * canvas.width;
    const y = ((clientY - r.top) / r.height) * canvas.height;
    return { x, y };
  }

  function pointInRect(x, y, r) {
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  }

  // ---- judge ----
  function judgeRect(input, target) {
    const dxLeft = Math.abs(input.left - target.left);
    const dxRight = Math.abs(input.right - target.right);
    const dyTop = Math.abs(input.top - target.top);
    const dyBottom = Math.abs(input.bottom - target.bottom);
    const error = dxLeft + dxRight + dyTop + dyBottom;
    const denom = rectWidth(target) + rectHeight(target);
    const normError = denom <= 0 ? 1 : error / denom;
    const accuracy = clamp01(1 - normError);
    let rank = "Miss";
    if (dxLeft <= 1 && dxRight <= 1 && dyTop <= 1 && dyBottom <= 1)
      rank = "Perfect";
    else if (normError < 0.075)
      rank = "Excellent";
    else if (normError < 0.22)
      rank = "Good";
    return { rank, normError, accuracy };
  }

  // ---- score ----
  const DefaultScoreParams = {
    base: 1000,
    beta: 2.5,
    speedMax: 1.6,
    speedMin: 0.7,
    speedIntercept: 1.6
  };
  function createScoreState() {
    return { events: [], total: 0, highScore: 0, combo: 1 };
  }
  function computeSpeedFactor(tSec, p) {
    const v = p.speedIntercept - tSec;
    return clamp(v, p.speedMin, p.speedMax);
  }
  function computeScoreDelta({ rank, accuracy, tSec, combo, params }) {
    if (rank === "Miss") return 0;
    const speed = computeSpeedFactor(tSec, params);
    const shaped = Math.pow(clamp01(accuracy), params.beta);
    const raw = params.base * shaped * speed * combo;
    return Math.max(0, Math.round(raw));
  }
  function onJudge(score, { rank, delta, nowMs }) {
    if (rank === "Miss") score.combo = 1;
    else score.combo = Math.min(999, score.combo + 1);
    if (delta > 0) score.events.push({ score: delta, atMs: nowMs });
    pruneAndSum(score, nowMs);
  }
  function pruneAndSum(score, nowMs) {
    const cutoff = nowMs - 60000;
    while (score.events.length > 0 && score.events[0].atMs < cutoff) score.events.shift();
    let sum = 0;
    for (const e of score.events) sum += e.score;
    score.total = sum;
    score.highScore = Math.max(score.highScore, score.total);
  }

  // ---- effect ----
  function createEffectState() {
    return { nextId: 1, effects: [] };
  }
  function spawnEffect(state, { x, y, nowMs, rank }) {
    const durationMs = rank === "Perfect" ? 380 : rank === "Excellent" ? 320 : rank === "Good" ? 260 : 220;
    state.effects.push({ id: state.nextId++, kind: "ring", x, y, createdAtMs: nowMs, durationMs, rank });
  }
  function spawnScoreText(state, { x, y, nowMs, rank, delta }) {
    if (delta <= 0)
      return;
    const bangs = rank === "Perfect" ? "!!" : rank === "Excellent" ? "!" : "";
    const text = `+${delta.toLocaleString()}${bangs}`;
    state.effects.push({
      id: state.nextId++,
      kind: "scoreText",
      x,
      y,
      createdAtMs: nowMs,
      durationMs: 520,
      rank,
      text
    });
  }
  function updateEffects(state, nowMs) {
    state.effects = state.effects.filter((e) => nowMs - e.createdAtMs <= e.durationMs);
  }

  // ---- ui layout ----
  function createUIState({ w, h }) {
    const folderW = 190;
    const folderH = 34;
    const pad = 12;
    const gap = 10;
    const folders = [
      { id: "local", label: "Local Ranking", rect: { left: pad, top: pad, right: pad + folderW, bottom: pad + folderH } },
      {
        id: "online",
        label: "Online Ranking",
        rect: { left: pad, top: pad + folderH + gap, right: pad + folderW, bottom: pad + folderH + gap + folderH }
      }
    ];
    const hudW = 250;
    const hudH = 90;
    const hudRect = { left: w - hudW - pad, top: pad, right: w - pad, bottom: pad + hudH };
    return { folders, hudRect };
  }
  function resizeUI(ui, { w }) {
    const pad = 12;
    const hudW = rectWidth(ui.hudRect);
    const hudH = rectHeight(ui.hudRect);
    ui.hudRect = { left: w - hudW - pad, top: pad, right: w - pad, bottom: pad + hudH };
  }
  function getNoSpawnRects(ui, margin) {
    const inflated = (r) => ({ left: r.left - margin, top: r.top - margin, right: r.right + margin, bottom: r.bottom + margin });
    return [...ui.folders.map((f) => inflated(f.rect)), inflated(ui.hudRect)];
  }
  function hitTestFolder(ui, x, y) {
    for (const f of ui.folders) {
      if (x >= f.rect.left && x <= f.rect.right && y >= f.rect.top && y <= f.rect.bottom) return f;
    }
    return null;
  }

  function getHudIconRects(canvasW) {
    const pad = 14;
    const iconsW = 64;
    const x = canvasW - pad;
    const iconLeft = x - iconsW;
    const y = pad;
    const clock = { left: iconLeft, top: y + 6, right: iconLeft + 18, bottom: y + 6 + 18 };
    const saveLeft = iconLeft + 26;
    const save = { left: saveLeft, top: y + 42, right: saveLeft + 38, bottom: y + 42 + 22 };
    return { clock60: clock, rightClickSave: save };
  }

  // ---- ranking ----
  const RANK_KEY = "dragandfit_ranking_v1";
  const MAX_ENTRIES = 100;
  function loadRanking() {
    const raw = localStorage.getItem(RANK_KEY);
    if (!raw) return { entries: [] };
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.entries)) return { entries: [] };
      return { entries: parsed.entries.filter(isEntry).slice(0, MAX_ENTRIES) };
    } catch {
      return { entries: [] };
    }
  }
  function saveRanking(store) {
    localStorage.setItem(RANK_KEY, JSON.stringify(store));
  }
  function addEntry(store, entry) {
    store.entries.push(entry);
    store.entries.sort((a, b) => b.score - a.score || b.atMs - a.atMs);
    if (store.entries.length > MAX_ENTRIES) store.entries.length = MAX_ENTRIES;
    saveRanking(store);
  }
  function isEntry(v) {
    return v && typeof v.name === "string" && typeof v.score === "number" && typeof v.atMs === "number" && typeof v.mode === "string";
  }

  // ---- ui overlay ----
  function createUIOverlay({ root, getRanking, onSaveHighScore }) {
    const windows = new Map();
    const tooltip = el("div", { className: "daf-tooltip" });
    tooltip.style.display = "none";
    root.appendChild(tooltip);

    const contextMenu = el("div", { className: "daf-contextmenu" });
    contextMenu.style.display = "none";
    contextMenu.addEventListener("pointerdown", (ev) => ev.stopPropagation());
    const saveItem = el("button", { className: "daf-menuitem", textContent: "名前を付けて保存..." });
    contextMenu.appendChild(saveItem);
    root.appendChild(contextMenu);

    const modal = buildNameModal(root);
    const hideContext = () => (contextMenu.style.display = "none");
    window.addEventListener("pointerdown", hideContext);
    window.addEventListener("blur", hideContext);
    window.addEventListener("resize", hideContext);

    saveItem.addEventListener("click", async (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      hideContext();
      const name = await modal.prompt("名前を付けて保存...", "Player");
      if (!name) return;
      onSaveHighScore(name);
    });

    function openRanking(folder) {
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
      root.appendChild(win);
      windows.set(folder, win);
      refreshOne(folder);
    }

    function refreshOne(folder) {
      const win = windows.get(folder);
      if (!win) return;
      const tbody = win.querySelector("tbody");
      if (!tbody) return;
      tbody.textContent = "";
      const store = getRanking();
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

    function showSaveMenu(clientX, clientY) {
      contextMenu.style.display = "block";
      const pad = 8;
      const w = contextMenu.offsetWidth;
      const h = contextMenu.offsetHeight;
      const left = clamp(clientX, pad, window.innerWidth - w - pad);
      const top = clamp(clientY, pad, window.innerHeight - h - pad);
      contextMenu.style.left = `${left}px`;
      contextMenu.style.top = `${top}px`;
      contextMenu.style.zIndex = `${Date.now() + 10}`;
    }
    function showTooltip(t) {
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

    return { openRanking, refresh, showSaveMenu, showTooltip, hideTooltip };
  }

  function buildRankingWindow({ folder, onClose }) {
    const win = el("div", { className: "daf-window" });
    win.addEventListener("contextmenu", (ev) => {
      ev.preventDefault();
    });
    win.style.left = folder === "local" ? "72px" : "120px";
    win.style.top = folder === "local" ? "88px" : "132px";
    win.style.width = "520px";
    win.style.height = "360px";
    const title = folder === "local" ? "Local Ranking" : "Online Ranking（仮：ローカルデータ）";

    const header = el("div", { className: "daf-window-header" });
    const caption = el("div", { className: "daf-window-title", textContent: title });
    const close = el("button", { className: "daf-window-close", textContent: "×" });
    close.addEventListener("pointerdown", (ev) => {
      // ヘッダーのドラッグ開始に巻き込まれないようにする
      ev.stopPropagation();
    });
    close.addEventListener("click", (ev) => {
      ev.preventDefault();
      onClose();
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

  function buildNameModal(root) {
    const overlay = el("div", { className: "daf-modal-overlay" });
    overlay.style.display = "none";
    const dialog = el("div", { className: "daf-modal" });
    const title = el("div", { className: "daf-modal-title" });
    const input = el("input", { className: "daf-modal-input" });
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

    let resolve = null;
    const close = (v) => {
      overlay.style.display = "none";
      const r = resolve;
      resolve = null;
      if (r) r(v);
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

    async function prompt(captionText, defaultValue) {
      if (resolve) return null;
      title.textContent = captionText;
      input.value = defaultValue;
      overlay.style.display = "flex";
      requestAnimationFrame(() => {
        input.focus();
        input.select();
      });
      return await new Promise((res) => {
        resolve = res;
      });
    }
    return { prompt };
  }

  function enableDragMove(win, handle) {
    let isDown = false;
    let startX = 0;
    let startY = 0;
    let baseLeft = 0;
    let baseTop = 0;
    handle.addEventListener("pointerdown", (ev) => {
      if (ev.button !== 0) return;
      // ヘッダー内のボタン操作を邪魔しない
      if (ev.target && ev.target.closest && ev.target.closest("button")) return;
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
    const end = () => (isDown = false);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
  }

  function el(tag, props) {
    const n = document.createElement(tag);
    if (props) Object.assign(n, props);
    return n;
  }
  function td(text, align) {
    const n = document.createElement("td");
    n.textContent = text;
    if (align === "right") n.classList.add("right");
    return n;
  }

  // ---- render ----
  function render({ ctx, w, h, nowMs, shapes, input, lastRank, score, effects, ui }) {
    ctx.clearRect(0, 0, w, h);
    drawBackground(ctx, w, h);
    for (const s of shapes) drawShape(ctx, s, nowMs);
    if (input.drag.rect) drawDragRect(ctx, input.drag.rect);
    drawEffects(ctx, effects, nowMs);
    drawHud(ctx, w, score, lastRank);
    drawFolders(ctx, ui);
  }
  function drawBackground(ctx, w, h) {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, "#0b0f17");
    g.addColorStop(1, "#101a2a");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  function alphaFade(nowMs, spawnAtMs, fadeInMs) {
    if (fadeInMs <= 0) return 1;
    const t = (nowMs - spawnAtMs) / fadeInMs;
    return clamp01(t);
  }
  function drawShape(ctx, s, nowMs) {
    const aIn = alphaFade(nowMs, s.spawnAtMs, s.fadeInMs);
    const aOut =
      s.removedAtMs != null && s.removeDurationMs != null && s.removeDurationMs > 0
        ? 1 - clamp01((nowMs - s.removedAtMs) / s.removeDurationMs)
        : 1;
    const a = aIn * aOut;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#7aa9ff";
    if (s.kind === "rect") {
      strokeRect(ctx, s.bounds);
    } else if (s.kind === "circle") {
      const cx = (s.bounds.left + s.bounds.right) / 2;
      const cy = (s.bounds.top + s.bounds.bottom) / 2;
      const r = Math.min(rectWidth(s.bounds), rectHeight(s.bounds)) / 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      drawStarInRect(ctx, s.bounds);
    }
    ctx.restore();
  }
  function drawStarInRect(ctx, r) {
    const cx = (r.left + r.right) / 2;
    const cy = (r.top + r.bottom) / 2;
    const outer = Math.min(rectWidth(r), rectHeight(r)) * 0.5 - 2;
    const inner = outer * 0.45;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const ang = -Math.PI / 2 + (i * Math.PI) / 5;
      const rad = i % 2 === 0 ? outer : inner;
      const x = cx + Math.cos(ang) * rad;
      const y = cy + Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
  }
  function strokeRect(ctx, r) {
    ctx.strokeRect(r.left, r.top, rectWidth(r), rectHeight(r));
  }
  function drawDragRect(ctx, r) {
    ctx.save();
    ctx.strokeStyle = "rgba(231, 238, 252, 0.9)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);
    strokeRect(ctx, r);
    ctx.restore();
  }
  function rankColor(rank) {
    if (rank === "Perfect") return "rgba(255, 240, 170, 0.95)";
    if (rank === "Excellent") return "rgba(160, 220, 255, 0.95)";
    if (rank === "Good") return "rgba(170, 255, 190, 0.92)";
    return "rgba(255, 170, 170, 0.92)";
  }
  function drawEffects(ctx, effects, nowMs) {
    for (const e of effects.effects) {
      const t = clamp01((nowMs - e.createdAtMs) / e.durationMs);
      const a = 1 - t;
      ctx.save();
      ctx.globalAlpha = a;
      const col = rankColor(e.rank);
      if (e.kind === "scoreText") {
        const rise = 18 + t * 26;
        ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
        ctx.shadowBlur = 6;
        ctx.fillStyle = col;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = e.rank === "Perfect" ? "900 20px system-ui, Segoe UI, sans-serif" : "800 18px system-ui, Segoe UI, sans-serif";
        const text = e.text ?? "";
        ctx.fillText(text, e.x, e.y - rise);
        ctx.restore();
        continue;
      }
      const r = e.rank === "Perfect" ? 54 : e.rank === "Excellent" ? 42 : e.rank === "Good" ? 32 : 26;
      if (e.rank === "Perfect") {
        ctx.shadowColor = col;
        ctx.shadowBlur = 22;
        ctx.fillStyle = "rgba(255, 240, 170, 0.10)";
        ctx.beginPath();
        ctx.arc(e.x, e.y, r * (0.55 + t * 0.95), 0, Math.PI * 2);
        ctx.fill();
      } else if (e.rank === "Excellent") {
        ctx.shadowColor = col;
        ctx.shadowBlur = 14;
      } else if (e.rank === "Good") {
        ctx.shadowColor = col;
        ctx.shadowBlur = 8;
      } else {
        ctx.shadowColor = col;
        ctx.shadowBlur = 6;
      }
      ctx.strokeStyle = col;
      ctx.lineWidth = e.rank === "Perfect" ? 5 : e.rank === "Excellent" ? 4 : 3;
      ctx.beginPath();
      ctx.arc(e.x, e.y, r * (0.5 + t * 0.9), 0, Math.PI * 2);
      ctx.stroke();
      if (e.rank === "Miss") {
        const k = r * (0.35 + t * 0.25);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(e.x - k, e.y - k);
        ctx.lineTo(e.x + k, e.y + k);
        ctx.moveTo(e.x + k, e.y - k);
        ctx.lineTo(e.x - k, e.y + k);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
  function drawHud(ctx, w, score, lastRank) {
    const pad = 14;
    const x = w - pad;
    const y = pad;
    ctx.save();
    ctx.textAlign = "right";
    ctx.textBaseline = "top";
    const iconsW = 64;
    const gap = 10;
    const textRight = x - iconsW - gap;
    const iconLeft = x - iconsW;
    ctx.font = "800 28px system-ui, Segoe UI, sans-serif";
    ctx.fillStyle = "rgba(231, 238, 252, 0.95)";
    ctx.fillText(`${score.total.toLocaleString()}`, textRight, y + 10);
    ctx.font = "600 13px system-ui, Segoe UI, sans-serif";
    ctx.fillStyle = "rgba(231, 238, 252, 0.78)";
    ctx.fillText(`HIGH ${score.highScore.toLocaleString()}`, textRight, y + 46);
    ctx.fillText(`COMBO x${score.combo}`, textRight, y + 64);
    drawClock60Icon(ctx, iconLeft, y + 6);
    drawRightClickSaveIcon(ctx, iconLeft + 26, y + 42);
    if (lastRank) {
      ctx.font = "700 14px system-ui, Segoe UI, sans-serif";
      ctx.fillStyle = rankColor(lastRank);
      ctx.fillText(String(lastRank).toUpperCase(), textRight, y + 86);
    }
    ctx.restore();
  }
  function drawClock60Icon(ctx, x, y) {
    const r = 9;
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = "rgba(231, 238, 252, 0.65)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(r, r, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "rgba(122, 169, 255, 0.65)";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(r, r, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 1.25);
    ctx.stroke();
    ctx.strokeStyle = "rgba(231, 238, 252, 0.75)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(r, r);
    ctx.lineTo(r, r - 5.2);
    ctx.moveTo(r, r);
    ctx.lineTo(r + 4.2, r + 2.1);
    ctx.stroke();
    ctx.restore();
  }
  function drawRightClickSaveIcon(ctx, x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = "rgba(231, 238, 252, 0.55)";
    ctx.lineWidth = 1.6;
    roundedRectStroke(ctx, 0, 0, 16, 22, 7);
    ctx.beginPath();
    ctx.moveTo(8, 0);
    ctx.lineTo(8, 9);
    ctx.stroke();
    ctx.fillStyle = "rgba(255, 240, 170, 0.20)";
    ctx.fillRect(8, 1, 7, 8);
    ctx.translate(20, 2);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = "rgba(231, 238, 252, 0.62)";
    ctx.fillStyle = "rgba(231, 238, 252, 0.06)";
    roundedRectFillStroke(ctx, 0, 0, 18, 18, 4);
    ctx.fillStyle = "rgba(122, 169, 255, 0.20)";
    ctx.fillRect(3, 3, 12, 6);
    ctx.strokeStyle = "rgba(231, 238, 252, 0.55)";
    ctx.strokeRect(3, 3, 12, 6);
    ctx.fillStyle = "rgba(231, 238, 252, 0.08)";
    ctx.fillRect(4, 11, 10, 5);
    ctx.strokeStyle = "rgba(231, 238, 252, 0.45)";
    ctx.strokeRect(4, 11, 10, 5);
    ctx.restore();
  }
  function roundedRectFillStroke(ctx, x, y, w, h, r) {
    const rr = Math.max(0, Math.min(r, Math.min(w, h) / 2));
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  function roundedRectStroke(ctx, x, y, w, h, r) {
    const rr = Math.max(0, Math.min(r, Math.min(w, h) / 2));
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
    ctx.stroke();
  }
  function drawFolders(ctx, ui) {
    ctx.save();
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.font = "600 13px system-ui, Segoe UI, sans-serif";
    for (const f of ui.folders) {
      ctx.fillStyle = "rgba(231, 238, 252, 0.85)";
      ctx.fillText(f.label, f.rect.left + 34, f.rect.top + 8);
      ctx.strokeStyle = "rgba(231, 238, 252, 0.35)";
      ctx.lineWidth = 1;
      ctx.strokeRect(f.rect.left, f.rect.top, rectWidth(f.rect), rectHeight(f.rect));
      ctx.fillStyle = "rgba(255, 205, 88, 0.95)";
      ctx.fillRect(f.rect.left + 8, f.rect.top + 10, 18, 12);
      ctx.fillStyle = "rgba(255, 222, 140, 0.95)";
      ctx.fillRect(f.rect.left + 8, f.rect.top + 8, 10, 6);
    }
    ctx.restore();
  }

  // ---- main ----
  boot();
  function boot() {
    const canvas = document.getElementById("game");
    if (!(canvas instanceof HTMLCanvasElement)) throw new Error("canvas#game not found");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2d context not available");

    const input = createInputState();
    const detach = attachInput(canvas, input);

    const { w, h } = resizeCanvas(canvas, ctx);
    const ui = createUIState({ w, h });

    const state = {
      canvas,
      ctx,
      w,
      h,
      input,
      shapes: [],
      nextShapeId: 1,
      lastRank: null,
      score: createScoreState(),
      effects: createEffectState(),
      ui,
      ranking: loadRanking(),
      spawn: { nextAtMs: performance.now(), avgSelectSec: 0.9 }
    };

    const uiRoot = document.getElementById("ui-root");
    if (!(uiRoot instanceof HTMLElement)) throw new Error("#ui-root not found");
    const overlay = createUIOverlay({
      root: uiRoot,
      getRanking: () => state.ranking,
      onSaveHighScore: (name) => {
        addEntry(state.ranking, { name, score: state.score.highScore, atMs: Date.now(), mode: "default" });
        overlay.refresh();
      }
    });

    window.addEventListener("resize", () => {
      const r = resizeCanvas(canvas, ctx);
      state.w = r.w;
      state.h = r.h;
      resizeUI(state.ui, { w: r.w, h: r.h });
    });

    canvas.addEventListener("pointermove", (ev) => {
      const pCanvas = clientToCanvas(canvas, ev.clientX, ev.clientY);
      const icons = getHudIconRects(state.w);
      const overClock = pointInRect(pCanvas.x, pCanvas.y, icons.clock60);
      const overSave = pointInRect(pCanvas.x, pCanvas.y, icons.rightClickSave);
      if (overClock) {
        overlay.showTooltip({ text: "スコアは直近60秒間の合計です", clientX: ev.clientX, clientY: ev.clientY });
      } else if (overSave) {
        overlay.showTooltip({ text: "HIGHは右クリックで保存できます", clientX: ev.clientX, clientY: ev.clientY });
      } else {
        overlay.hideTooltip();
      }
    });
    canvas.addEventListener("pointerleave", () => overlay.hideTooltip());

    canvas.addEventListener("dblclick", (ev) => {
      const p = clientToCanvas(canvas, ev.clientX, ev.clientY);
      const f = hitTestFolder(state.ui, p.x, p.y);
      if (f) overlay.openRanking(f.id);
    });

    canvas.addEventListener("contextmenu", (ev) => {
      ev.preventDefault();
      const p = clientToCanvas(canvas, ev.clientX, ev.clientY);
      if (p.x < state.ui.hudRect.left || p.y > state.ui.hudRect.bottom) return;
      overlay.showSaveMenu(ev.clientX, ev.clientY);
    });

    let lastNow = performance.now();
    const tick = (nowMs) => {
      const dtMs = nowMs - lastNow;
      lastNow = nowMs;

      step(state, nowMs, dtMs);

      render({
        ctx: state.ctx,
        w: state.w,
        h: state.h,
        nowMs,
        shapes: state.shapes,
        input: state.input,
        lastRank: state.lastRank,
        score: state.score,
        effects: state.effects,
        ui: state.ui
      });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    window.addEventListener("beforeunload", () => detach());
  }

  function step(state, nowMs) {
    pruneAndSum(state.score, nowMs);
    updateEffects(state.effects, nowMs);
    state.shapes = state.shapes.filter((s) => {
      if (s.removedAtMs == null || s.removeDurationMs == null) return true;
      return nowMs - s.removedAtMs <= s.removeDurationMs;
    });

    ensureMinShapes(state, nowMs, 2);
    if (nowMs >= state.spawn.nextAtMs) {
      const desired = 2;
      ensureMinShapes(state, nowMs, desired);
      state.spawn.nextAtMs = nowMs + computeSpawnIntervalMs(state.spawn.avgSelectSec);
    }

    const released = state.input.drag.released;
    if (released) {
      state.input.drag.released = null;
      const p = { x: released.rect.left, y: released.rect.top };
      const isOverFolder = hitTestFolder(state.ui, p.x, p.y) != null;
      const isOverHud = p.x >= state.ui.hudRect.left && p.x <= state.ui.hudRect.right && p.y >= state.ui.hudRect.top && p.y <= state.ui.hudRect.bottom;
      const w = released.rect.right - released.rect.left;
      const h = released.rect.bottom - released.rect.top;
      const isClick = Math.abs(w) < 3 && Math.abs(h) < 3;
      if (isOverFolder || isOverHud || isClick)
        return;
      if (state.shapes.length > 0) {
        let bestIdx = -1;
        let bestNorm = Infinity;
        for (let i = 0; i < state.shapes.length; i++) {
          const s = state.shapes[i];
          if (s.removedAtMs != null) continue;
          const res = judgeRect(released.rect, s.bounds);
          if (res.normError < bestNorm) {
            bestNorm = res.normError;
            bestIdx = i;
          }
        }
        if (bestIdx < 0) {
          state.lastRank = "Miss";
          onJudge(state.score, { rank: "Miss", delta: 0, nowMs });
          return;
        }
        const target = state.shapes[bestIdx];
        const res = judgeRect(released.rect, target.bounds);
        state.lastRank = res.rank;

        const delta = computeScoreDelta({
          rank: res.rank,
          accuracy: res.accuracy,
          tSec: released.tSec,
          combo: state.score.combo,
          params: DefaultScoreParams
        });
        onJudge(state.score, { rank: res.rank, delta, nowMs });

        const cx = (target.bounds.left + target.bounds.right) / 2;
        const cy = (target.bounds.top + target.bounds.bottom) / 2;
        spawnEffect(state.effects, { x: cx, y: cy, nowMs, rank: res.rank });
        spawnScoreText(state.effects, { x: cx, y: cy, nowMs, rank: res.rank, delta });

        target.removedAtMs = nowMs;
        target.removeDurationMs =
          res.rank === "Perfect" ? 220 : res.rank === "Excellent" ? 260 : res.rank === "Good" ? 300 : 340;
        if (res.rank !== "Miss") {
          state.spawn.avgSelectSec = smoothAvg(state.spawn.avgSelectSec, released.tSec, 0.12);
          // 成功で1つ消したら、次の図形は即出現させる（ラグなし）
          state.spawn.nextAtMs = nowMs;
        }
        ensureMinShapes(state, nowMs, 2);
      } else {
        state.lastRank = "Miss";
        onJudge(state.score, { rank: "Miss", delta: 0, nowMs });
      }
    }
  }

  function ensureMinShapes(state, nowMs, minAlive) {
    const aliveCount = state.shapes.reduce((n, s) => n + (s.removedAtMs == null ? 1 : 0), 0);
    const need = minAlive - aliveCount;
    if (need <= 0)
      return;
    for (let i = 0; i < need; i++) {
      const s = spawnShape(state, nowMs);
      if (!s)
        return;
      state.shapes.push(s);
    }
  }

  function spawnShape(state, nowMs) {
    const margin = 16;
    const noSpawn = getNoSpawnRects(state.ui, 14);
    const aliveShapes = state.shapes.filter((s) => s.removedAtMs == null);
    const kind = pickKind();
    const size = randRange(86, 190);
    const w = kind === "circle" ? size : randRange(size * 0.75, size * 1.2);
    const h = kind === "circle" ? size : randRange(size * 0.75, size * 1.2);
    for (let attempt = 0; attempt < 80; attempt++) {
      const left = randRange(margin, state.w - margin - w);
      const top = randRange(margin, state.h - margin - h);
      const rect = { left, top, right: left + w, bottom: top + h, };
      if (noSpawn.some((r) => rectsOverlap(rect, r))) continue;
      const padding = 10;
      const inflated = { left: rect.left - padding, top: rect.top - padding, right: rect.right + padding, bottom: rect.bottom + padding };
      const strict = attempt < 60;
      if (strict && aliveShapes.some((s) => rectsOverlap(inflated, s.bounds)))
        continue;
      return { id: state.nextShapeId++, kind, bounds: rect, spawnAtMs: nowMs, fadeInMs: 400 };
    }
    return null;
  }
  function pickKind() {
    const r = Math.random();
    if (r < 0.42) return "rect";
    if (r < 0.76) return "circle";
    return "star";
  }
  function rectsOverlap(a, b) {
    return !(a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom);
  }
  function randRange(min, max) {
    return min + Math.random() * (max - min);
  }

  function computeSpawnIntervalMs(avgSelectSec) {
    const t = clamp01((1.1 - avgSelectSec) / 0.9);
    const ms = lerp(1020, 450, t);
    return Math.round(ms);
  }
  function smoothAvg(prev, next, rate) {
    return prev + (next - prev) * clamp01(rate);
  }
  function lerp(a, b, t) {
    return a + (b - a) * clamp01(t);
  }

  function resizeCanvas(canvas, ctx) {
    const dpr = Math.max(1, Math.min(2.5, window.devicePixelRatio || 1));
    const w = Math.floor(window.innerWidth * dpr);
    const h = Math.floor(window.innerHeight * dpr);
    canvas.width = w;
    canvas.height = h;
    canvas.style.width = "100vw";
    canvas.style.height = "100vh";
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    return { w, h, dpr };
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }
  function clamp01(v) {
    return clamp(v, 0, 1);
  }
})();

