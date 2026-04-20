import { rectHeight, rectWidth, type Rect } from "./shape";

export type FolderId = "local" | "online";

export type FolderIcon = {
  id: FolderId;
  label: string;
  rect: Rect;
};

export type UIState = {
  folders: FolderIcon[];
  hudRect: Rect;
};

export type HudIconRects = {
  clock60: Rect;
  rightClickSave: Rect;
};

export function createUIState(args: { w: number; h: number }): UIState {
  const folderW = 190;
  const folderH = 34;
  const pad = 12;
  const gap = 10;

  const folders: FolderIcon[] = [
    {
      id: "local",
      label: "Local Ranking",
      rect: { left: pad, top: pad, right: pad + folderW, bottom: pad + folderH }
    },
    {
      id: "online",
      label: "Online Ranking",
      rect: { left: pad, top: pad + folderH + gap, right: pad + folderW, bottom: pad + folderH + gap + folderH }
    }
  ];

  const hudW = 250;
  const hudH = 90;
  const hudRect: Rect = { left: args.w - hudW - pad, top: pad, right: args.w - pad, bottom: pad + hudH };

  return { folders, hudRect };
}

export function resizeUI(ui: UIState, args: { w: number; h: number }) {
  const pad = 12;
  const hudW = rectWidth(ui.hudRect);
  const hudH = rectHeight(ui.hudRect);
  ui.hudRect = { left: args.w - hudW - pad, top: pad, right: args.w - pad, bottom: pad + hudH };
}

export function getNoSpawnRects(ui: UIState, margin: number): Rect[] {
  const inflated = (r: Rect): Rect => ({
    left: r.left - margin,
    top: r.top - margin,
    right: r.right + margin,
    bottom: r.bottom + margin
  });
  return [...ui.folders.map((f) => inflated(f.rect)), inflated(ui.hudRect)];
}

export function hitTestFolder(ui: UIState, x: number, y: number): FolderIcon | null {
  for (const f of ui.folders) {
    if (x >= f.rect.left && x <= f.rect.right && y >= f.rect.top && y <= f.rect.bottom) return f;
  }
  return null;
}

export function getHudIconRects(canvasW: number): HudIconRects {
  // `render.ts` のHUD描画と同じレイアウト定数
  const pad = 14;
  const iconsW = 64;
  const x = canvasW - pad;
  const iconLeft = x - iconsW;
  const y = pad;

  const clock: Rect = {
    left: iconLeft,
    top: y + 6,
    right: iconLeft + 18,
    bottom: y + 6 + 18
  };

  const saveLeft = iconLeft + 26;
  const save: Rect = {
    left: saveLeft,
    top: y + 42,
    right: saveLeft + 38,
    bottom: y + 42 + 22
  };

  return { clock60: clock, rightClickSave: save };
}

