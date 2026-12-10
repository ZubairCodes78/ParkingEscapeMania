import { GAME_CONFIG } from '../config';
import { audio } from './audio';
import { adsBridge } from './bridge';
import { ParkingBoard } from './engine/board';
import { generateLevel } from './engine/generator';
import { solvePuzzle } from './engine/solver';
import { perfManager } from './performance';
import { MODES, SKINS } from './skins';
import { canClaimDailyReward, getTodayDateString, loadSave, resetSave, saveGame } from './storage';
import { GameModeId, MoveRecord, PuzzleLevel, SaveData, SkinId } from './types';

type ScreenName = 'home' | 'levels' | 'game';

class GameApp {
  private root: HTMLElement;
  private save: SaveData;
  private screen: ScreenName = 'home';
  private activeMode: GameModeId = 'classic';
  private activeLevelNum = 1;
  private levelPage = 0;

  private currentPuzzle: PuzzleLevel | null = null;
  private board: ParkingBoard | null = null;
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
    adsBridge.showBanner();
  }

  private bindGlobalEvents(): void {
    window.addEventListener('gamebridge:banner', (e: Event) => {
      const detail = (e as CustomEvent<{ visible: boolean; height: number }>).detail;
      const h = detail?.visible ? detail.height : 0;
      adsBridge.setBannerHeight(h);
      document.documentElement.style.setProperty('--banner-h', `${h}px`);
      this.resizeBoard();
    });

    window.addEventListener('gamebridge:back', () => {
      this.handleBack();
    });

    window.addEventListener('gamebridge:pause', () => {
      if (this.screen === 'game' && !this.isPaused) {
        this.openPauseModal();
      }
    });

    window.addEventListener('gamebridge:resume', () => {
      // Resume audio context if needed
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
    this.openExitConfirmModal();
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
    if (this.screen === 'home') this.renderHome();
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
        return `
          <div class="mode-card" data-mode="${id}">
            <div class="mode-card-top">
              <span class="mode-badge" style="background:${m.accent}33;color:${m.accent}">${m.badge}</span>
              <span style="font-size:12px;color:#94A3B8">Lvl ${prog.currentLevel} (${completedCount} done)</span>
            </div>
            <h3 class="mode-title">${m.name}</h3>
            <p class="mode-desc">${m.description}</p>
          </div>
        `;
      })
      .join('');

    this.root.innerHTML = `
      <div class="screen">
        <div class="header-bar">
          <h1 class="brand-title">PARKING ESCAPE MANIA</h1>
          <div class="pill" id="coins-pill">Coins: ${this.save.coins}</div>
        </div>
        <div style="display:flex;gap:8px;margin-bottom:12px;">
          <button class="btn ${dailyAvailable ? 'btn-warning' : ''}" id="btn-daily" style="flex:1">
            ${dailyAvailable ? 'Claim Daily Reward' : 'Daily Reward Claimed'}
          </button>
          <button class="btn" id="btn-settings">Settings</button>
        </div>
        <div class="mode-grid">${modeCards}</div>
      </div>
    `;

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

    const skinButtons = mode.skins
      .map((sId) => {
        const s = SKINS[sId];
        const unlocked = this.save.unlockedSkins.includes(sId);
        const active = prog.selectedSkin === sId;
        return `
          <div class="skin-chip ${active ? 'active' : ''}" data-skin="${sId}">
            ${s.name} ${unlocked ? (active ? '(Active)' : '(Select)') : `(${GAME_CONFIG.skinUnlockCost}c / Ad)`}
          </div>
        `;
      })
      .join('');

    let cells = '';
    for (let l = startLvl; l <= endLvl; l++) {
      const stars = prog.completedLevels[l] || 0;
      const unlocked = l <= prog.currentLevel;
      const isCurr = l === prog.currentLevel;
      cells += `
        <div class="level-cell ${unlocked ? '' : 'locked'} ${isCurr ? 'current' : ''}" data-lvl="${l}">
          <div>${l}</div>
          <div style="font-size:10px;color:#FFC83D">${stars > 0 ? '*'.repeat(stars) : unlocked ? 'PLAY' : 'LOCK'}</div>
        </div>
      `;
    }

    this.root.innerHTML = `
      <div class="screen">
        <div class="header-bar">
          <button class="btn" id="btn-back-home">Back</button>
          <h2 class="brand-title" style="font-size:17px">${mode.name}</h2>
          <div class="pill">${this.save.coins}c</div>
        </div>
        <div class="skin-row">${skinButtons}</div>
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <button class="btn" id="btn-prev-page" ${this.levelPage === 0 ? 'disabled' : ''}>Prev</button>
          <span style="font-size:13px;font-weight:700">Levels ${startLvl} - ${endLvl}</span>
          <button class="btn" id="btn-next-page" ${endLvl >= GAME_CONFIG.maxLevel ? 'disabled' : ''}>Next</button>
        </div>
        <div class="level-grid">${cells}</div>
      </div>
    `;

    document.getElementById('btn-back-home')?.addEventListener('click', () => {
      audio.play('tap');
      this.screen = 'home';
      this.render();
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

    this.root.querySelectorAll('.skin-chip').forEach((el) => {
      el.addEventListener('click', () => {
        const skinId = el.getAttribute('data-skin') as SkinId;
        this.handleSkinClick(skinId);
      });
    });

    this.root.querySelectorAll('.level-cell').forEach((el) => {
      el.addEventListener('click', () => {
        const lvl = Number(el.getAttribute('data-lvl'));
        if (lvl <= prog.currentLevel) {
          audio.play('tap');
          this.startLevel(this.activeMode, lvl);
        }
      });
    });
  }

  private handleSkinClick(skinId: SkinId): void {
    if (this.save.unlockedSkins.includes(skinId)) {
      this.save.modes[this.activeMode].selectedSkin = skinId;
      this.persist();
      audio.play('tap');
      this.renderLevels();
      return;
    }

    this.modalHtml = `
      <div class="modal-card">
        <h3 class="modal-title">Unlock ${SKINS[skinId].name}</h3>
        <p style="margin:0;text-align:center;color:#94A3B8;font-size:13px">
          Unlock with ${GAME_CONFIG.skinUnlockCost} coins or watch a rewarded ad.
        </p>
        <button class="btn btn-warning" id="m-unlock-coins" ${this.save.coins < GAME_CONFIG.skinUnlockCost ? 'disabled' : ''}>
          Unlock (${GAME_CONFIG.skinUnlockCost} Coins)
        </button>
        <button class="btn btn-primary" id="m-unlock-ad">Watch Rewarded Ad</button>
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
        this.closeModal();
      }
    });

    document.getElementById('m-unlock-ad')?.addEventListener('click', async () => {
      const ok = await adsBridge.showRewarded();
      if (ok) {
        this.save.unlockedSkins.push(skinId);
        this.save.modes[this.activeMode].selectedSkin = skinId;
        this.persist();
        audio.play('unlock');
      }
      this.closeModal();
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

    this.root.innerHTML = `
      <div class="screen">
        <div class="header-bar">
          <button class="btn" id="btn-pause">Pause</button>
          <div class="pill">Lvl ${this.activeLevelNum} | Moves: <span id="hud-moves">${this.moveHistory.length}</span>/${this.currentPuzzle.minMoves}</div>
          ${this.activeMode === 'timerush' ? `<div class="pill" id="hud-timer">${this.timerSec}s</div>` : `<div class="pill">${this.save.coins}c</div>`}
        </div>
        <div class="board-wrap" id="board-wrap">
          <canvas id="game-canvas"></canvas>
        </div>
        <div class="controls-row">
          <button class="btn" id="btn-undo">Undo</button>
          <button class="btn" id="btn-restart">Restart</button>
          <button class="btn btn-primary" id="btn-hint">Hint</button>
          <button class="btn btn-warning" id="btn-skip">Skip</button>
        </div>
      </div>
    `;

    const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    if (this.board) this.board.destroy();
    this.board = new ParkingBoard(canvas, {
      onMove: (move) => {
        this.moveHistory.push(move);
        const movesEl = document.getElementById('hud-moves');
        if (movesEl) movesEl.textContent = String(this.moveHistory.length);
      },
      onWin: () => this.handleLevelWin()
    });
    this.board.setLevel(this.currentPuzzle.vehicles, skin, this.save.settings.colorBlind);
    this.resizeBoard();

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
      }
    });

    document.getElementById('btn-skip')?.addEventListener('click', async () => {
      audio.play('tap');
      const ok = await adsBridge.showRewarded();
      if (ok) {
        this.advanceLevel();
      }
    });
  }

  private async handleLevelWin(): Promise<void> {
    this.stopTimer();
    audio.play('win');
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

    this.modalHtml = `
      <div class="modal-card">
        <h3 class="modal-title">Level ${this.activeLevelNum} Complete!</h3>
        <p style="margin:0;text-align:center;color:#FFC83D;font-size:18px;font-weight:800">
          ${'★ '.repeat(stars).trim()}
        </p>
        <p style="margin:0;text-align:center;color:#2EE59D;font-weight:700">+${coinsEarned} Coins</p>
        <button class="btn btn-success" id="m-next-lvl">Next Level</button>
        <button class="btn" id="m-replay">Replay</button>
        <button class="btn" id="m-home">Home</button>
      </div>
    `;
    this.render();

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
    this.modalHtml = `
      <div class="modal-card">
        <h3 class="modal-title">Game Paused</h3>
        <button class="btn btn-primary" id="m-close">Resume</button>
        <button class="btn" id="m-restart">Restart</button>
        <button class="btn" id="m-levels">Level Map</button>
        <button class="btn" id="m-home">Home</button>
      </div>
    `;
    this.render();
    document.getElementById('m-restart')?.addEventListener('click', () => {
      this.closeModal();
      this.startLevel(this.activeMode, this.activeLevelNum);
    });
    document.getElementById('m-levels')?.addEventListener('click', () => {
      this.closeModal();
      this.screen = 'levels';
      this.render();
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
        <button class="btn btn-warning" id="m-extra-time">+20s (Rewarded Ad)</button>
        <button class="btn btn-primary" id="m-retry">Retry Level</button>
        <button class="btn" id="m-home">Home</button>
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
        <h3 class="modal-title">Daily Reward</h3>
        <p style="margin:0;text-align:center;color:#94A3B8">Streak: Day ${this.save.dailyReward.streak + 1}</p>
        <p style="margin:0;text-align:center;color:#FFC83D;font-size:20px;font-weight:800">+${reward} Coins</p>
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
        <h3 class="modal-title">Settings</h3>
        <div class="setting-row"><span>Sound Effects</span><button class="btn" id="s-sound">${s.sound ? 'ON' : 'OFF'}</button></div>
        <div class="setting-row"><span>Music</span><button class="btn" id="s-music">${s.music ? 'ON' : 'OFF'}</button></div>
        <div class="setting-row"><span>Vibration</span><button class="btn" id="s-vib">${s.vibration ? 'ON' : 'OFF'}</button></div>
        <div class="setting-row"><span>Color-Blind Mode</span><button class="btn" id="s-cb">${s.colorBlind ? 'ON' : 'OFF'}</button></div>
        <div class="setting-row"><span>Graphics Quality</span><button class="btn" id="s-qual">${s.quality.toUpperCase()}</button></div>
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
    document.getElementById('s-reset')?.addEventListener('click', () => {
      this.save = resetSave();
      audio.setSettings(this.save.settings.sound, this.save.settings.music, this.save.settings.vibration);
      this.closeModal();
    });
  }

  private openExitConfirmModal(): void {
    this.modalHtml = `
      <div class="modal-card">
        <h3 class="modal-title">Exit Game?</h3>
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
