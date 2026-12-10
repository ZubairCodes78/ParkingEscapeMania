import * as THREE from 'three';
import { GAME_CONFIG } from '../../config';
import { audio } from '../audio';
import { perfManager } from '../performance';
import { SKINS } from '../skins';
import { getAsphaltTexture } from './textures';
import { MoveRecord, SkinId, Vehicle } from '../types';

export interface BoardCallbacks {
  onMove: (move: MoveRecord, totalMoves: number) => void;
  onWin: () => void;
}

interface VehicleEntry {
  data: Vehicle;
  group: THREE.Group;
  wheels: THREE.Object3D[];
  mysteryCover?: THREE.Object3D;
  bodyMesh: THREE.Mesh;
}

interface DragState {
  entryIndex: number;
  startWorldX: number;
  startWorldZ: number;
  origX: number;
  origY: number;
  minPos: number;
  maxPos: number;
  currentPos: number;
}

const GRID = GAME_CONFIG.gridSize;
const HALF = GRID / 2;

export class ParkingBoard3D {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private envGroup: THREE.Group;
  private vehiclesGroup: THREE.Group;
  private gateArm: THREE.Object3D | null = null;
  private hintRing: THREE.Mesh | null = null;

  private entries: VehicleEntry[] = [];
  private skinId: SkinId = 'luxury_garage';
  private callbacks: BoardCallbacks;

  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private pointerNdc = new THREE.Vector2();
  private hitPoint = new THREE.Vector3();

  private drag: DragState | null = null;
  private winAnimating = false;
  private targetEscapeOffset = 0;
  private rafId: number | null = null;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement, callbacks: BoardCallbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(perfManager.getMaxDpr());
    this.renderer.shadowMap.enabled = perfManager.getProfile() !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#090D22');

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    this.camera.position.set(0, 8.6, 6.8);
    this.camera.lookAt(0, 0, 0.15);

    this.envGroup = new THREE.Group();
    this.vehiclesGroup = new THREE.Group();
    this.scene.add(this.envGroup);
    this.scene.add(this.vehiclesGroup);

