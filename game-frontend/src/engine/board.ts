import { GAME_CONFIG } from '../../config';
import { audio } from '../audio';
import { perfManager } from '../performance';
import { SKINS } from '../skins';
import { MoveRecord, SkinId, Vehicle } from '../types';

export interface BoardCallbacks {
  onMove: (move: MoveRecord, totalMoves: number) => void;
  onWin: () => void;
}

interface DragState {
  vehicleIndex: number;
  startPointerX: number;
  startPointerY: number;
  origX: number;
  origY: number;
  minPos: number;
  maxPos: number;
  currentPos: number;
}

export class ParkingBoard {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private staticCanvas: HTMLCanvasElement;
  private staticCtx: CanvasRenderingContext2D;

  private vehicles: Vehicle[] = [];
  private skinId: SkinId = 'luxury_garage';
  private colorBlind = false;
  private callbacks: BoardCallbacks;

  private boardPx = 300;
  private cellPx = 50;
  private paddingPx = 8;
  private dpr = 1;
  private dirty = true;
  private staticDirty = true;
  private rafId: number | null = null;

  private drag: DragState | null = null;
  private hintMove: MoveRecord | null = null;
  private winAnimating = false;
  private targetEscapeOffset = 0;

  constructor(canvas: HTMLCanvasElement, callbacks: BoardCallbacks) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;

    this.staticCanvas = document.createElement('canvas');
    const sCtx = this.staticCanvas.getContext('2d', { alpha: false });
    if (!sCtx) throw new Error('Offscreen Canvas 2D context unavailable');
    this.staticCtx = sCtx;

