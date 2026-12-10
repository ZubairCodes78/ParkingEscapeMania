import { GAME_CONFIG } from '../config';
import { audio } from './audio';
import { adsBridge } from './bridge';
import { ParkingBoard3D } from './engine/board3d';
import { generateLevel } from './engine/generator';
import { solvePuzzle } from './engine/solver';
import { icon } from './icons';
import { perfManager } from './performance';
import { MODES, SKINS } from './skins';
import { canClaimDailyReward, getTodayDateString, loadSave, resetSave, saveGame } from './storage';
import { GameModeId, MoveRecord, PuzzleLevel, SaveData, SkinId } from './types';

type ScreenName = 'splash' | 'home' | 'levels' | 'game';

class GameApp {
  private root: HTMLElement;
  private save: SaveData;
  private screen: ScreenName = 'splash';
  private activeMode: GameModeId = 'classic';
  private activeLevelNum = 1;
  private levelPage = 0;

  private currentPuzzle: PuzzleLevel | null = null;
  private board: ParkingBoard3D | null = null;
  private moveHistory: MoveRecord[] = [];
  private timerSec = 0;
  private timerInterval: number | null = null;
  private isPaused = false;
  private modalHtml: string | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    this.save = loadSave();
    audio.setSettings(this.save.settings.sound, this.save.settings.music, this.save.settings.vibration);
    perfManager.setSetting(this.save.settings.quality);

    this.bindGlobalEvents();
    this.render();

