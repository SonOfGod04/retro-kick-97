// ui.ts — a small keyboard + mouse menu engine for Phaser (used by the start, setup, pause and controls screens).
import Phaser from 'phaser';

export type MenuKind = 'action' | 'option' | 'info' | 'spacer';

export interface MenuItem {
  kind: MenuKind;
  label: () => string;                  // a function, so option values stay live
  onActivate?: () => void;              // Enter / click on an action
  onLeft?: () => void;                  // ← on an option
  onRight?: () => void;                 // → on an option
  swatch?: () => number[];              // small colour squares shown at the end of the row (kit preview)
  color?: string;                       // text colour override, e.g. headings
}

export interface MenuScreen {
  title: string;
  subtitle?: string;
  items: MenuItem[];
  footer?: string;
  big?: boolean;                        // large title (start screen)
  onBack?: () => void;                  // ESC
}

/** Next selectable row (actions and options) in a direction, wrapping around. -1 if there is none. */
export function nextSelectable(kinds: readonly string[], cur: number, dir: number): number {
  const n = kinds.length;
  if (n === 0) return -1;
  let i = cur;
  for (let step = 0; step < n; step++) {
    i = (i + dir + n) % n;
    if (kinds[i] === 'action' || kinds[i] === 'option') return i;
  }
  return -1;
}

/** Cycle an option index with wrap-around. */
export function cycleIndex(i: number, dir: number, n: number): number {
  return (((i + dir) % n) + n) % n;
}

const FONT = 'Barlow Condensed, Arial Black, sans-serif';

export class MenuUI {
  /** Time of the last mouse click handled by the menu (lets the game ignore that same click). */
  lastPointerAt = -1000;
  private screen: MenuScreen | null = null;
  private sel = -1;
  private objs: Phaser.GameObjects.GameObject[] = [];
  private texts: (Phaser.GameObjects.Text | undefined)[] = [];
  private swatches: (Phaser.GameObjects.Rectangle[] | undefined)[] = [];
  private rowYs: number[] = [];
  private hl: Phaser.GameObjects.Rectangle | null = null;

  constructor(private scene: Phaser.Scene, private cx: number, private cy: number, private width: number) {}

  isOpen(): boolean {
    return this.screen !== null;
  }

  open(screen: MenuScreen): void {
    this.clear();
    this.screen = screen;
    this.sel = nextSelectable(screen.items.map((i) => i.kind), -1, 1);
    this.build();
  }

  close(): void {
    this.clear();
    this.screen = null;
  }

  move(dir: number): void {
    const s = this.screen;
    if (!s) return;
    this.sel = nextSelectable(s.items.map((i) => i.kind), this.sel, dir);
    this.refresh();
  }

  left(): void {
    const it = this.screen?.items[this.sel];
    if (it && it.kind === 'option') it.onLeft?.();
    this.refresh();
  }

  right(): void {
    const it = this.screen?.items[this.sel];
    if (it && it.kind === 'option') it.onRight?.();
    this.refresh();
  }

  activate(): void {
    const s = this.screen;
    if (!s) return;
    const it = s.items[this.sel];
    if (!it) return;
    if (it.kind === 'action') it.onActivate?.();
    else if (it.kind === 'option') it.onRight?.();
    if (this.screen === s) this.refresh();        // the action may have opened another screen
  }

  back(): void {
    this.screen?.onBack?.();
  }

  /** Re-reads every label (option values, kit swatches) and moves the highlight. */
  refresh(): void {
    const s = this.screen;
    if (!s) return;
    s.items.forEach((it, i) => {
      const t = this.texts[i];
      if (!t) return;
      const label = it.label();
      if (t.text !== label) t.setText(label);
      if (it.kind !== 'info') t.setColor(i === this.sel ? '#ffd23f' : it.color ?? '#ffffff');
      const sw = this.swatches[i];
      if (sw && it.swatch) {
        const cols = it.swatch();
        sw.forEach((r, k) => r.setFillStyle(cols[k] ?? 0x000000));
      }
    });
    if (this.hl) {
      if (this.sel >= 0) this.hl.setPosition(this.cx, this.rowYs[this.sel]).setVisible(true);
      else this.hl.setVisible(false);
    }
  }