    this.callbacks = callbacks;
    this.bindEvents();
  }

  public setLevel(vehicles: Vehicle[], skinId: SkinId, colorBlind: boolean): void {
    this.vehicles = vehicles.map((v) => ({ ...v }));
    this.skinId = skinId;
    this.colorBlind = colorBlind;
    this.hintMove = null;
    this.winAnimating = false;
    this.targetEscapeOffset = 0;
    this.drag = null;
    this.staticDirty = true;
    this.dirty = true;
    this.startLoop();
  }

  public setSkin(skinId: SkinId): void {
    this.skinId = skinId;
    this.staticDirty = true;
    this.dirty = true;
  }

  public setColorBlind(enabled: boolean): void {
    this.colorBlind = enabled;
    this.dirty = true;
  }

  public setHint(move: MoveRecord | null): void {
    this.hintMove = move;
    this.dirty = true;
  }

  public applyMove(move: MoveRecord): void {
    const v = this.vehicles.find((item) => item.id === move.vehicleId);
    if (!v) return;
    v.x = move.toX;
    v.y = move.toY;
    if (v.isMystery && !v.revealed) {
      v.revealed = true;
    }
    this.hintMove = null;
    this.dirty = true;
  }

  public getVehicles(): Vehicle[] {
    return this.vehicles.map((v) => ({ ...v }));
  }

  public resize(containerWidth: number, containerHeight: number): void {
    const size = Math.max(220, Math.min(containerWidth, containerHeight, 520));
    this.dpr = perfManager.getMaxDpr();
    this.boardPx = Math.floor(size);
    this.paddingPx = Math.max(6, Math.floor(this.boardPx * 0.025));
    this.cellPx = (this.boardPx - this.paddingPx * 2) / GAME_CONFIG.gridSize;

    this.canvas.width = Math.floor(this.boardPx * this.dpr);
    this.canvas.height = Math.floor(this.boardPx * this.dpr);
    this.canvas.style.width = `${this.boardPx}px`;
    this.canvas.style.height = `${this.boardPx}px`;

    this.staticCanvas.width = this.canvas.width;
    this.staticCanvas.height = this.canvas.height;

    this.staticDirty = true;
    this.dirty = true;
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
  }

  private bindEvents(): void {
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
  }

  private getBoardCoords(clientX: number, clientY: number): { gx: number; gy: number; px: number; py: number } {
    const rect = this.canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const gx = (px - this.paddingPx) / this.cellPx;
    const gy = (py - this.paddingPx) / this.cellPx;
    return { gx, gy, px, py };
  }

  private computeBounds(vehicleIndex: number): { minPos: number; maxPos: number } {
    const v = this.vehicles[vehicleIndex];
    const grid = new Int8Array(36).fill(-1);
    for (let i = 0; i < this.vehicles.length; i++) {
      if (i === vehicleIndex) continue;
      const other = this.vehicles[i];
      for (let k = 0; k < other.length; k++) {
        const cx = other.orientation === 'H' ? other.x + k : other.x;
        const cy = other.orientation === 'V' ? other.y + k : other.y;
        grid[cy * 6 + cx] = i;
      }
    }

    const pos = v.orientation === 'H' ? v.x : v.y;
    let minPos = pos;
    while (minPos > 0) {
      const checkX = v.orientation === 'H' ? minPos - 1 : v.x;
      const checkY = v.orientation === 'V' ? minPos - 1 : v.y;
      if (grid[checkY * 6 + checkX] !== -1) break;
      minPos--;
    }

    let maxPos = pos;
    while (maxPos + v.length < GAME_CONFIG.gridSize) {
      const checkX = v.orientation === 'H' ? maxPos + v.length : v.x;
      const checkY = v.orientation === 'V' ? maxPos + v.length : v.y;
      if (grid[checkY * 6 + checkX] !== -1) break;
      maxPos++;
    }

    return { minPos, maxPos };
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (this.winAnimating) return;
    audio.unlock();
    const { gx, gy, px, py } = this.getBoardCoords(e.clientX, e.clientY);
    const cellX = Math.floor(gx);
    const cellY = Math.floor(gy);
    if (cellX < 0 || cellX >= 6 || cellY < 0 || cellY >= 6) return;

    const idx = this.vehicles.findIndex((v) => {
      if (v.orientation === 'H') {
        return cellY === v.y && cellX >= v.x && cellX < v.x + v.length;
      }
      return cellX === v.x && cellY >= v.y && cellY < v.y + v.length;
    });

    if (idx === -1) return;
    const v = this.vehicles[idx];
    const { minPos, maxPos } = this.computeBounds(idx);

    this.drag = {
      vehicleIndex: idx,
      startPointerX: px,
      startPointerY: py,
      origX: v.x,
      origY: v.y,
      minPos,
      maxPos,
      currentPos: v.orientation === 'H' ? v.x : v.y
    };
    this.canvas.setPointerCapture(e.pointerId);
    audio.play(v.isTarget ? 'engine' : 'tap');
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.drag || this.winAnimating) return;
    const { px, py } = this.getBoardCoords(e.clientX, e.clientY);
    const v = this.vehicles[this.drag.vehicleIndex];
    const deltaPx = v.orientation === 'H' ? px - this.drag.startPointerX : py - this.drag.startPointerY;
    const deltaCells = deltaPx / this.cellPx;
    const origPos = v.orientation === 'H' ? this.drag.origX : this.drag.origY;
    const clamped = Math.max(this.drag.minPos, Math.min(this.drag.maxPos, origPos + deltaCells));

    if (Math.abs(clamped - this.drag.currentPos) > 0.01) {
      this.drag.currentPos = clamped;
      this.dirty = true;
    }
  };

  private onPointerUp = (): void => {
    if (!this.drag || this.winAnimating) return;
    const v = this.vehicles[this.drag.vehicleIndex];
    const snapped = Math.round(this.drag.currentPos);
    const origPos = v.orientation === 'H' ? this.drag.origX : this.drag.origY;

    if (snapped !== origPos) {
      const move: MoveRecord = {
        vehicleId: v.id,
        fromX: v.x,
        fromY: v.y,
        toX: v.orientation === 'H' ? snapped : v.x,
        toY: v.orientation === 'V' ? snapped : v.y
      };
      v.x = move.toX;
      v.y = move.toY;
      if (v.isMystery && !v.revealed) {
        v.revealed = true;
      }
      this.hintMove = null;
      audio.play('slide');
      audio.vibrate(12);
      this.callbacks.onMove(move, 1);

      if (v.isTarget && v.x === GAME_CONFIG.gridSize - v.length) {
        this.winAnimating = true;
        this.targetEscapeOffset = 0;
        audio.play('exit');
        audio.vibrate([25, 30, 40]);
      }
    } else {
      audio.play('stop');
    }

    this.drag = null;
    this.dirty = true;
  };

  private startLoop(): void {
    if (this.rafId !== null) return;
    const tick = (ts: number) => {
      perfManager.recordFrame(ts);
      if (this.winAnimating) {
        this.targetEscapeOffset += 0.16;
        this.dirty = true;
        if (this.targetEscapeOffset >= 2.2) {
          this.winAnimating = false;
          this.render();
          this.callbacks.onWin();
          this.rafId = null;
          return;
        }
      }
      if (this.dirty || this.hintMove) {
        this.render();
        this.dirty = false;
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private renderStatic(): void {
    const s = SKINS[this.skinId];
    const ctx = this.staticCtx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Board background
    ctx.fillStyle = s.boardBg;
    ctx.fillRect(0, 0, this.boardPx, this.boardPx);

    // Border
    ctx.strokeStyle = s.boardBorder;
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, this.boardPx - 3, this.boardPx - 3);

    // Grid cells
    for (let r = 0; r < GAME_CONFIG.gridSize; r++) {
      for (let c = 0; c < GAME_CONFIG.gridSize; c++) {
        const x = this.paddingPx + c * this.cellPx + 2;
        const y = this.paddingPx + r * this.cellPx + 2;
        const w = this.cellPx - 4;
        ctx.fillStyle = s.cellBg;
        ctx.fillRect(x, y, w, w);
        ctx.strokeStyle = s.gridLine;
        ctx.lineWidth = 1;
        ctx.strokeRect(x, y, w, w);
      }
    }

    // Exit gate marker on right edge of exitRow
    const exitY = this.paddingPx + GAME_CONFIG.exitRow * this.cellPx;
    ctx.fillStyle = s.exitGlow;
    ctx.fillRect(this.boardPx - 6, exitY + 4, 6, this.cellPx - 8);

    ctx.restore();
    this.staticDirty = false;
  }

  private render(): void {
    if (this.staticDirty) {
      this.renderStatic();
    }

    const ctx = this.ctx;
    ctx.drawImage(this.staticCanvas, 0, 0);

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    const quality = perfManager.getProfile();
    const skin = SKINS[this.skinId];

    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      let drawGridX = v.x;
      let drawGridY = v.y;

      if (this.drag && this.drag.vehicleIndex === i) {
        if (v.orientation === 'H') drawGridX = this.drag.currentPos;
        else drawGridY = this.drag.currentPos;
      }
      if (v.isTarget && this.winAnimating) {
        drawGridX += this.targetEscapeOffset;
      }

      const margin = Math.max(3, this.cellPx * 0.08);
      const x = this.paddingPx + drawGridX * this.cellPx + margin;
      const y = this.paddingPx + drawGridY * this.cellPx + margin;
      const w = (v.orientation === 'H' ? v.length : 1) * this.cellPx - margin * 2;
      const h = (v.orientation === 'V' ? v.length : 1) * this.cellPx - margin * 2;
      const radius = Math.min(12, this.cellPx * 0.22);

      const isHiddenMystery = Boolean(v.isMystery && !v.revealed);
      const baseColor = isHiddenMystery ? '#2B2F55' : v.isTarget ? skin.targetColor : v.color;

      // 1. Ground shadow
      if (quality !== 'low') {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
        this.roundRect(ctx, x + 2, y + 5, w, h, radius);
        ctx.fill();
      }

      // 2. Tires (4 wheels)
      ctx.fillStyle = '#0F172A';
      const wheelW = Math.max(4, this.cellPx * 0.14);
      const wheelH = Math.max(3, this.cellPx * 0.09);
      if (v.orientation === 'H') {
        ctx.fillRect(x + w * 0.14, y - 2, wheelW, wheelH);
        ctx.fillRect(x + w * 0.72, y - 2, wheelW, wheelH);
        ctx.fillRect(x + w * 0.14, y + h - wheelH + 2, wheelW, wheelH);
        ctx.fillRect(x + w * 0.72, y + h - wheelH + 2, wheelW, wheelH);
      } else {
        ctx.fillRect(x - 2, y + h * 0.14, wheelH, wheelW);
        ctx.fillRect(x - 2, y + h * 0.72, wheelH, wheelW);
        ctx.fillRect(x + w - wheelH + 2, y + h * 0.14, wheelH, wheelW);
        ctx.fillRect(x + w - wheelH + 2, y + h * 0.72, wheelH, wheelW);
      }

      // 3. 3D Lower Chassis / Extruded Sidewall
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      this.roundRect(ctx, x, y + 3, w, h, radius);
      ctx.fill();

      // 4. Main Car Body with 3D Gradient
      if (quality === 'low') {
        ctx.fillStyle = baseColor;
      } else {
        const grad = ctx.createLinearGradient(x, y, x, y + h);
        grad.addColorStop(0, baseColor);
        grad.addColorStop(0.7, baseColor);
        grad.addColorStop(1, '#0B1026');
        ctx.fillStyle = grad;
      }
      this.roundRect(ctx, x, y, w, h - 2, radius);
      ctx.fill();

      // 5. Specular Top Edge Highlight
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
      ctx.lineWidth = 1.2;
      this.roundRect(ctx, x + 1, y + 1, w - 2, h - 4, Math.max(2, radius - 1));
      ctx.stroke();

      // 6. Recessed Cabin & Windshields
      const cabPadX = v.orientation === 'H' ? w * 0.2 : w * 0.16;
      const cabPadY = v.orientation === 'H' ? h * 0.16 : h * 0.2;
      const cabW = w - cabPadX * 2;
      const cabH = h - 2 - cabPadY * 2;

      ctx.fillStyle = isHiddenMystery ? 'rgba(255, 255, 255, 0.12)' : 'rgba(11, 16, 38, 0.78)';
      this.roundRect(ctx, x + cabPadX, y + cabPadY, cabW, cabH, radius * 0.55);
      ctx.fill();

      // Roof panel inside cabin
      if (!isHiddenMystery) {
        ctx.fillStyle = baseColor;
        const roofInset = Math.max(3, this.cellPx * 0.08);
        if (v.orientation === 'H') {
          this.roundRect(ctx, x + cabPadX + roofInset * 1.3, y + cabPadY + 2, Math.max(4, cabW - roofInset * 2.6), Math.max(4, cabH - 4), radius * 0.35);
        } else {
          this.roundRect(ctx, x + cabPadX + 2, y + cabPadY + roofInset * 1.3, Math.max(4, cabW - 4), Math.max(4, cabH - roofInset * 2.6), radius * 0.35);
        }
        ctx.fill();
      }

      // 7. Headlights & Taillights
      const lightSize = Math.max(3, this.cellPx * 0.09);
      if (v.orientation === 'H') {
        ctx.fillStyle = '#FEF08A';
        ctx.fillRect(x + w - 4, y + h * 0.2, 3, lightSize);
        ctx.fillRect(x + w - 4, y + h * 0.75 - lightSize, 3, lightSize);
        ctx.fillStyle = '#EF4444';
        ctx.fillRect(x + 1, y + h * 0.2, 3, lightSize);
        ctx.fillRect(x + 1, y + h * 0.75 - lightSize, 3, lightSize);
      } else {
        ctx.fillStyle = '#FEF08A';
        ctx.fillRect(x + w * 0.2, y + h - 5, lightSize, 3);
        ctx.fillRect(x + w * 0.75 - lightSize, y + h - 5, lightSize, 3);
        ctx.fillStyle = '#EF4444';
        ctx.fillRect(x + w * 0.2, y + 1, lightSize, 3);
        ctx.fillRect(x + w * 0.75 - lightSize, y + 1, lightSize, 3);
      }

      // 8. Target / Mystery / Color-Blind Labels
      if (v.isTarget) {
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `bold ${Math.floor(this.cellPx * 0.3)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('EXIT', x + w / 2, y + h / 2 - 1);
      } else if (isHiddenMystery) {
        ctx.fillStyle = '#FFC83D';
        ctx.font = `bold ${Math.floor(this.cellPx * 0.38)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('?', x + w / 2, y + h / 2 - 1);
      } else if (this.colorBlind && v.symbol) {
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `bold ${Math.floor(this.cellPx * 0.3)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(v.symbol, x + w / 2, y + h / 2 - 1);
      }

      // Hint highlight
      if (this.hintMove && this.hintMove.vehicleId === v.id) {
        ctx.strokeStyle = '#2EE59D';
        ctx.lineWidth = 3;
        this.roundRect(ctx, x - 2, y - 2, w + 4, h + 4, radius + 2);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}