    window.setTimeout(() => {
      if (this.screen === 'splash') {
        this.screen = 'home';
        this.render();
        adsBridge.showBanner();
      }
    }, 950);
  }

  private bindGlobalEvents(): void {
    window.addEventListener('gamebridge:banner', (e: Event) => {
      const detail = (e as CustomEvent<{ visible: boolean; height: number }>).detail;
      const h = detail?.visible ? detail.height : 0;
      adsBridge.setBannerHeight(h);
      document.documentElement.style.setProperty('--banner-h', `${h}px`);
      this.resizeBoard();
    });

    window.addEventListener('gamebridge:back', () => this.handleBack());

    window.addEventListener('gamebridge:pause', () => {
      if (this.screen === 'game' && !this.isPaused) {
        this.openPauseModal();
      }
    });

    window.addEventListener('resize', () => this.resizeBoard());
  }

  private handleBack(): void {
    if (this.modalHtml) {
      this.closeModal();
      return;
    }
    if (this.screen === 'game') {
      this.openPauseModal();
      return;
    }
    if (this.screen === 'levels') {
      this.screen = 'home';
      this.render();
      return;
    }
    if (this.screen === 'home') {
      this.openExitConfirmModal();
    }
  }

  private showToast(msg: string): void {
    const existing = document.querySelector('.toast');
    if (existing) existing.remove();
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    document.body.appendChild(el);
    window.setTimeout(() => el.remove(), 2000);
  }

  private spawnConfetti(): void {
    const colors = ['#7C5CFF', '#2EE59D', '#FFC83D', '#FF4D67', '#22D3EE'];
    const count = perfManager.getProfile() === 'low' ? 14 : 32;
    for (let i = 0; i < count; i++) {
      const c = document.createElement('div');
      c.className = 'confetti-piece';
      c.style.left = `${Math.random() * 100}%`;
      c.style.background = colors[i % colors.length];
      c.style.animationDelay = `${Math.random() * 0.4}s`;
      document.body.appendChild(c);
      window.setTimeout(() => c.remove(), 2600);
    }
  }

  private resizeBoard(): void {
    if (!this.board) return;
    const wrap = document.getElementById('board-wrap');
    if (wrap) {
      this.board.resize(wrap.clientWidth, wrap.clientHeight);
    }
  }

  private persist(): void {
    saveGame(this.save);
  }

  private render(): void {
    if (this.screen === 'splash') this.renderSplash();
    else if (this.screen === 'home') this.renderHome();
    else if (this.screen === 'levels') this.renderLevels();
    else this.renderGame();

    if (this.modalHtml) {
      const backdrop = document.createElement('div');
      backdrop.className = 'modal-backdrop';
      backdrop.innerHTML = this.modalHtml;
      this.root.appendChild(backdrop);
      this.bindModalEvents(backdrop);
    }
  }

  private renderSplash(): void {
    this.root.innerHTML = `
      <div class="splash-screen">
        <div class="splash-car">
          <svg width="96" height="54" viewBox="0 0 96 54" fill="none">
            <rect x="6" y="14" width="84" height="28" rx="10" fill="#FF3B5C"/>
            <rect x="22" y="19" width="46" height="18" rx="5" fill="#0B1026" fill-opacity="0.8"/>
            <rect x="84" y="18" width="5" height="6" rx="1" fill="#FEF08A"/>
            <rect x="84" y="30" width="5" height="6" rx="1" fill="#FEF08A"/>
            <rect x="20" y="9" width="14" height="5" rx="2" fill="#0F172A"/>
            <rect x="60" y="9" width="14" height="5" rx="2" fill="#0F172A"/>
            <rect x="20" y="42" width="14" height="5" rx="2" fill="#0F172A"/>
            <rect x="60" y="42" width="14" height="5" rx="2" fill="#0F172A"/>
          </svg>
        </div>
        <h1 class="brand-title" style="font-size:26px">PARKING ESCAPE MANIA</h1>
        <p style="margin:0;color:#94A3B8;font-size:13px">Loading Garage...</p>
      </div>
    `;
  }

  private renderHome(): void {
    this.stopTimer();
    if (this.board) {
      this.board.destroy();
      this.board = null;
    }

    const dailyAvailable = canClaimDailyReward(this.save);
    const modeCards = (Object.keys(MODES) as GameModeId[])
      .map((id) => {
        const m = MODES[id];
        const prog = this.save.modes[id];
        const completedCount = Object.keys(prog.completedLevels).length;
        const pct = Math.min(100, Math.round((completedCount / 50) * 100));
        return `
          <div class="mode-card" data-mode="${id}">
            <div class="mode-card-top">
              <span class="mode-badge" style="background:${m.accent}28;color:${m.accent}">${m.badge}</span>
              <span style="font-size:12px;color:#94A3B8;font-weight:700">Lvl ${prog.currentLevel}</span>
            </div>
            <h3 class="mode-title">${m.name}</h3>
            <p class="mode-desc">${m.description}</p>
            <div class="progress-track">
              <div class="progress-fill" style="width:${pct}%;background:${m.accent}"></div>
            </div>
          </div>
        `;
      })
      .join('');

    this.root.innerHTML = `
      <div class="screen">
        <div class="header-bar">
          <h1 class="brand-title">PARKING ESCAPE</h1>
          <div style="display:flex;align-items:center;gap:8px;">
            <div class="pill pill-gold">${icon('coins', 16)} ${this.save.coins}</div>
            <button class="btn btn-icon" id="btn-settings" aria-label="Settings">${icon('settings', 20)}</button>
          </div>
        </div>
        <button class="btn btn-primary btn-play-hero" id="btn-quick-play">
          ${icon('play', 20)} PLAY CLASSIC (LVL ${this.save.modes.classic.currentLevel})
        </button>
        <button class="btn ${dailyAvailable ? 'btn-warning' : ''}" id="btn-daily">
          ${icon('gift', 18)} ${dailyAvailable ? 'Claim Daily Reward' : 'Daily Reward Claimed'}
        </button>
        <div class="mode-grid">${modeCards}</div>
      </div>
    `;

    document.getElementById('btn-quick-play')?.addEventListener('click', () => {
      audio.play('tap');
      this.startLevel('classic', this.save.modes.classic.currentLevel);
    });

    this.root.querySelectorAll('.mode-card').forEach((el) => {
      el.addEventListener('click', () => {
        audio.play('tap');
        this.activeMode = el.getAttribute('data-mode') as GameModeId;
        this.levelPage = Math.floor((this.save.modes[this.activeMode].currentLevel - 1) / 25);
        this.screen = 'levels';
        this.render();
      });
    });

    document.getElementById('btn-daily')?.addEventListener('click', () => {
      audio.play('tap');
      this.openDailyModal();
    });

    document.getElementById('btn-settings')?.addEventListener('click', () => {
      audio.play('tap');
      this.openSettingsModal();
    });
  }

  private renderLevels(): void {
    const mode = MODES[this.activeMode];
    const prog = this.save.modes[this.activeMode];
    const startLvl = this.levelPage * 25 + 1;
    const endLvl = Math.min(GAME_CONFIG.maxLevel, startLvl + 24);

    let cells = '';
    for (let l = startLvl; l <= endLvl; l++) {
      const stars = prog.completedLevels[l] || 0;
      const unlocked = l <= prog.currentLevel;
      const isCurr = l === prog.currentLevel;
      const starsHtml = unlocked
        ? `<div style="display:flex;gap:2px;color:#FFC83D">${[1, 2, 3]
            .map((s) => icon(s <= stars ? 'star' : 'starOutline', 11))
            .join('')}</div>`
        : icon('lock', 13);
      cells += `
        <div class="level-cell ${unlocked ? '' : 'locked'} ${isCurr ? 'current' : ''}" data-lvl="${l}">
          <div>${l}</div>
          ${starsHtml}
        </div>
      `;
    }

    this.root.innerHTML = `
      <div class="screen">
        <div class="header-bar">
          <button class="btn btn-icon" id="btn-back-home" aria-label="Back">${icon('back', 20)}</button>
          <h2 class="brand-title" style="font-size:17px">${mode.name}</h2>
          <button class="btn btn-icon" id="btn-skins" aria-label="Skins">${icon('skin', 20)}</button>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <button class="btn" id="btn-prev-page" ${this.levelPage === 0 ? 'disabled' : ''}>${icon('back', 16)} Prev</button>
          <span style="font-size:13px;font-weight:700">Levels ${startLvl} - ${endLvl}</span>
          <button class="btn" id="btn-next-page" ${endLvl >= GAME_CONFIG.maxLevel ? 'disabled' : ''}>Next ${icon('next', 16)}</button>
        </div>
        <div class="level-grid">${cells}</div>
      </div>
    `;

    document.getElementById('btn-back-home')?.addEventListener('click', () => {
      audio.play('tap');
      this.screen = 'home';
      this.render();
    });

    document.getElementById('btn-skins')?.addEventListener('click', () => {
      audio.play('tap');
      this.openSkinsModal();
    });

    document.getElementById('btn-prev-page')?.addEventListener('click', () => {
      if (this.levelPage > 0) {
        this.levelPage--;
        this.renderLevels();
      }
    });

    document.getElementById('btn-next-page')?.addEventListener('click', () => {
      if ((this.levelPage + 1) * 25 < GAME_CONFIG.maxLevel) {
        this.levelPage++;
        this.renderLevels();
      }
    });

    this.root.querySelectorAll('.level-cell').forEach((el) => {
      el.addEventListener('click', () => {
        const lvl = Number(el.getAttribute('data-lvl'));
        if (lvl <= prog.currentLevel) {
          audio.play('tap');
          this.startLevel(this.activeMode, lvl);
        } else {
          this.showToast('Complete previous levels to unlock');
        }
      });
    });
  }

  private openSkinsModal(): void {
    const mode = MODES[this.activeMode];
    const prog = this.save.modes[this.activeMode];
    const cards = mode.skins
      .map((sId) => {
        const s = SKINS[sId];
        const unlocked = this.save.unlockedSkins.includes(sId);
        const active = prog.selectedSkin === sId;
        return `
          <div class="skin-preview-card ${active ? 'active' : ''}" data-skin="${sId}">
            <div class="skin-swatch" style="background:${s.boardBg};border:2px solid ${s.boardBorder}">
              <div style="width:28px;height:14px;border-radius:4px;background:${s.targetColor}"></div>
            </div>
            <div style="flex:1">
              <div style="font-weight:800;font-size:14px">${s.name}</div>
              <div style="font-size:12px;color:#94A3B8">${s.subtitle}</div>
              <div style="font-size:11px;font-weight:700;margin-top:3px;color:${active ? '#2EE59D' : '#FFC83D'}">
                ${unlocked ? (active ? 'Selected' : 'Tap to Equip') : `Unlock: ${GAME_CONFIG.skinUnlockCost} Coins or Ad`}
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    this.modalHtml = `
      <div class="modal-card">
        <h3 class="modal-title">${mode.name} Skins</h3>
        ${cards}
        <button class="btn btn-primary" id="m-close">Done</button>
      </div>
    `;
    this.render();

    this.root.querySelectorAll('.skin-preview-card').forEach((el) => {
      el.addEventListener('click', () => {
        const skinId = el.getAttribute('data-skin') as SkinId;
        this.handleSkinClick(skinId);
      });
    });
  }

  private handleSkinClick(skinId: SkinId): void {
    if (this.save.unlockedSkins.includes(skinId)) {
      this.save.modes[this.activeMode].selectedSkin = skinId;
      this.persist();
      audio.play('tap');
      this.openSkinsModal();
      return;
    }

    this.modalHtml = `
      <div class="modal-card">
        <h3 class="modal-title">Unlock ${SKINS[skinId].name}</h3>
        <p style="margin:0;text-align:center;color:#94A3B8;font-size:13px">
          Unlock with ${GAME_CONFIG.skinUnlockCost} coins or watch a rewarded ad.
        </p>
        <button class="btn btn-warning" id="m-unlock-coins" ${this.save.coins < GAME_CONFIG.skinUnlockCost ? 'disabled' : ''}>
          ${icon('coins', 16)} Unlock (${GAME_CONFIG.skinUnlockCost} Coins)
        </button>
        <button class="btn btn-primary" id="m-unlock-ad">${icon('ad', 16)} Watch Rewarded Ad</button>
        <button class="btn" id="m-close">Cancel</button>
      </div>
    `;
    this.render();

    document.getElementById('m-unlock-coins')?.addEventListener('click', () => {
      if (this.save.coins >= GAME_CONFIG.skinUnlockCost) {
        this.save.coins -= GAME_CONFIG.skinUnlockCost;
        this.save.unlockedSkins.push(skinId);
        this.save.modes[this.activeMode].selectedSkin = skinId;
        this.persist();
        audio.play('unlock');
        this.openSkinsModal();
      }
    });

    document.getElementById('m-unlock-ad')?.addEventListener('click', async () => {
      const ok = await adsBridge.showRewarded();
      if (ok) {
        this.save.unlockedSkins.push(skinId);
        this.save.modes[this.activeMode].selectedSkin = skinId;
        this.persist();
        audio.play('unlock');
        this.openSkinsModal();
      } else {
        this.showToast('Ad unavailable');
        this.closeModal();
      }
    });
  }

  private startLevel(mode: GameModeId, levelNum: number): void {
    this.activeMode = mode;
    this.activeLevelNum = levelNum;
    this.currentPuzzle = generateLevel(mode, levelNum);
    this.moveHistory = [];
    this.isPaused = false;
    this.screen = 'game';
    this.render();

    if (mode === 'timerush' && this.currentPuzzle.timeLimitSec) {
      this.timerSec = this.currentPuzzle.timeLimitSec;
      this.startTimer();
    } else {
      this.stopTimer();
    }
  }

  private startTimer(): void {
    this.stopTimer();
    this.timerInterval = window.setInterval(() => {
      if (this.isPaused) return;
      this.timerSec--;
      const timerEl = document.getElementById('hud-timer');
      if (timerEl) timerEl.textContent = `${this.timerSec}s`;
      if (this.timerSec <= 0) {
        this.stopTimer();
        this.openTimeUpModal();
      }
    }, 1000);
  }

  private stopTimer(): void {
    if (this.timerInterval !== null) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
  }

  private renderGame(): void {
    if (!this.currentPuzzle) return;
    const skin = this.save.modes[this.activeMode].selectedSkin;
    const mode = MODES[this.activeMode];

    this.root.innerHTML = `
      <div class="screen">
        <div class="header-bar">
          <button class="btn btn-icon" id="btn-game-back" aria-label="Back">${icon('back', 20)}</button>
          <div style="text-align:center">
            <div style="font-size:11px;font-weight:800;color:${mode.accent}">${mode.badge}</div>
            <div style="font-size:14px;font-weight:800">Lvl ${this.activeLevelNum} • <span id="hud-moves">${this.moveHistory.length}</span>/${this.currentPuzzle.minMoves}</div>
          </div>
          <div style="display:flex;align-items:center;gap:6px;">
            ${this.activeMode === 'timerush' ? `<div class="pill" id="hud-timer">${this.timerSec}s</div>` : `<div class="pill pill-gold">${icon('coins', 14)} ${this.save.coins}</div>`}
            <button class="btn btn-icon" id="btn-pause" aria-label="Pause">${icon('pause', 18)}</button>
          </div>
        </div>
        <div class="board-wrap" id="board-wrap">
          <canvas id="game-canvas"></canvas>
        </div>
        <div class="controls-row-5">
          <button class="btn ctrl-btn" id="btn-undo">${icon('undo', 18)}<span>Undo</span></button>
          <button class="btn ctrl-btn" id="btn-restart">${icon('restart', 18)}<span>Restart</span></button>
          <button class="btn btn-primary ctrl-btn" id="btn-hint">${icon('hint', 18)}<span>Hint</span></button>
          <button class="btn btn-success ctrl-btn" id="btn-solution">${icon('solution', 18)}<span>Solve</span></button>
          <button class="btn btn-warning ctrl-btn" id="btn-skip">${icon('skip', 18)}<span>Skip</span></button>
        </div>
      </div>
    `;

    const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    if (this.board) this.board.destroy();
    this.board = new ParkingBoard3D(canvas, {
      onMove: (move) => {
        this.moveHistory.push(move);
        const movesEl = document.getElementById('hud-moves');
        if (movesEl) movesEl.textContent = String(this.moveHistory.length);
      },
      onWin: () => this.handleLevelWin()
    });
    this.board.setLevel(this.currentPuzzle.vehicles, skin, this.save.settings.colorBlind);
    this.resizeBoard();

    document.getElementById('btn-game-back')?.addEventListener('click', () => {
      audio.play('tap');
      this.openPauseModal();
    });

    document.getElementById('btn-pause')?.addEventListener('click', () => {
      audio.play('tap');
      this.openPauseModal();
    });

    document.getElementById('btn-undo')?.addEventListener('click', () => {
      const last = this.moveHistory.pop();
      if (last && this.board) {
        audio.play('tap');
        this.board.applyMove({
          vehicleId: last.vehicleId,
          fromX: last.toX,
          fromY: last.toY,
          toX: last.fromX,
          toY: last.fromY
        });
        const movesEl = document.getElementById('hud-moves');
        if (movesEl) movesEl.textContent = String(this.moveHistory.length);
      } else {
        this.showToast('Nothing to undo');
      }
    });

    document.getElementById('btn-restart')?.addEventListener('click', () => {
      audio.play('tap');
      this.startLevel(this.activeMode, this.activeLevelNum);
    });

    document.getElementById('btn-hint')?.addEventListener('click', () => {
      if (!this.board) return;
      audio.play('tap');
      const solved = solvePuzzle(this.board.getVehicles());
      if (solved.solvable && solved.solution.length > 0) {
        this.board.setHint(solved.solution[0]);
      } else {
        this.showToast('No hint available');
      }
    });

    document.getElementById('btn-solution')?.addEventListener('click', async () => {
      if (!this.board) return;
      audio.play('tap');
      const ok = await adsBridge.showRewarded();
      if (!ok) {
        this.showToast('Ad unavailable');
        return;
      }
      const solved = solvePuzzle(this.board.getVehicles());
      if (solved.solvable && solved.solution.length > 0) {
        const nextMove = solved.solution[0];
        this.board.applyMove(nextMove);
        this.moveHistory.push(nextMove);
        const movesEl = document.getElementById('hud-moves');
        if (movesEl) movesEl.textContent = String(this.moveHistory.length);
      }
    });

    document.getElementById('btn-skip')?.addEventListener('click', async () => {
      audio.play('tap');
      const ok = await adsBridge.showRewarded();
      if (ok) {
        this.advanceLevel();
      } else {
        this.showToast('Ad unavailable');
      }
    });
  }

  private async handleLevelWin(): Promise<void> {
    this.stopTimer();
    audio.play('win');
    this.spawnConfetti();

    const minMoves = this.currentPuzzle?.minMoves || 1;
    const moves = this.moveHistory.length;
    const stars = moves <= minMoves + 1 ? 3 : moves <= minMoves + 4 ? 2 : 1;
    const coinsEarned = 15 + stars * 10;

    const prog = this.save.modes[this.activeMode];
    const prevStars = prog.completedLevels[this.activeLevelNum] || 0;
    prog.completedLevels[this.activeLevelNum] = Math.max(prevStars, stars);
    if (this.activeLevelNum >= prog.currentLevel && prog.currentLevel < GAME_CONFIG.maxLevel) {
      prog.currentLevel = this.activeLevelNum + 1;
    }
    this.save.coins += coinsEarned;
    this.persist();

    await adsBridge.maybeShowInterstitial(this.activeLevelNum);

    const starsHtml = [1, 2, 3]
      .map((s) => icon(s <= stars ? 'star' : 'starOutline', 28))
      .join('');

    this.modalHtml = `
      <div class="modal-card">
        <h3 class="modal-title">Level ${this.activeLevelNum} Complete!</h3>
        <div style="display:flex;justify-content:center;gap:8px;color:#FFC83D">${starsHtml}</div>
        <p style="margin:0;text-align:center;color:#94A3B8;font-size:13px">Moves: ${moves} (Best: ${minMoves})</p>
        <p style="margin:0;text-align:center;color:#2EE59D;font-weight:800;font-size:16px">+${coinsEarned} Coins</p>
        <button class="btn btn-warning" id="m-double-coins">${icon('ad', 18)} Double Coins (+${coinsEarned})</button>
        <button class="btn btn-success" id="m-next-lvl">${icon('next', 18)} NEXT LEVEL</button>
        <div style="display:flex;gap:8px;">
          <button class="btn" id="m-replay" style="flex:1">${icon('restart', 16)} Replay</button>
          <button class="btn" id="m-home" style="flex:1">${icon('home', 16)} Home</button>
        </div>
      </div>
    `;
    this.render();

    document.getElementById('m-double-coins')?.addEventListener('click', async () => {
      const btn = document.getElementById('m-double-coins') as HTMLButtonElement | null;
      if (btn) btn.disabled = true;
      const ok = await adsBridge.showRewarded();
      if (ok) {
        this.save.coins += coinsEarned;
        this.persist();
        audio.play('coin');
        this.showToast(`+${coinsEarned} Bonus Coins!`);
      } else {
        if (btn) btn.disabled = false;
        this.showToast('Ad unavailable');
      }
    });

    document.getElementById('m-next-lvl')?.addEventListener('click', () => {
      this.closeModal();
      this.advanceLevel();
    });
    document.getElementById('m-replay')?.addEventListener('click', () => {
      this.closeModal();
      this.startLevel(this.activeMode, this.activeLevelNum);
    });
    document.getElementById('m-home')?.addEventListener('click', () => {
      this.closeModal();
      this.screen = 'home';
      this.render();
    });
  }

  private advanceLevel(): void {
    const next = Math.min(GAME_CONFIG.maxLevel, this.activeLevelNum + 1);
    const prog = this.save.modes[this.activeMode];
    if (next > prog.currentLevel) prog.currentLevel = next;
    this.persist();
    this.startLevel(this.activeMode, next);
  }

  private openPauseModal(): void {
    this.isPaused = true;
    const s = this.save.settings;
    this.modalHtml = `
      <div class="modal-card">
        <h3 class="modal-title">Game Paused</h3>
        <button class="btn btn-primary" id="m-close">${icon('resume', 18)} Resume</button>
        <button class="btn" id="m-restart">${icon('restart', 18)} Restart</button>
        <div class="setting-row"><span>${icon('soundOn', 16)} Sound</span><button class="btn" id="p-sound">${s.sound ? 'ON' : 'OFF'}</button></div>
        <div class="setting-row"><span>${icon('music', 16)} Music</span><button class="btn" id="p-music">${s.music ? 'ON' : 'OFF'}</button></div>
        <button class="btn" id="m-home">${icon('home', 18)} Home</button>
      </div>
    `;
    this.render();
    document.getElementById('m-restart')?.addEventListener('click', () => {
      this.closeModal();
      this.startLevel(this.activeMode, this.activeLevelNum);
    });
    document.getElementById('p-sound')?.addEventListener('click', () => {
      s.sound = !s.sound;
      audio.setSettings(s.sound, s.music, s.vibration);
      this.persist();
      this.openPauseModal();
    });
    document.getElementById('p-music')?.addEventListener('click', () => {
      s.music = !s.music;
      audio.setSettings(s.sound, s.music, s.vibration);
      this.persist();
      this.openPauseModal();
    });
    document.getElementById('m-home')?.addEventListener('click', () => {
      this.closeModal();
      this.screen = 'home';
      this.render();
    });
  }

  private openTimeUpModal(): void {
    this.isPaused = true;
    this.modalHtml = `
      <div class="modal-card">
        <h3 class="modal-title">Time Up!</h3>
        <button class="btn btn-warning" id="m-extra-time">${icon('ad', 18)} +20s (Rewarded Ad)</button>
        <button class="btn btn-primary" id="m-retry">${icon('restart', 18)} Retry Level</button>
        <button class="btn" id="m-home">${icon('home', 18)} Home</button>
      </div>
    `;
    this.render();
    document.getElementById('m-extra-time')?.addEventListener('click', async () => {
      const ok = await adsBridge.showRewarded();
      if (ok) {
        this.timerSec = 20;
        this.isPaused = false;
        this.closeModal();
        this.startTimer();
      } else {
        this.showToast('Ad unavailable');
      }
    });
    document.getElementById('m-retry')?.addEventListener('click', () => {
      this.closeModal();
      this.startLevel(this.activeMode, this.activeLevelNum);
    });
    document.getElementById('m-home')?.addEventListener('click', () => {
      this.closeModal();
      this.screen = 'home';
      this.render();
    });
  }

  private openDailyModal(): void {
    const canClaim = canClaimDailyReward(this.save);
    const reward = GAME_CONFIG.dailyRewards[this.save.dailyReward.streak % GAME_CONFIG.dailyRewards.length];
    this.modalHtml = `
      <div class="modal-card">
        <h3 class="modal-title">${icon('gift', 22)} Daily Reward</h3>
        <p style="margin:0;text-align:center;color:#94A3B8">Streak: Day ${this.save.dailyReward.streak + 1}</p>
        <p style="margin:0;text-align:center;color:#FFC83D;font-size:22px;font-weight:800">+${reward} Coins</p>
        <button class="btn btn-warning" id="m-claim" ${canClaim ? '' : 'disabled'}>
          ${canClaim ? 'Claim Now' : 'Already Claimed Today'}
        </button>
        <button class="btn" id="m-close">Close</button>
      </div>
    `;
    this.render();
    document.getElementById('m-claim')?.addEventListener('click', () => {
      if (!canClaimDailyReward(this.save)) return;
      this.save.coins += reward;
      this.save.dailyReward.lastClaimDate = getTodayDateString();
      this.save.dailyReward.streak++;
      this.persist();
      audio.play('coin');
      this.closeModal();
    });
  }

  private openSettingsModal(): void {
    const s = this.save.settings;
    this.modalHtml = `
      <div class="modal-card">
        <h3 class="modal-title">${icon('settings', 20)} Settings</h3>
        <div class="setting-row"><span>${icon(s.sound ? 'soundOn' : 'soundOff', 16)} Sound</span><button class="btn" id="s-sound">${s.sound ? 'ON' : 'OFF'}</button></div>
        <div class="setting-row"><span>${icon('music', 16)} Music</span><button class="btn" id="s-music">${s.music ? 'ON' : 'OFF'}</button></div>
        <div class="setting-row"><span>${icon('vibration', 16)} Vibration</span><button class="btn" id="s-vib">${s.vibration ? 'ON' : 'OFF'}</button></div>
        <div class="setting-row"><span>Color-Blind Mode</span><button class="btn" id="s-cb">${s.colorBlind ? 'ON' : 'OFF'}</button></div>
        <div class="setting-row"><span>Graphics Quality</span><button class="btn" id="s-qual">${s.quality.toUpperCase()}</button></div>
        <button class="btn" id="s-privacy">Privacy Policy</button>
        <button class="btn btn-danger" id="s-reset">Reset Progress</button>
        <button class="btn btn-primary" id="m-close">Done</button>
      </div>
    `;
    this.render();

    document.getElementById('s-sound')?.addEventListener('click', () => {
      s.sound = !s.sound;
      audio.setSettings(s.sound, s.music, s.vibration);
      this.persist();
      this.openSettingsModal();
    });
    document.getElementById('s-music')?.addEventListener('click', () => {
      s.music = !s.music;
      audio.setSettings(s.sound, s.music, s.vibration);
      this.persist();
      this.openSettingsModal();
    });
    document.getElementById('s-vib')?.addEventListener('click', () => {
      s.vibration = !s.vibration;
      audio.setSettings(s.sound, s.music, s.vibration);
      this.persist();
      this.openSettingsModal();
    });
    document.getElementById('s-cb')?.addEventListener('click', () => {
      s.colorBlind = !s.colorBlind;
      this.persist();
      this.openSettingsModal();
    });
    document.getElementById('s-qual')?.addEventListener('click', () => {
      const order: SaveData['settings']['quality'][] = ['auto', 'low', 'balanced', 'high'];
      s.quality = order[(order.indexOf(s.quality) + 1) % order.length];
      perfManager.setSetting(s.quality);
      this.persist();
      this.openSettingsModal();
    });
    document.getElementById('s-privacy')?.addEventListener('click', () => {
      this.showToast('Offline game. Ads use Google AdMob & UMP.');
    });
    document.getElementById('s-reset')?.addEventListener('click', () => {
      this.openResetConfirmModal();
    });
  }

  private openResetConfirmModal(): void {
    this.modalHtml = `
      <div class="modal-card">
        <h3 class="modal-title">Reset All Progress?</h3>
        <p style="margin:0;text-align:center;color:#94A3B8;font-size:13px">This will erase coins, stars, and unlocked skins.</p>
        <button class="btn btn-danger" id="m-reset-yes">Yes, Reset</button>
        <button class="btn btn-primary" id="m-close">Cancel</button>
      </div>
    `;
    this.render();
    document.getElementById('m-reset-yes')?.addEventListener('click', () => {
      this.save = resetSave();
      audio.setSettings(this.save.settings.sound, this.save.settings.music, this.save.settings.vibration);
      this.closeModal();
      this.showToast('Progress reset');
    });
  }

  private openExitConfirmModal(): void {
    this.modalHtml = `
      <div class="modal-card">
        <h3 class="modal-title">${icon('exit', 20)} Exit Game?</h3>
        <button class="btn btn-danger" id="m-exit-yes">Exit</button>
        <button class="btn btn-primary" id="m-close">Stay</button>
      </div>
    `;
    this.render();
    document.getElementById('m-exit-yes')?.addEventListener('click', () => {
      adsBridge.exitApp();
    });
  }

  private closeModal(): void {
    this.modalHtml = null;
    this.isPaused = false;
    this.render();
  }

  private bindModalEvents(backdrop: HTMLElement): void {
    backdrop.querySelector('#m-close')?.addEventListener('click', () => {
      audio.play('tap');
      this.closeModal();
    });
  }
}

const appRoot = document.getElementById('app');
if (appRoot) {
  new GameApp(appRoot);
}