  private clear(): void {
    this.objs.forEach((o) => o.destroy());
    this.objs = [];
    this.texts = [];
    this.swatches = [];
    this.rowYs = [];
    this.hl = null;
  }

  private build(): void {
    const s = this.screen!;
    const sc = this.scene;
    const cx = this.cx;
    const heights = s.items.map((it) => (it.kind === 'spacer' ? 12 : it.kind === 'info' ? 24 : 36));
    const titleH = s.big ? 96 : 52;
    const subH = s.subtitle ? 28 : 0;
    const total = 28 + titleH + subH + heights.reduce((a, b) => a + b, 0) + (s.footer ? 44 : 18);
    const top = this.cy - total / 2;
    const add = <T extends Phaser.GameObjects.GameObject>(o: T): T => { this.objs.push(o); return o; };

    // the backdrop swallows clicks so nothing underneath reacts
    add(sc.add.rectangle(cx, this.cy, 3000, 3000, 0x000000, 0.72).setDepth(90).setInteractive());
    add(sc.add.rectangle(cx, this.cy, this.width, total, 0x0b1b2b, 0.96).setStrokeStyle(3, 0xffd23f).setDepth(91));
    add(sc.add.text(cx, top + 16, s.title, {
      fontFamily: FONT, fontSize: s.big ? '56px' : '34px', color: '#ffd23f', stroke: '#000000', strokeThickness: s.big ? 7 : 5,
    }).setOrigin(0.5, 0).setDepth(93));
    if (s.subtitle) {
      add(sc.add.text(cx, top + 16 + (s.big ? 68 : 42), s.subtitle, {
        fontFamily: FONT, fontSize: '16px', color: '#cfd8e3', stroke: '#000000', strokeThickness: 3,
      }).setOrigin(0.5, 0).setDepth(93));
    }
    this.hl = add(sc.add.rectangle(cx, top, this.width - 40, 32, 0xffd23f, 0.18).setStrokeStyle(2, 0xffd23f).setDepth(92).setVisible(false));

    let y = top + 28 + titleH + subH;
    s.items.forEach((it, idx) => {
      const h = heights[idx];
      const rowY = y + h / 2;
      this.rowYs[idx] = rowY;
      y += h;
      if (it.kind === 'spacer') return;
      const info = it.kind === 'info';
      this.texts[idx] = add(sc.add.text(cx, rowY, it.label(), {
        fontFamily: FONT, fontSize: info ? '17px' : '24px', color: it.color ?? (info ? '#dbe6f2' : '#ffffff'),
        stroke: '#000000', strokeThickness: info ? 2 : 3, align: 'center',
      }).setOrigin(0.5).setDepth(93));
      if (it.swatch) {
        const cols = it.swatch();
        this.swatches[idx] = cols.map((c, k) =>
          add(sc.add.rectangle(cx + this.width / 2 - 80 + k * 18, rowY, 14, 14, c).setStrokeStyle(1, 0xffffff, 0.7).setDepth(93)));
      }
      if (!info) {
        const hit = add(sc.add.rectangle(cx, rowY, this.width - 30, h, 0xffffff, 0.001).setDepth(94).setInteractive({ useHandCursor: true }));
        hit.on('pointerover', () => {
          if (this.screen !== s) return;
          this.sel = idx;
          this.refresh();
        });
        hit.on('pointerdown', (p: Phaser.Input.Pointer) => {
          if (this.screen !== s) return;
          this.lastPointerAt = sc.time.now;
          this.sel = idx;
          if (it.kind === 'option') {
            if (p.worldX < cx) this.left(); else this.right();     // click the left / right half to change a value
          } else {
            this.activate();
          }
        });
      }
    });
    if (s.footer) {
      add(sc.add.text(cx, top + total - 30, s.footer, {
        fontFamily: FONT, fontSize: '14px', color: '#06d6a0', stroke: '#000000', strokeThickness: 3,
      }).setOrigin(0.5, 0).setDepth(93));
    }
    this.refresh();
  }
}