    this.bindEvents();
  }

  public setLevel(vehicles: Vehicle[], skinId: SkinId, _colorBlind: boolean): void {
    this.skinId = skinId;
    this.winAnimating = false;
    this.targetEscapeOffset = 0;
    this.drag = null;

    this.buildEnvironment();
    this.buildVehicles(vehicles);
    this.startLoop();
  }

  public setSkin(skinId: SkinId): void {
    this.skinId = skinId;
    this.buildEnvironment();
  }

  public setColorBlind(_enabled: boolean): void {
    // 3D vehicles use distinct silhouettes & colors
  }

  public setHint(move: MoveRecord | null): void {
    if (this.hintRing) {
      this.scene.remove(this.hintRing);
      this.hintRing.geometry.dispose();
      (this.hintRing.material as THREE.Material).dispose();
      this.hintRing = null;
    }
    if (!move) return;
    const entry = this.entries.find((e) => e.data.id === move.vehicleId);
    if (!entry) return;

    const geo = new THREE.RingGeometry(0.42, 0.54, 24);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color: '#2EE59D', side: THREE.DoubleSide });
    this.hintRing = new THREE.Mesh(geo, mat);
    this.hintRing.position.set(entry.group.position.x, 0.04, entry.group.position.z);
    this.scene.add(this.hintRing);
  }

  public applyMove(move: MoveRecord): void {
    const entry = this.entries.find((e) => e.data.id === move.vehicleId);
    if (!entry) return;
    entry.data.x = move.toX;
    entry.data.y = move.toY;
    if (entry.data.isMystery && !entry.data.revealed) {
      entry.data.revealed = true;
      if (entry.mysteryCover) entry.mysteryCover.visible = false;
    }
    this.positionVehicleGroup(entry.group, entry.data);
    this.setHint(null);
  }

  public getVehicles(): Vehicle[] {
    return this.entries.map((e) => ({ ...e.data }));
  }

  public resize(containerWidth: number, containerHeight: number): void {
    const size = Math.max(220, Math.min(containerWidth, containerHeight, 560));
    this.renderer.setPixelRatio(perfManager.getMaxDpr());
    this.renderer.setSize(size, size, false);
    this.canvas.style.width = `${size}px`;
    this.canvas.style.height = `${size}px`;
    this.camera.aspect = 1;
    this.camera.updateProjectionMatrix();
  }

  public destroy(): void {
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.clearGroup(this.envGroup);
    this.clearGroup(this.vehiclesGroup);
    this.renderer.dispose();
  }

  private clearGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
          else m.material?.dispose();
        }
      });
    }
  }

  private buildEnvironment(): void {
    this.clearGroup(this.envGroup);
    const skin = SKINS[this.skinId];
    this.scene.background = new THREE.Color(skin.boardBg);

    // Bright, balanced 3D lighting
    const hemi = new THREE.HemisphereLight('#E0E7FF', '#1E293B', 0.95);
    this.envGroup.add(hemi);

    const ambient = new THREE.AmbientLight('#FFFFFF', 0.55);
    this.envGroup.add(ambient);

    const dirLight = new THREE.DirectionalLight('#FFFFFF', 1.35);
    dirLight.position.set(5, 11, 6);
    dirLight.castShadow = perfManager.getProfile() !== 'low';
    dirLight.shadow.mapSize.set(1024, 1024);
    this.envGroup.add(dirLight);

    const accentLight = new THREE.PointLight(skin.accentColor, 1.5, 16);
    accentLight.position.set(-3, 4.5, -3);
    this.envGroup.add(accentLight);

    // Parking Floor with procedural asphalt/concrete texture
    const floorGeo = new THREE.BoxGeometry(GRID + 0.6, 0.2, GRID + 0.6);
    const floorMat = new THREE.MeshStandardMaterial({
      color: skin.boardBg,
      map: getAsphaltTexture(skin.boardBg),
      roughness: 0.78,
      metalness: 0.15
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.set(0, -0.1, 0);
    floor.receiveShadow = true;
    this.envGroup.add(floor);

    // Grid Tile Markings
    const tileGeo = new THREE.PlaneGeometry(0.92, 0.92);
    tileGeo.rotateX(-Math.PI / 2);
    const tileMat = new THREE.MeshStandardMaterial({
      color: skin.boardBorder,
      transparent: true,
      opacity: 0.18,
      roughness: 0.9
    });
    for (let r = 0; r < GRID; r++) {
      for (let c = 0; c < GRID; c++) {
        const tile = new THREE.Mesh(tileGeo, tileMat);
        tile.position.set(c - HALF + 0.5, 0.005, r - HALF + 0.5);
        tile.receiveShadow = true;
        this.envGroup.add(tile);
      }
    }

    // Perimeter Walls & Pillars
    const wallMat = new THREE.MeshStandardMaterial({
      color: skin.boardBorder,
      roughness: 0.5,
      metalness: 0.35
    });
    const topWall = new THREE.Mesh(new THREE.BoxGeometry(GRID + 0.6, 0.45, 0.22), wallMat);
    topWall.position.set(0, 0.22, -HALF - 0.19);
    this.envGroup.add(topWall);

    const botWall = new THREE.Mesh(new THREE.BoxGeometry(GRID + 0.6, 0.45, 0.22), wallMat);
    botWall.position.set(0, 0.22, HALF + 0.19);
    this.envGroup.add(botWall);

    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.45, GRID + 0.4), wallMat);
    leftWall.position.set(-HALF - 0.19, 0.22, 0);
    this.envGroup.add(leftWall);

    // Corner Structural Pillars & Traffic Cones
    const pillarGeo = new THREE.BoxGeometry(0.32, 0.72, 0.32);
    const pillarMat = new THREE.MeshStandardMaterial({ color: skin.boardBorder, roughness: 0.4, metalness: 0.4 });
    for (const [px, pz] of [
      [-HALF - 0.18, -HALF - 0.18],
      [HALF + 0.18, -HALF - 0.18],
      [-HALF - 0.18, HALF + 0.18],
      [HALF + 0.18, HALF + 0.18]
    ]) {
      const pillar = new THREE.Mesh(pillarGeo, pillarMat);
      pillar.position.set(px, 0.36, pz);
      this.envGroup.add(pillar);
    }

    // Exit Lane Chevron Indicator
    const exitZ = GAME_CONFIG.exitRow - HALF + 0.5;
    const arrowMat = new THREE.MeshBasicMaterial({ color: skin.exitGlow, transparent: true, opacity: 0.75 });
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.36, 3), arrowMat);
    arrow.rotation.z = -Math.PI / 2;
    arrow.rotation.x = Math.PI / 2;
    arrow.position.set(HALF - 0.35, 0.02, exitZ);
    this.envGroup.add(arrow);

    // Exit Gate on Right Wall (row 2 = z from -1 to 0)
    const gateGroup = new THREE.Group();
    gateGroup.position.set(HALF + 0.18, 0, exitZ - 0.48);

    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 0.65, 12),
      new THREE.MeshStandardMaterial({ color: '#FFC83D', metalness: 0.6, roughness: 0.3 })
    );
    post.position.y = 0.32;
    gateGroup.add(post);

    const armPivot = new THREE.Group();
    armPivot.position.y = 0.52;
    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.08, 0.95),
      new THREE.MeshStandardMaterial({ color: skin.exitGlow, emissive: skin.exitGlow, emissiveIntensity: 0.35 })
    );
    arm.position.z = 0.48;
    armPivot.add(arm);
    gateGroup.add(armPivot);
    this.gateArm = armPivot;
    this.envGroup.add(gateGroup);
  }

  private buildVehicles(vehicles: Vehicle[]): void {
    this.clearGroup(this.vehiclesGroup);
    this.entries = [];

    for (const v of vehicles) {
      const entry = this.createVehicleEntry(v);
      this.positionVehicleGroup(entry.group, v);
      this.vehiclesGroup.add(entry.group);
      this.entries.push(entry);
    }
  }

  private createVehicleEntry(v: Vehicle): VehicleEntry {
    const group = new THREE.Group();
    const wheels: THREE.Object3D[] = [];
    const skin = SKINS[this.skinId];
    const paintColor = v.isTarget ? skin.targetColor : v.color;

    const len = v.length * 0.92;
    const wid = 0.76;
    const isTruck = v.length === 3;

    const paintMat = new THREE.MeshStandardMaterial({
      color: paintColor,
      roughness: 0.22,
      metalness: 0.45
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: '#0F172A',
      roughness: 0.08,
      metalness: 0.85
    });
    const bumperMat = new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.5, metalness: 0.3 });
    const tireMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.9 });
    const rimMat = new THREE.MeshStandardMaterial({ color: '#E2E8F0', metalness: 0.85, roughness: 0.2 });

    // Sculpted 3D Car Body Profile using ExtrudeGeometry (curved hood, cabin, trunk)
    const bodyShape = new THREE.Shape();
    const hl = len / 2;
    if (isTruck) {
      bodyShape.moveTo(-hl, 0.12);
      bodyShape.lineTo(hl - 0.08, 0.12);
      bodyShape.quadraticCurveTo(hl, 0.12, hl, 0.24);
      bodyShape.lineTo(hl - 0.12, 0.58);
      bodyShape.lineTo(-hl + 0.06, 0.58);
      bodyShape.quadraticCurveTo(-hl, 0.58, -hl, 0.46);
      bodyShape.closePath();
    } else {
      bodyShape.moveTo(-hl, 0.12);
      bodyShape.lineTo(hl - 0.05, 0.12);
      bodyShape.quadraticCurveTo(hl, 0.14, hl, 0.24);
      bodyShape.lineTo(hl * 0.42, 0.34);
      bodyShape.lineTo(hl * 0.18, 0.54);
      bodyShape.lineTo(-hl * 0.36, 0.54);
      bodyShape.lineTo(-hl * 0.68, 0.35);
      bodyShape.lineTo(-hl, 0.32);
      bodyShape.closePath();
    }

    const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
      depth: wid - 0.08,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.03,
      bevelSegments: 2
    });
    bodyGeo.translate(0, 0, -(wid - 0.08) / 2);
    const chassis = new THREE.Mesh(bodyGeo, paintMat);
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    group.add(chassis);

    // Front & Rear Bumpers
    const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.09, wid * 0.92), bumperMat);
    frontBumper.position.set(hl + 0.01, 0.14, 0);
    group.add(frontBumper);
    const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.09, wid * 0.92), bumperMat);
    rearBumper.position.set(-hl - 0.01, 0.14, 0);
    group.add(rearBumper);

    // Glossy Windshields & Side Windows
    const glassLen = isTruck ? len * 0.78 : len * 0.48;
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(glassLen, 0.15, wid * 0.88),
      glassMat
    );
    glass.position.set(isTruck ? 0.04 : -len * 0.06, 0.43, 0);
    group.add(glass);

    // Side Mirrors
    for (const mz of [-wid * 0.5, wid * 0.5]) {
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.07), paintMat);
      mirror.position.set(len * 0.18, 0.35, mz);
      group.add(mirror);
    }

    // Target Car Spoiler
    if (v.isTarget) {
      const spoiler = new THREE.Mesh(
        new THREE.BoxGeometry(0.1, 0.08, wid * 0.88),
        new THREE.MeshStandardMaterial({ color: '#FFFFFF', metalness: 0.6, roughness: 0.2 })
      );
      spoiler.position.set(-len * 0.44, 0.4, 0);
      group.add(spoiler);
    }

    // 4 Wheels
    const wheelGeo = new THREE.CylinderGeometry(0.13, 0.13, 0.09, 14);
    wheelGeo.rotateX(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(0.07, 0.07, 0.1, 10);
    rimGeo.rotateX(Math.PI / 2);

    const wx = len * 0.3;
    const wz = wid * 0.48;
    for (const [px, pz] of [
      [wx, wz],
      [wx, -wz],
      [-wx, wz],
      [-wx, -wz]
    ]) {
      const wGroup = new THREE.Group();
      wGroup.position.set(px, 0.13, pz);
      wGroup.add(new THREE.Mesh(wheelGeo, tireMat));
      wGroup.add(new THREE.Mesh(rimGeo, rimMat));
      group.add(wGroup);
      wheels.push(wGroup);
    }

    // Headlights & Taillights
    const hlMat = new THREE.MeshBasicMaterial({ color: '#FEF08A' });
    const tlMat = new THREE.MeshBasicMaterial({ color: '#EF4444' });
    for (const lz of [-wid * 0.3, wid * 0.3]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.07, 0.12), hlMat);
      hl.position.set(len * 0.5, 0.24, lz);
      group.add(hl);

      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.07, 0.12), tlMat);
      tl.position.set(-len * 0.5, 0.24, lz);
      group.add(tl);
    }

    // Mystery Cover
    let mysteryCover: THREE.Object3D | undefined;
    if (v.isMystery && !v.revealed) {
      const cover = new THREE.Mesh(
        new THREE.BoxGeometry(len + 0.05, 0.58, wid + 0.05),
        new THREE.MeshStandardMaterial({ color: '#2B2F55', roughness: 0.4, metalness: 0.3 })
      );
      cover.position.y = 0.32;
      group.add(cover);
      mysteryCover = cover;
    }

    if (v.orientation === 'V') {
      group.rotation.y = -Math.PI / 2;
    }

    return { data: { ...v }, group, wheels, mysteryCover, bodyMesh: chassis };
  }

  private positionVehicleGroup(group: THREE.Group, v: Vehicle, offset = 0): void {
    const cx = v.orientation === 'H' ? v.x + v.length / 2 + offset : v.x + 0.5;
    const cz = v.orientation === 'V' ? v.y + v.length / 2 + offset : v.y + 0.5;
    group.position.set(cx - HALF, 0, cz - HALF);
  }

  private bindEvents(): void {
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
  }

  private updateRaycaster(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
  }

  private computeBounds(entryIndex: number): { minPos: number; maxPos: number } {
    const v = this.entries[entryIndex].data;
    const grid = new Int8Array(36).fill(-1);
    for (let i = 0; i < this.entries.length; i++) {
      if (i === entryIndex) continue;
      const other = this.entries[i].data;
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
    while (maxPos + v.length < GRID) {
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
    this.updateRaycaster(e.clientX, e.clientY);

    const hits = this.raycaster.intersectObjects(this.vehiclesGroup.children, true);
    if (hits.length === 0) return;

    let hitObj: THREE.Object3D | null = hits[0].object;
    let entryIndex = -1;
    while (hitObj && entryIndex === -1) {
      entryIndex = this.entries.findIndex((ent) => ent.group === hitObj);
      hitObj = hitObj.parent;
    }
    if (entryIndex === -1) return;

    if (!this.raycaster.ray.intersectPlane(this.groundPlane, this.hitPoint)) return;

    const v = this.entries[entryIndex].data;
    const { minPos, maxPos } = this.computeBounds(entryIndex);

    this.drag = {
      entryIndex,
      startWorldX: this.hitPoint.x,
      startWorldZ: this.hitPoint.z,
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
    this.updateRaycaster(e.clientX, e.clientY);
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, this.hitPoint)) return;

    const entry = this.entries[this.drag.entryIndex];
    const v = entry.data;
    const delta = v.orientation === 'H' ? this.hitPoint.x - this.drag.startWorldX : this.hitPoint.z - this.drag.startWorldZ;
    const origPos = v.orientation === 'H' ? this.drag.origX : this.drag.origY;
    const clamped = Math.max(this.drag.minPos, Math.min(this.drag.maxPos, origPos + delta));

    const diff = clamped - this.drag.currentPos;
    this.drag.currentPos = clamped;

    const offset = clamped - origPos;
    this.positionVehicleGroup(entry.group, v, offset);

    for (const w of entry.wheels) {
      w.rotation.z -= diff * 3.5;
    }
  };

  private onPointerUp = (): void => {
    if (!this.drag || this.winAnimating) return;
    const entry = this.entries[this.drag.entryIndex];
    const v = entry.data;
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
        if (entry.mysteryCover) entry.mysteryCover.visible = false;
      }
      this.positionVehicleGroup(entry.group, v);
      this.setHint(null);
      audio.play('slide');
      audio.vibrate(12);
      this.callbacks.onMove(move, 1);

      if (v.isTarget && v.x === GRID - v.length) {
        this.winAnimating = true;
        this.targetEscapeOffset = 0;
        audio.play('exit');
        audio.vibrate([25, 30, 40]);
      }
    } else {
      this.positionVehicleGroup(entry.group, v);
      audio.play('stop');
    }

    this.drag = null;
  };

  private startLoop(): void {
    if (this.rafId !== null) return;
    const tick = (ts: number) => {
      if (this.disposed) return;
      perfManager.recordFrame(ts);

      if (this.winAnimating) {
        this.targetEscapeOffset += 0.12;
        if (this.gateArm && this.gateArm.rotation.x > -1.2) {
          this.gateArm.rotation.x -= 0.12;
        }
        const targetEntry = this.entries.find((e) => e.data.isTarget);
        if (targetEntry) {
          this.positionVehicleGroup(targetEntry.group, targetEntry.data, this.targetEscapeOffset);
          for (const w of targetEntry.wheels) w.rotation.z -= 0.35;
        }
        if (this.targetEscapeOffset >= 3.2) {
          this.winAnimating = false;
          this.renderer.render(this.scene, this.camera);
          this.callbacks.onWin();
          this.rafId = null;
          return;
        }
      }

      if (this.hintRing) {
        const s = 1 + Math.sin(ts * 0.008) * 0.12;
        this.hintRing.scale.set(s, s, 1);
      }

      this.renderer.render(this.scene, this.camera);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }
}
