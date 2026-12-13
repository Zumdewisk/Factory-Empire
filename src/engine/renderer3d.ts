import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BUILDINGS } from '../data/buildings';
import { drawDepositVisual } from './renderer';
import { BuildingDef, CameraState, Direction, GameState, Tile } from '../types/game';
import { hasCanvasWarningBadge } from './diagnostics';
import { getRotatedFootprint, getTile, validatePlacement } from './placement';
import { getLayoutRevision, getRenderEffectsConfig, setRenderEffectsConfig } from './stateCache';
import { WorldRenderer, WorldRendererFrame } from './worldRenderer';

type ModelFamily = 'infra' | 'house' | 'cylinder' | 'tower' | 'farm' | 'industrial';

function getModelFamily(def: BuildingDef): ModelFamily {
  if (def.isBelt || def.isRoad || def.isRail || def.isPowerLine || def.isWaterPipe || def.isPlatform) {
    return 'infra';
  }
  if (def.category === 'residential') return 'house';
  if (/tank|silo|reservoir|vessel/i.test(def.id)) return 'cylinder';
  if (/tower|reactor|stack|drill|pump|extractor|mine|quarry/i.test(def.id)) return 'tower';
  if (def.category === 'agriculture') return 'farm';
  return 'industrial';
}

function getBuildingColor(def: BuildingDef): THREE.Color {
  const palettes: Record<string, string> = {
    extraction: '#9b7955',
    agriculture: '#78944d',
    processing: '#71818c',
    manufacturing: '#71818c',
    storage: '#b28a52',
    residential: '#a77b60',
    commercial: '#8c7190',
    infrastructure: '#668578',
    transport: '#6f8492',
  };
  const color = new THREE.Color(def.color || palettes[def.category] || '#87919b');
  let hash = 0;
  for (let i = 0; i < def.id.length; i++) hash = (hash * 31 + def.id.charCodeAt(i)) | 0;
  color.offsetHSL(((hash & 31) - 15) / 420, 0.04, ((hash >> 5 & 15) - 7) / 90);
  return color;
}

function addVertexColor(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation): void {
  const position = geometry.getAttribute('position');
  const baseColor = new THREE.Color(color);
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    colors[i * 3] = baseColor.r;
    colors[i * 3 + 1] = baseColor.g;
    colors[i * 3 + 2] = baseColor.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

function mergeModelParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const geometry = mergeGeometries(parts, false);
  parts.forEach((part) => part.dispose());
  if (!geometry) throw new Error('Unable to combine the 3D building model geometry.');
  geometry.computeBoundingSphere();
  return geometry;
}

function getTerrainColor(tile: Tile): THREE.Color {
  const shade = ((tile.x * 13 + tile.y * 7) % 5) * 2 - 4;
  const rgb = (r: number, g: number, b: number) =>
    new THREE.Color(
      `rgb(${Math.max(0, Math.min(255, r))}, ${Math.max(0, Math.min(255, g))}, ${Math.max(0, Math.min(255, b))})`
    );

  if (tile.biome === 'water') {
    if (tile.regionId === 'azure_caverns') return rgb(34, 88, 134);
    if (tile.regionId === 'obsidian_basin') return rgb(32, 64, 96);
    return rgb(40 + shade, 96 + shade, 138 + shade);
  }
  if (tile.regionId === 'copper_highlands') {
    if (tile.biome === 'mountain' || tile.biome === 'rock') return rgb(112 + shade, 92 + shade, 76 + shade);
    if (tile.biome === 'hill') return rgb(122 + shade, 96 + shade, 70 + shade);
    return rgb(108 + shade, 88 + shade, 68 + shade);
  }
  if (tile.regionId === 'azure_caverns') {
    if (tile.biome === 'mountain' || tile.biome === 'rock') return rgb(76 + shade, 98 + shade, 118 + shade);
    if (tile.biome === 'hill') return rgb(68 + shade, 92 + shade, 112 + shade);
    return rgb(60 + shade, 86 + shade, 106 + shade);
  }
  if (tile.regionId === 'obsidian_basin') {
    if (tile.biome === 'mountain' || tile.biome === 'rock') return rgb(64 + shade, 66 + shade, 78 + shade);
    if (tile.biome === 'hill') return rgb(56 + shade, 58 + shade, 70 + shade);
    return rgb(50 + shade, 53 + shade, 64 + shade);
  }
  if (tile.regionId === 'nova_frontier') {
    if (tile.biome === 'mountain' || tile.biome === 'rock') return rgb(60 + shade, 86 + shade, 88 + shade);
    if (tile.biome === 'hill') return rgb(52 + shade, 78 + shade, 80 + shade);
    return rgb(44 + shade, 70 + shade, 72 + shade);
  }

  switch (tile.biome) {
    case 'sand':
      return rgb(208 + shade, 188 + shade, 136 + shade);
    case 'fertile':
      return rgb(84 + shade, 134 + shade, 70 + shade);
    case 'forest':
      return rgb(68 + shade, 114 + shade, 64 + shade);
    case 'rock':
      return rgb(120 + shade, 124 + shade, 126 + shade);
    case 'hill':
      return rgb(102 + shade, 126 + shade, 82 + shade);
    case 'mountain':
      return rgb(112 + shade, 112 + shade, 118 + shade);
    default:
      return rgb(98 + shade, 142 + shade, 78 + shade);
  }
}

export class ThreeWorldRenderer implements WorldRenderer {
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private sunLight: THREE.DirectionalLight | null = null;
  private terrain: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | null = null;
  private terrainTexture: THREE.CanvasTexture | null = null;
  private sceneKey = '';
  private staticMeshes: THREE.Object3D[] = [];
  private dynamicMeshes = new Map<
    string,
    THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  >();
  private dynamicGeometry: THREE.PlaneGeometry | null = null;
  private dynamicMaterial: THREE.MeshBasicMaterial | null = null;
  private hoverMarker: THREE.Mesh | null = null;
  private selectionMarker: THREE.Mesh | null = null;
  private markerMaterial: THREE.MeshBasicMaterial | null = null;
  private buildingSurfaceTextures = new Map<ModelFamily, THREE.CanvasTexture>();
  private fadedInstances: Array<{
    mesh: THREE.InstancedMesh;
    instanceId: number;
    matrix: THREE.Matrix4;
  }> = [];
  private occlusionKey = '';
  private previewGeometry: THREE.BoxGeometry | null = null;
  private previewObjects: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>[] = [];
  private previewKey = '';
  private overlayObject: THREE.Object3D | null = null;
  private overlayKey = '';
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private terrainKey = '';
  private pixelRatio = 0;
  private width = 0;
  private height = 0;

  init(canvas: HTMLCanvasElement): void {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor('#182019');
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#182019');
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 500);

    this.scene.add(new THREE.HemisphereLight('#e5f1ff', '#48533c', 2.4));
    const sun = new THREE.DirectionalLight('#fff0d6', 2.4);
    sun.position.set(-45, 80, 35);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.025;
    this.sunLight = sun;
    this.scene.add(sun);
    this.createBuildingSurfaceTextures();

    this.dynamicGeometry = new THREE.PlaneGeometry(1, 1);
    this.previewGeometry = new THREE.BoxGeometry(1, 1, 1);
    this.dynamicMaterial = new THREE.MeshBasicMaterial({
      color: '#c49a57',
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.markerMaterial = new THREE.MeshBasicMaterial({
      color: '#86b88a',
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    });
    this.hoverMarker = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.markerMaterial);
    this.hoverMarker.rotation.x = -Math.PI / 2;
    this.hoverMarker.position.y = 0.18;
    this.scene.add(this.hoverMarker);
    this.selectionMarker = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.markerMaterial);
    this.selectionMarker.rotation.x = -Math.PI / 2;
    this.selectionMarker.position.y = 0.19;
    this.scene.add(this.selectionMarker);
  }

  render(frame: WorldRendererFrame): void {
    if (!this.renderer || !this.scene || !this.camera) return;
    this.resize(frame.width, frame.height, frame.pixelRatio);
    const nextKey = [
      frame.state.saveId,
      frame.state.width,
      frame.state.height,
      frame.state.terrainRevision ?? 1,
      getLayoutRevision(frame.state),
      frame.input.selectedBuildingId || '',
    ].join(':');
    if (nextKey !== this.sceneKey) {
      this.rebuildStaticScene(frame.state, frame.input.selectedBuildingId);
      this.sceneKey = nextKey;
    }

    const shadowsEnabled =
      frame.input.showShadows !== false && frame.input.graphicsQuality !== 'ultra_low';
    if (this.renderer.shadowMap.enabled !== shadowsEnabled) {
      this.renderer.shadowMap.enabled = shadowsEnabled;
    }
    this.updateCamera(frame.camera, frame.state);
    this.updateOcclusion(frame);
    this.updateOverlay(frame);
    this.updatePreviews(frame);
    this.updateMarkers(frame);
    this.updateDynamicEntities(frame);
    this.updateHitboxes(frame);
    this.renderer.render(this.scene, this.camera);
  }

  screenToGrid(
    x: number,
    y: number,
    _camera: CameraState,
    state: GameState,
    width: number,
    height: number
  ): { gx: number; gy: number } | null {
    if (!this.camera || !this.terrain) return null;
    this.pointer.set((x / width) * 2 - 1, -(y / height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hit = this.raycaster.intersectObject(this.terrain, false)[0];
    if (!hit) return null;
    const gx = Math.floor(hit.point.x + state.width / 2);
    const gy = Math.floor(hit.point.z + state.height / 2);
    return getTile(state, gx, gy) ? { gx, gy } : null;
  }

  gridToScreen(
    x: number,
    y: number,
    elevation: number,
    _camera: CameraState,
    state: GameState,
    width: number,
    height: number
  ): { sx: number; sy: number } | null {
    if (!this.camera) return null;
    const point = new THREE.Vector3(
      x - (state.width - 1) / 2,
      elevation * 0.14 + 0.2,
      y - (state.height - 1) / 2
    ).project(this.camera);
    if (point.z < -1 || point.z > 1) return null;
    return { sx: (point.x + 1) * width / 2, sy: (1 - point.y) * height / 2 };
  }

  dispose(): void {
    for (const object of this.staticMeshes) {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        const material = object.material;
        if (Array.isArray(material)) material.forEach((entry) => entry.dispose());
        else material.dispose();
      }
      this.scene?.remove(object);
    }
    this.staticMeshes = [];
    for (const mesh of this.dynamicMeshes.values()) {
      this.scene?.remove(mesh);
      mesh.material.dispose();
    }
    this.dynamicMeshes.clear();
    this.fadedInstances = [];
    this.occlusionKey = '';
    this.terrain = null;
    this.clearPreviewObjects();
    this.disposeOverlayObject();
    this.scene?.clear();
    this.terrainTexture?.dispose();
    this.buildingSurfaceTextures.forEach((texture) => texture.dispose());
    this.buildingSurfaceTextures.clear();
    this.dynamicGeometry?.dispose();
    this.dynamicMaterial?.dispose();
    this.previewGeometry?.dispose();
    this.markerMaterial?.dispose();
    this.hoverMarker?.geometry.dispose();
    this.selectionMarker?.geometry.dispose();
    this.renderer?.dispose();
    this.renderer?.forceContextLoss();
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.sunLight = null;
    this.terrainTexture = null;
    this.dynamicGeometry = null;
    this.dynamicMaterial = null;
    this.previewGeometry = null;
    this.markerMaterial = null;
    this.hoverMarker = null;
    this.selectionMarker = null;
    this.terrainKey = '';
    this.sceneKey = '';
    this.overlayObject = null;
    this.overlayKey = '';
    this.previewKey = '';
  }

  private resize(width: number, height: number, pixelRatio: number): void {
    if (!this.renderer) return;
    const nextWidth = Math.max(1, width);
    const nextHeight = Math.max(1, height);
    const nextPixelRatio = Math.min(1.5, Math.max(0.5, pixelRatio));
    if (
      nextWidth !== this.width ||
      nextHeight !== this.height ||
      nextPixelRatio !== this.pixelRatio
    ) {
      this.width = nextWidth;
      this.height = nextHeight;
      this.pixelRatio = nextPixelRatio;
      this.renderer.setPixelRatio(this.pixelRatio);
      this.renderer.setSize(this.width, this.height, false);
      if (this.camera) {
        this.camera.aspect = this.width / this.height;
        this.camera.updateProjectionMatrix();
      }
    }
  }

  private updateCamera(cameraState: CameraState, state: GameState): void {
    if (!this.camera) return;
    const yaw = cameraState.orbitYaw ?? cameraState.rotation * Math.PI / 2;
    const tilt = THREE.MathUtils.clamp(cameraState.orbitTilt ?? 0.72, 0.2, 1.3);
    const zoom = Math.max(0.4, Math.min(2.2, cameraState.zoom));
    const distance = Math.max(14, Math.max(state.width, state.height) * 0.95 / (zoom * 1.7));
    const target = new THREE.Vector3(
      cameraState.x - (state.width - 1) / 2,
      0.6,
      cameraState.y - (state.height - 1) / 2
    );
    this.camera.position.set(
      target.x + distance * Math.cos(tilt) * Math.sin(yaw),
      target.y + distance * Math.sin(tilt),
      target.z + distance * Math.cos(tilt) * Math.cos(yaw)
    );
    this.camera.lookAt(target);
    this.camera.updateMatrixWorld();
  }

  private createBuildingSurfaceTextures(): void {
    const families: ModelFamily[] = ['infra', 'house', 'cylinder', 'tower', 'farm', 'industrial'];
    for (const family of families) {
      const canvas = document.createElement('canvas');
      canvas.width = 128;
      canvas.height = 128;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Unable to create the 3D building surface textures.');

      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.strokeStyle = 'rgba(24, 30, 34, 0.28)';
      context.lineWidth = 2;

      if (family === 'house') {
        context.strokeRect(5, 5, 118, 118);
        for (const x of [22, 76]) {
          for (const y of [22, 65]) {
            context.fillStyle = '#52636a';
            context.fillRect(x - 3, y - 3, 32, 29);
            context.fillStyle = '#355668';
            context.fillRect(x, y, 26, 23);
            context.fillStyle = 'rgba(205, 231, 236, 0.7)';
            context.fillRect(x + 3, y + 3, 8, 16);
            context.strokeRect(x - 3, y - 3, 32, 29);
          }
        }
        context.fillStyle = '#704b35';
        context.fillRect(52, 101, 24, 27);
        context.fillStyle = '#c9a771';
        context.fillRect(55, 104, 7, 11);
        context.strokeRect(52, 101, 24, 27);
      } else if (family === 'farm') {
        for (let x = 8; x <= 120; x += 16) {
          context.beginPath();
          context.moveTo(x, 4);
          context.lineTo(x, 124);
          context.stroke();
        }
        context.strokeRect(6, 6, 116, 116);
        context.fillStyle = '#80613d';
        context.fillRect(35, 67, 58, 57);
        context.strokeRect(35, 67, 58, 57);
        context.beginPath();
        context.moveTo(64, 67);
        context.lineTo(64, 124);
        context.stroke();
      } else if (family === 'industrial') {
        for (let y = 12; y <= 116; y += 18) {
          context.beginPath();
          context.moveTo(5, y);
          context.lineTo(123, y);
          context.stroke();
        }
        for (const x of [18, 54, 90]) {
          context.fillStyle = '#435963';
          context.fillRect(x, 29, 25, 16);
          context.fillStyle = '#8ca7a9';
          context.fillRect(x + 3, 31, 7, 12);
          context.strokeRect(x, 29, 25, 16);
        }
        context.fillStyle = '#4d5353';
        context.fillRect(49, 82, 31, 43);
        context.strokeRect(49, 82, 31, 43);
        for (let y = 90; y < 120; y += 8) {
          context.beginPath();
          context.moveTo(51, y);
          context.lineTo(78, y);
          context.stroke();
        }
      } else if (family === 'cylinder') {
        for (let y = 12; y <= 120; y += 18) {
          context.beginPath();
          context.moveTo(0, y);
          context.lineTo(128, y);
          context.stroke();
        }
        for (const x of [18, 108]) {
          context.beginPath();
          context.moveTo(x, 3);
          context.lineTo(x, 125);
          context.stroke();
        }
      } else if (family === 'tower') {
        for (let x = 14; x <= 114; x += 25) {
          context.beginPath();
          context.moveTo(x, 4);
          context.lineTo(x, 124);
          context.stroke();
        }
        for (let y = 22; y <= 110; y += 28) {
          context.fillStyle = '#384c54';
          context.fillRect(46, y, 36, 8);
          context.fillStyle = '#9bb3b4';
          context.fillRect(49, y + 2, 12, 3);
        }
      } else {
        for (let y = 0; y < 128; y += 24) {
          context.fillStyle = y % 48 === 0 ? '#d9d9d9' : '#f2f2f2';
          context.fillRect(0, y, 128, 12);
        }
        context.strokeRect(3, 3, 122, 122);
        context.fillStyle = '#586163';
        context.fillRect(12, 56, 104, 18);
        context.fillStyle = '#d7bd71';
        for (let x = 16; x < 112; x += 24) {
          context.fillRect(x, 58, 12, 14);
        }
      }

      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = Math.min(4, this.renderer?.capabilities.getMaxAnisotropy() ?? 1);
      texture.needsUpdate = true;
      this.buildingSurfaceTextures.set(family, texture);
    }
  }

  private roofGeometryForFamily(family: ModelFamily): THREE.BufferGeometry | null {
    switch (family) {
      case 'house':
      case 'farm':
        return this.gabledRoofGeometry();
      case 'industrial':
        return this.industrialRoofGeometry();
      case 'cylinder': {
        const geometry = new THREE.ConeGeometry(0.5, 1, 12);
        addVertexColor(geometry, '#ffffff');
        return geometry;
      }
      case 'tower': {
        const geometry = new THREE.ConeGeometry(0.5, 1, 8);
        addVertexColor(geometry, '#ffffff');
        return geometry;
      }
      case 'infra':
        return null;
    }
  }

  private gabledRoofGeometry(): THREE.BufferGeometry {
    const positions = [
      -0.56, -0.5, 0.56, 0, 0.5, 0.56, 0, 0.5, -0.56, -0.56, -0.5, -0.56,
      0, 0.5, 0.56, 0.56, -0.5, 0.56, 0.56, -0.5, -0.56, 0, 0.5, -0.56,
      -0.56, -0.5, 0.56, 0, 0.5, 0.56, 0.56, -0.5, 0.56,
      -0.56, -0.5, -0.56, 0.56, -0.5, -0.56, 0, 0.5, -0.56,
    ];
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(positions.length / 3 * 2), 2));
    geometry.setIndex([
      0, 1, 2, 0, 2, 3,
      4, 5, 6, 4, 6, 7,
      8, 9, 10,
      11, 12, 13,
    ]);
    geometry.computeVertexNormals();
    addVertexColor(geometry, '#ffffff');

    const parts = [geometry];
    for (const x of [-0.4, -0.25, 0.25, 0.4]) {
      const y = 0.5 - Math.abs(x) / 0.56 + 0.01;
      const tileSeam = new THREE.BoxGeometry(0.025, 0.014, 1.08);
      tileSeam.translate(x, y, 0);
      addVertexColor(tileSeam, '#a9a9a9');
      parts.push(tileSeam);
    }
    const ridge = new THREE.BoxGeometry(0.055, 0.055, 1.16);
    ridge.translate(0, 0.49, 0);
    addVertexColor(ridge, '#d4d0c8');
    parts.push(ridge);
    return mergeModelParts(parts);
  }

  private industrialRoofGeometry(): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = [];
    const add = (
      geometry: THREE.BufferGeometry,
      color: THREE.ColorRepresentation,
      x: number,
      y: number,
      z: number
    ) => {
      geometry.translate(x, y, z);
      addVertexColor(geometry, color);
      parts.push(geometry);
    };
    add(new THREE.BoxGeometry(1.04, 1, 1.04), '#ffffff', 0, 0, 0);
    for (const x of [-0.32, 0, 0.32]) {
      add(new THREE.BoxGeometry(0.18, 0.24, 0.24), '#c7c7c7', x, 0.56, -0.12);
    }
    add(new THREE.BoxGeometry(0.62, 0.12, 0.16), '#b5b5b5', 0, 0.53, 0.3);
    return mergeModelParts(parts);
  }

  private roofHeight(family: ModelFamily, modelHeight: number): number {
    const roofFraction =
      family === 'house' ? 0.34 :
      family === 'farm' ? 0.24 :
      family === 'industrial' ? 0.1 :
      family === 'cylinder' ? 0.08 :
      family === 'tower' ? 0.08 :
      0;
    return Math.min(modelHeight * roofFraction, modelHeight * 0.42);
  }

  private createTerrainTexture(state: GameState): THREE.CanvasTexture {
    const tilePixels = Math.max(4, Math.min(16, Math.floor(4096 / Math.max(state.width, state.height))));
    const canvas = document.createElement('canvas');
    canvas.width = state.width * tilePixels;
    canvas.height = state.height * tilePixels;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Unable to create the flat 2D terrain texture.');

    const previousEffects = { ...getRenderEffectsConfig() };
    setRenderEffectsConfig({
      quality: 'balanced',
      showShadows: false,
      showBuildingDetails: false,
      showParticlesAndSmoke: false,
      showAmbientAnimations: false,
      showAnimatedMachinery: false,
    });

    try {
      for (const tile of state.tiles) {
        const x = tile.x * tilePixels;
        const y = tile.y * tilePixels;
        context.fillStyle = getTerrainColor(tile).getStyle(THREE.SRGBColorSpace);
        context.fillRect(x, y, tilePixels, tilePixels);
        context.save();
        context.beginPath();
        context.rect(x, y, tilePixels, tilePixels);
        context.clip();

        const seed = tile.x * 92821 + tile.y * 68917 + tile.biome.length * 313;
        for (let i = 0; i < 4; i++) {
          const hash = Math.abs(Math.sin(seed + i * 19.19) * 43758.5453);
          const px = x + (hash % 1) * tilePixels;
          const py = y + ((hash * 1.73) % 1) * tilePixels;
          if (tile.biome === 'water') {
            context.strokeStyle = 'rgba(190, 225, 238, 0.16)';
            context.lineWidth = Math.max(0.35, tilePixels / 32);
            context.beginPath();
            context.moveTo(px, py);
            context.lineTo(Math.min(x + tilePixels, px + tilePixels * 0.24), py);
            context.stroke();
          } else {
            context.fillStyle =
              tile.biome === 'sand' || tile.biome === 'rock' || tile.biome === 'mountain'
                ? 'rgba(255, 255, 255, 0.11)'
                : 'rgba(22, 38, 22, 0.13)';
            const size = Math.max(0.45, tilePixels / 18);
            context.fillRect(px, py, size, size);
          }
        }

        if (tile.deposit && tile.depositAmount > 0) {
          drawDepositVisual(
            context,
            x + tilePixels / 2,
            y + tilePixels / 2,
            tilePixels / 64,
            tile,
            0
          );
        }
        context.restore();
      }
    } finally {
      setRenderEffectsConfig(previousEffects);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(4, this.renderer?.capabilities.getMaxAnisotropy() ?? 1);
    texture.needsUpdate = true;
    return texture;
  }

  private rebuildStaticScene(state: GameState, selectedBuildingId?: string | null): void {
    if (!this.scene) return;
    for (const faded of this.fadedInstances) {
      faded.mesh.setMatrixAt(faded.instanceId, faded.matrix);
      faded.mesh.instanceMatrix.needsUpdate = true;
    }
    this.fadedInstances = [];
    this.occlusionKey = '';
    const mapSize = Math.max(state.width, state.height);
    this.scene.fog = new THREE.Fog('#182019', mapSize * 1.8, mapSize * 3.8);
    if (this.sunLight) {
      this.sunLight.position.set(-mapSize * 0.55, mapSize * 0.95, mapSize * 0.45);
      this.sunLight.shadow.camera.left = -mapSize * 0.8;
      this.sunLight.shadow.camera.right = mapSize * 0.8;
      this.sunLight.shadow.camera.top = mapSize * 0.8;
      this.sunLight.shadow.camera.bottom = -mapSize * 0.8;
      this.sunLight.shadow.camera.near = 0.5;
      this.sunLight.shadow.camera.far = mapSize * 4;
      this.sunLight.shadow.camera.updateProjectionMatrix();
    }
    const nextTerrainKey = [state.saveId, state.width, state.height, state.terrainRevision ?? 1].join(':');
    const terrainChanged = nextTerrainKey !== this.terrainKey;
    const retainedTerrain = terrainChanged ? null : this.terrain;
    for (const object of this.staticMeshes) {
      if (object === retainedTerrain) continue;
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        const material = object.material;
        if (Array.isArray(material)) material.forEach((entry) => entry.dispose());
        else material.dispose();
      }
      this.scene.remove(object);
    }
    this.staticMeshes = retainedTerrain ? [retainedTerrain] : [];

    if (terrainChanged) {
      this.terrainTexture?.dispose();
      this.terrainTexture = this.createTerrainTexture(state);
      const terrainGeometry = new THREE.PlaneGeometry(state.width, state.height);
      terrainGeometry.rotateX(-Math.PI / 2);
      const terrainMaterial = new THREE.MeshBasicMaterial({
        map: this.terrainTexture,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const terrain = new THREE.Mesh(terrainGeometry, terrainMaterial);
      terrain.position.y = 0;
      terrain.receiveShadow = false;
      terrain.userData.kind = 'terrain';
      this.terrain = terrain;
      this.scene.add(terrain);
      this.staticMeshes.push(terrain);
      this.terrainKey = nextTerrainKey;
    }

    const buildingModels = new Map<ModelFamily, BuildingInstanceLike[]>();
    for (const building of Object.values(state.buildings)) {
      if (building.constructionProgress <= 0) continue;
      const def = BUILDINGS[building.defId];
      if (!def) continue;
      const family = getModelFamily(def);
      const modelEntries = buildingModels.get(family) || [];
      modelEntries.push({ building, def });
      buildingModels.set(family, modelEntries);
    }

    for (const [family, entries] of buildingModels) {
      const geometry = this.geometryForFamily(family);
      const material = new THREE.MeshStandardMaterial({
        color: '#ffffff',
        vertexColors: true,
        map: this.buildingSurfaceTextures.get(family),
        roughness: 0.7,
        metalness: family === 'infra' || family === 'industrial' ? 0.16 : 0.03,
        emissive: '#28251c',
        emissiveIntensity: 0.22,
      });
      const mesh = new THREE.InstancedMesh(geometry, material, entries.length);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const detailGeometry = this.detailsGeometryForFamily(family);
      const detailMesh = detailGeometry
        ? new THREE.InstancedMesh(
          detailGeometry,
          new THREE.MeshStandardMaterial({
            vertexColors: true,
            roughness: 0.72,
            metalness: family === 'industrial' ? 0.08 : 0.02,
          }),
          entries.length
        )
        : null;
      if (detailMesh) {
        detailMesh.castShadow = true;
        detailMesh.receiveShadow = true;
      }
      const roofGeometry = this.roofGeometryForFamily(family);
      const roofMesh = roofGeometry
        ? new THREE.InstancedMesh(
          roofGeometry,
          new THREE.MeshStandardMaterial({
            color: '#ffffff',
            vertexColors: true,
            roughness: 0.78,
            metalness: family === 'industrial' || family === 'tower' ? 0.18 : 0.02,
            emissive: '#28251c',
            emissiveIntensity: 0.18,
          }),
          entries.length
        )
        : null;
      if (roofMesh) {
        roofMesh.castShadow = true;
        roofMesh.receiveShadow = true;
      }
      const matrix = new THREE.Matrix4();
      const position = new THREE.Vector3();
      const scale = new THREE.Vector3();
      const rotation = new THREE.Quaternion();
      const originalMatrices: THREE.Matrix4[] = [];
      const detailMatrices: THREE.Matrix4[] = [];
      const roofMatrices: THREE.Matrix4[] = [];
      entries.forEach(({ building, def }, i) => {
        const footprint = getRotatedFootprint(def, building.rotation);
        const width = Math.max(0.35, footprint.w * 0.84);
        const depth = Math.max(0.35, footprint.h * 0.84);
        const height = this.modelHeight(family, building.level, building.constructionProgress);
        const roofHeight = this.roofHeight(family, height);
        const bodyHeight = Math.max(0.12, height - roofHeight);
        const worldX = building.x + (footprint.w - 1) / 2 - (state.width - 1) / 2;
        const worldZ = building.y + (footprint.h - 1) / 2 - (state.height - 1) / 2;
        const terrain = getTile(state, Math.round(building.x), Math.round(building.y));
        const groundY = terrain?.biome === 'water' ? 0.18 : 0;
        position.set(worldX, groundY + bodyHeight / 2, worldZ);
        scale.set(width, bodyHeight, depth);
        rotation.setFromAxisAngle(new THREE.Vector3(0, 1, 0), building.rotation * Math.PI / 2);
        matrix.compose(position, rotation, scale);
        mesh.setMatrixAt(i, matrix);
        originalMatrices.push(matrix.clone());
        detailMesh?.setMatrixAt(i, matrix);
        if (detailMesh) detailMatrices.push(matrix.clone());
        const bodyColor = getBuildingColor(def);
        mesh.setColorAt(
          i,
          building.id === selectedBuildingId
            ? bodyColor.clone().lerp(new THREE.Color('#fff0c8'), 0.45)
            : bodyColor
        );
        if (roofMesh) {
          position.set(worldX, groundY + bodyHeight + roofHeight / 2, worldZ);
          scale.set(width * 1.04, roofHeight, depth * 1.04);
          matrix.compose(position, rotation, scale);
          roofMesh.setMatrixAt(i, matrix);
          roofMatrices.push(matrix.clone());
          const roofColor = new THREE.Color(def.roofColor || def.color || '#87919b');
          roofMesh.setColorAt(
            i,
            building.id === selectedBuildingId
              ? roofColor.clone().lerp(new THREE.Color('#fff0c8'), 0.35)
              : roofColor
          );
        }
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.userData.buildingIds = entries.map(({ building }) => building.id);
      mesh.userData.originalMatrices = originalMatrices;
      this.scene.add(mesh);
      this.staticMeshes.push(mesh);
      if (detailMesh) {
        detailMesh.instanceMatrix.needsUpdate = true;
        detailMesh.computeBoundingSphere();
        detailMesh.userData.buildingIds = entries.map(({ building }) => building.id);
        detailMesh.userData.originalMatrices = detailMatrices;
        this.scene.add(detailMesh);
        this.staticMeshes.push(detailMesh);
      }
      if (roofMesh) {
        roofMesh.instanceMatrix.needsUpdate = true;
        if (roofMesh.instanceColor) roofMesh.instanceColor.needsUpdate = true;
        roofMesh.computeBoundingSphere();
        roofMesh.userData.buildingIds = entries.map(({ building }) => building.id);
        roofMesh.userData.originalMatrices = roofMatrices;
        this.scene.add(roofMesh);
        this.staticMeshes.push(roofMesh);
      }
    }

    const stackEntries = Array.from(buildingModels.entries()).flatMap(([family, entries]) =>
      family === 'infra'
        ? []
        : entries
          .filter(({ def }) =>
            /power|mine|quarry|smelt|furnace|refinery|kiln|factory|boiler|steam|cement|chemical|extractor|drill/i
              .test(def.id)
          )
          .map((entry) => ({ ...entry, family }))
    );
    if (stackEntries.length > 0) {
      const stackMesh = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.34, 0.46, 1, 8),
        new THREE.MeshStandardMaterial({
          color: '#ffffff',
          roughness: 0.76,
          metalness: 0.16,
          emissive: '#28251c',
          emissiveIntensity: 0.18,
        }),
        stackEntries.length
      );
      stackMesh.castShadow = true;
      stackMesh.receiveShadow = true;
      const stackMatrices: THREE.Matrix4[] = [];
      const stackIds: string[] = [];
      const stackHeight = 0.34;
      stackEntries.forEach(({ building, def, family }, index) => {
        const footprint = getRotatedFootprint(def, building.rotation);
        const width = Math.max(0.35, footprint.w * 0.84);
        const depth = Math.max(0.35, footprint.h * 0.84);
        const modelHeight = this.modelHeight(family, building.level, building.constructionProgress);
        const tile = getTile(state, Math.round(building.x), Math.round(building.y));
        const groundY = tile?.biome === 'water' ? 0.18 : 0;
        const angle = building.rotation * Math.PI / 2;
        const offsetX = width * 0.28;
        const offsetZ = -depth * 0.28;
        const position = new THREE.Vector3(
          building.x + (footprint.w - 1) / 2 - (state.width - 1) / 2 +
            offsetX * Math.cos(angle) + offsetZ * Math.sin(angle),
          groundY + modelHeight + stackHeight * 0.08,
          building.y + (footprint.h - 1) / 2 - (state.height - 1) / 2 -
            offsetX * Math.sin(angle) + offsetZ * Math.cos(angle)
        );
        const scale = new THREE.Vector3(0.28, stackHeight, 0.28);
        const rotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle);
        const matrix = new THREE.Matrix4().compose(position, rotation, scale);
        stackMesh.setMatrixAt(index, matrix);
        stackMesh.setColorAt(
          index,
          new THREE.Color(def.accentColor || def.roofColor || '#87919b')
        );
        stackMatrices.push(matrix.clone());
        stackIds.push(building.id);
      });
      stackMesh.instanceMatrix.needsUpdate = true;
      if (stackMesh.instanceColor) stackMesh.instanceColor.needsUpdate = true;
      stackMesh.computeBoundingSphere();
      stackMesh.userData.buildingIds = stackIds;
      stackMesh.userData.originalMatrices = stackMatrices;
      this.scene.add(stackMesh);
      this.staticMeshes.push(stackMesh);
    }

  }

  private updateOverlay(frame: WorldRendererFrame): void {
    if (!this.scene) return;
    const key = [
      frame.state.saveId,
      frame.state.width,
      frame.state.height,
      frame.state.terrainRevision ?? 1,
      getLayoutRevision(frame.state),
      frame.input.overlayMode,
      frame.input.showGridLines,
      frame.input.overlayMode === 'pollution' ? Math.floor(frame.timeSec) : '',
    ].join(':');
    if (key === this.overlayKey) return;
    this.overlayKey = key;
    this.disposeOverlayObject();

    const group = new THREE.Group();
    const overlayTiles = new Map<number, THREE.Color>();
    const mode = frame.input.overlayMode;
    const addTile = (tile: Tile, color: THREE.ColorRepresentation) => {
      overlayTiles.set(tile.y * frame.state.width + tile.x, new THREE.Color(color));
    };

    for (const tile of frame.state.tiles) {
      if (mode === 'power' && tile.powerLineId) addTile(tile, '#e5b756');
      if (mode === 'water' && tile.waterPipeId) addTile(tile, '#5ca4d6');
      if (mode === 'underground' && tile.undergroundBeltId) addTile(tile, '#c49a57');
      if (mode === 'logistics') {
        const building = tile.buildingId ? frame.state.buildings[tile.buildingId] : null;
        const def = building ? BUILDINGS[building.defId] : null;
        if (def?.isTransport || def?.isRoad || def?.isRail || tile.undergroundBeltId) {
          addTile(tile, '#c49a57');
        }
      }
      if (mode === 'pollution') {
        const pollution = frame.state.pollutionGrid?.[tile.y * frame.state.width + tile.x] ?? 0;
        if (pollution > 0.04) {
          const color = new THREE.Color('#c46f65');
          color.multiplyScalar(Math.min(1, 0.45 + pollution * 0.6));
          addTile(tile, color);
        }
      }
    }

    if (mode === 'power' || mode === 'water') {
      const property = mode === 'power' ? 'powerRadius' : 'waterRadius';
      const color = mode === 'power' ? '#e5b756' : '#5ca4d6';
      for (const building of Object.values(frame.state.buildings)) {
        const def = BUILDINGS[building.defId];
        const radius = def?.[property] ?? 0;
        if (radius <= 0) continue;
        for (let y = Math.max(0, building.y - radius); y <= Math.min(frame.state.height - 1, building.y + radius); y++) {
          for (let x = Math.max(0, building.x - radius); x <= Math.min(frame.state.width - 1, building.x + radius); x++) {
            if (Math.hypot(x - building.x, y - building.y) <= radius) {
              const tile = getTile(frame.state, x, y);
              if (tile) addTile(tile, color);
            }
          }
        }
      }
    }

    if (overlayTiles.size > 0) {
      const geometry = new THREE.PlaneGeometry(1, 1);
      const material = new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.InstancedMesh(geometry, material, overlayTiles.size);
      const matrix = new THREE.Matrix4();
      const position = new THREE.Vector3();
      const scale = new THREE.Vector3(1, 1, 1);
      const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
      let instance = 0;
      for (const [index, color] of overlayTiles) {
        const tile = frame.state.tiles[index];
        if (!tile) continue;
        position.set(
          tile.x - (frame.state.width - 1) / 2,
          0.025,
          tile.y - (frame.state.height - 1) / 2
        );
        matrix.compose(position, rotation, scale);
        mesh.setMatrixAt(instance, matrix);
        mesh.setColorAt(instance, color);
        instance++;
      }
      mesh.count = instance;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      group.add(mesh);
    }

    if (frame.input.showGridLines) {
      const points: THREE.Vector3[] = [];
      for (const tile of frame.state.tiles) {
        const x = tile.x - (frame.state.width - 1) / 2;
        const z = tile.y - (frame.state.height - 1) / 2;
        const y = 0.018;
        points.push(
          new THREE.Vector3(x - 0.5, y, z - 0.5),
          new THREE.Vector3(x + 0.5, y, z - 0.5),
          new THREE.Vector3(x + 0.5, y, z - 0.5),
          new THREE.Vector3(x + 0.5, y, z + 0.5),
          new THREE.Vector3(x + 0.5, y, z + 0.5),
          new THREE.Vector3(x - 0.5, y, z + 0.5),
          new THREE.Vector3(x - 0.5, y, z + 0.5),
          new THREE.Vector3(x - 0.5, y, z - 0.5)
        );
      }
      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      const material = new THREE.LineBasicMaterial({
        color: '#dce4e8',
        transparent: true,
        opacity: 0.045,
        depthWrite: false,
      });
      group.add(new THREE.LineSegments(geometry, material));
    }

    this.overlayObject = group;
    this.scene.add(group);
  }

  private updateOcclusion(frame: WorldRendererFrame): void {
    if (!this.camera) return;
    const targetBuildingId = frame.input.selectedBuildingId || '';
    const key = [
      targetBuildingId,
      this.camera.position.x,
      this.camera.position.y,
      this.camera.position.z,
      getLayoutRevision(frame.state),
    ].join(':');
    if (key === this.occlusionKey) return;
    this.occlusionKey = key;
    for (const faded of this.fadedInstances) {
      faded.mesh.setMatrixAt(faded.instanceId, faded.matrix);
      faded.mesh.instanceMatrix.needsUpdate = true;
    }
    this.fadedInstances = [];

    const targetBuilding = targetBuildingId
      ? frame.state.buildings[targetBuildingId]
      : null;
    if (!targetBuilding) return;
    const def = BUILDINGS[targetBuilding.defId];
    if (!def) return;
    const footprint = getRotatedFootprint(def, targetBuilding.rotation);
    const targetTile = getTile(
      frame.state,
      Math.round(targetBuilding.x + (footprint.w - 1) / 2),
      Math.round(targetBuilding.y + (footprint.h - 1) / 2)
    );
    const target = new THREE.Vector3(
      targetBuilding.x + (footprint.w - 1) / 2 - (frame.state.width - 1) / 2,
      (targetTile?.biome === 'water' ? 0.18 : 0) +
        this.modelHeight(getModelFamily(def), targetBuilding.level, 1) * 0.65,
      targetBuilding.y + (footprint.h - 1) / 2 - (frame.state.height - 1) / 2
    );
    const direction = target.clone().sub(this.camera.position);
    const distance = direction.length();
    if (distance <= 0.1) return;
    this.raycaster.set(this.camera.position, direction.normalize());
    this.raycaster.near = 0.1;
    this.raycaster.far = distance;

    for (const object of this.staticMeshes) {
      if (!(object instanceof THREE.InstancedMesh) || !Array.isArray(object.userData.buildingIds)) continue;
      const ids = object.userData.buildingIds as string[];
      const matrices = object.userData.originalMatrices as THREE.Matrix4[];
      for (const hit of this.raycaster.intersectObject(object, false)) {
        const instanceId = hit.instanceId;
        if (instanceId === undefined || ids[instanceId] === targetBuilding.id) continue;
        const original = matrices[instanceId];
        if (!original) continue;
        const position = new THREE.Vector3();
        const quaternion = new THREE.Quaternion();
        const scale = new THREE.Vector3();
        original.decompose(position, quaternion, scale);
        const originalHeight = scale.y;
        scale.y *= 0.28;
        position.y -= originalHeight * 0.36;
        const faded = new THREE.Matrix4().compose(position, quaternion, scale);
        object.setMatrixAt(instanceId, faded);
        object.instanceMatrix.needsUpdate = true;
        this.fadedInstances.push({ mesh: object, instanceId, matrix: original });
      }
    }
  }

  private disposeOverlayObject(): void {
    if (!this.overlayObject) return;
    this.scene?.remove(this.overlayObject);
    this.overlayObject.traverse((object) => {
      if (!(object instanceof THREE.Mesh || object instanceof THREE.Line)) return;
      object.geometry.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => material.dispose());
    });
    this.overlayObject = null;
  }

  private updatePreviews(frame: WorldRendererFrame): void {
    if (!this.scene || !this.previewGeometry) return;
    const drag = frame.input.dragPreview;
    const key = [
      frame.state.saveId,
      getLayoutRevision(frame.state),
      frame.state.economy.money,
      frame.input.activeBuildDefId || '',
      frame.input.buildRotation,
      frame.input.hoveredTile?.gx ?? '',
      frame.input.hoveredTile?.gy ?? '',
      drag?.isDemolish ?? '',
      drag?.steps.map((step) => `${step.gx},${step.gy},${step.dir},${step.valid ? 1 : 0}`).join(';') ?? '',
    ].join(':');
    if (key === this.previewKey) return;
    this.previewKey = key;
    this.clearPreviewObjects();

    const buildDef = frame.input.activeBuildDefId
      ? BUILDINGS[frame.input.activeBuildDefId]
      : null;
    const previews: Array<{ gx: number; gy: number; direction: Direction; valid: boolean; demolish: boolean }> = [];
    if (drag?.steps.length) {
      for (const step of drag.steps) {
        previews.push({
          gx: step.gx,
          gy: step.gy,
          direction: step.dir,
          valid: step.valid,
          demolish: drag.isDemolish,
        });
      }
    } else if (buildDef && frame.input.hoveredTile) {
      const { gx, gy } = frame.input.hoveredTile;
      const placement = validatePlacement(frame.state, buildDef.id, gx, gy, frame.input.buildRotation);
      previews.push({
        gx,
        gy,
        direction: frame.input.buildRotation,
        valid: placement.valid,
        demolish: false,
      });
    }

    for (const preview of previews) {
      const tile = getTile(frame.state, preview.gx, preview.gy);
      if (!tile) continue;
      const def = preview.demolish ? null : buildDef;
      const footprint = def ? getRotatedFootprint(def, preview.direction) : { w: 1, h: 1 };
      const height = def
        ? this.modelHeight(getModelFamily(def), 1, 0.55)
        : 0.16;
      const material = new THREE.MeshBasicMaterial({
        color: preview.demolish ? '#c46f65' : preview.valid ? '#86b88a' : '#c46f65',
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.previewGeometry, material);
      mesh.position.set(
        preview.gx + (footprint.w - 1) / 2 - (frame.state.width - 1) / 2,
        (tile.biome === 'water' ? 0.18 : 0) + height / 2,
        preview.gy + (footprint.h - 1) / 2 - (frame.state.height - 1) / 2
      );
      mesh.scale.set(Math.max(0.35, footprint.w * 0.84), height, Math.max(0.35, footprint.h * 0.84));
      mesh.rotation.y = preview.direction * Math.PI / 2;
      mesh.renderOrder = 2;
      this.previewObjects.push(mesh);
      this.scene.add(mesh);
    }
  }

  private clearPreviewObjects(): void {
    for (const mesh of this.previewObjects) {
      this.scene?.remove(mesh);
      mesh.material.dispose();
    }
    this.previewObjects = [];
  }

  private geometryForFamily(family: ModelFamily): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = [];
    const add = (
      geometry: THREE.BufferGeometry,
      color: THREE.ColorRepresentation,
      x = 0,
      y = 0,
      z = 0,
      rotationY = 0
    ) => {
      if (rotationY !== 0) geometry.rotateY(rotationY);
      geometry.translate(x, y, z);
      addVertexColor(geometry, color);
      parts.push(geometry);
    };
    const addBox = (
      width: number,
      height: number,
      depth: number,
      x: number,
      y: number,
      z: number,
      color: THREE.ColorRepresentation
    ) => add(new THREE.BoxGeometry(width, height, depth), color, x, y, z);

    switch (family) {
      case 'cylinder':
        add(new THREE.CylinderGeometry(0.48, 0.58, 1, 16), '#ffffff');
        break;
      case 'tower':
        add(new THREE.CylinderGeometry(0.28, 0.42, 0.62, 10), '#ffffff', 0, -0.19, 0);
        addBox(0.52, 0.28, 0.48, 0, 0.2, 0, '#ffffff');
        addBox(0.88, 0.12, 0.16, 0, 0.4, 0, '#e3d2ad');
        for (const x of [-0.34, 0.34]) {
          addBox(0.075, 0.9, 0.075, x, -0.02, 0.02, '#ddd0b0');
        }
        break;
      case 'farm':
        add(new THREE.BoxGeometry(1, 1, 1), '#ffffff');
        break;
      case 'infra':
        add(new THREE.BoxGeometry(1, 0.16, 1), '#ffffff');
        break;
      case 'house':
      case 'industrial':
        add(new THREE.BoxGeometry(1, 1, 1), '#ffffff');
        break;
    }
    return mergeModelParts(parts);
  }

  private detailsGeometryForFamily(family: ModelFamily): THREE.BufferGeometry | null {
    if (family === 'infra') return null;
    const parts: THREE.BufferGeometry[] = [];
    const add = (
      geometry: THREE.BufferGeometry,
      color: THREE.ColorRepresentation,
      x = 0,
      y = 0,
      z = 0,
      rotationY = 0
    ) => {
      if (rotationY !== 0) geometry.rotateY(rotationY);
      geometry.translate(x, y, z);
      addVertexColor(geometry, color);
      parts.push(geometry);
    };
    const box = (
      width: number,
      height: number,
      depth: number,
      x: number,
      y: number,
      z: number,
      color: THREE.ColorRepresentation,
      rotationY = 0
    ) => add(new THREE.BoxGeometry(width, height, depth), color, x, y, z, rotationY);
    const window = (x: number, y: number, z: number, rotationY = 0, frontSign = 1) => {
      box(0.25, 0.27, 0.045, x, y, z, '#745d44', rotationY);
      box(0.19, 0.2, 0.025, x, y, z + frontSign * 0.027, '#365362', rotationY);
      box(0.045, 0.16, 0.012, x - 0.045, y, z + frontSign * 0.047, '#c6d9d3', rotationY);
    };

    switch (family) {
      case 'house':
        for (const z of [-0.515, 0.515]) {
          for (const x of [-0.28, 0.28]) {
            window(x, 0.12, z, 0, z > 0 ? 1 : -1);
          }
        }
        for (const x of [-0.515, 0.515]) {
          for (const z of [-0.24, 0.24]) {
            window(x, 0.12, z, x > 0 ? Math.PI / 2 : -Math.PI / 2);
          }
        }
        box(0.23, 0.48, 0.05, 0, -0.25, 0.52, '#704b35');
        box(0.035, 0.035, 0.025, 0.07, -0.25, 0.56, '#d6ae6e');
        break;
      case 'industrial':
        for (const x of [-0.36, -0.12, 0.12, 0.36]) window(x, 0.22, 0.515);
        for (const z of [-0.28, 0, 0.28]) window(0.515, 0.22, z, Math.PI / 2);
        box(0.36, 0.52, 0.055, 0.27, -0.2, 0.52, '#5e5147');
        for (const y of [-0.38, -0.2, -0.02]) {
          box(0.32, 0.035, 0.022, 0.27, y, 0.557, '#c8ae7a');
        }
        for (const x of [-0.32, 0.32]) {
          box(0.09, 0.72, 0.08, x, 0, -0.36, '#c5b084');
        }
        break;
      case 'farm':
        box(0.5, 0.56, 0.055, 0, -0.21, 0.52, '#805d3c');
        box(0.035, 0.56, 0.02, 0, -0.21, 0.56, '#d1aa70');
        for (const x of [-0.43, -0.22, 0.22, 0.43]) {
          box(0.025, 0.88, 0.025, x, 0, 0.515, '#ddc397');
        }
        window(-0.3, 0.25, 0.515);
        window(0.3, 0.25, 0.515);
        break;
      case 'cylinder':
        for (const y of [-0.34, -0.08, 0.18, 0.42]) {
          const ring = new THREE.TorusGeometry(0.48, 0.018, 5, 16);
          ring.rotateX(Math.PI / 2);
          add(ring, '#d4c29c', 0, y);
        }
        box(0.045, 0.86, 0.045, 0.3, 0, 0.4, '#695b49');
        box(0.045, 0.86, 0.045, 0.43, 0, 0.4, '#695b49');
        for (const y of [-0.36, -0.16, 0.04, 0.24, 0.44]) {
          box(0.18, 0.035, 0.045, 0.365, y, 0.42, '#cbb68b');
        }
        break;
      case 'tower':
        for (const x of [-0.22, 0.22]) {
          const brace = new THREE.BoxGeometry(0.045, 0.72, 0.055);
          brace.rotateZ(x < 0 ? -0.32 : 0.32);
          add(brace, '#d6bd8b', x, -0.04, 0.17);
        }
        add(new THREE.TorusGeometry(0.18, 0.035, 6, 12), '#d7ae65', 0, 0.34, 0.27);
        break;
    }
    return mergeModelParts(parts);
  }

  private modelHeight(family: ModelFamily, level: number, construction: number): number {
    const baseHeight =
      family === 'infra' ? 0.18 :
      family === 'house' ? 1.15 :
      family === 'farm' ? 0.65 :
      family === 'cylinder' ? 1.8 :
      family === 'tower' ? 2.2 :
      1.45;
    return Math.max(0.12, (baseHeight + Math.max(0, level - 1) * 0.16) * Math.max(0.25, construction));
  }

  private updateMarkers(frame: WorldRendererFrame): void {
    if (this.hoverMarker && frame.input.hoveredTile) {
      const { gx, gy } = frame.input.hoveredTile;
      const tile = getTile(frame.state, gx, gy);
      this.hoverMarker.visible = Boolean(tile);
      this.hoverMarker.position.set(
        gx - (frame.state.width - 1) / 2,
        0.04,
        gy - (frame.state.height - 1) / 2
      );
    } else if (this.hoverMarker) {
      this.hoverMarker.visible = false;
    }
    if (this.selectionMarker && frame.input.selectedBuildingId) {
      const building = frame.state.buildings[frame.input.selectedBuildingId];
      const def = building ? BUILDINGS[building.defId] : null;
      if (building && def) {
        const footprint = getRotatedFootprint(def, building.rotation);
        const x = building.x + (footprint.w - 1) / 2;
        const y = building.y + (footprint.h - 1) / 2;
        const tile = getTile(frame.state, Math.round(x), Math.round(y));
        this.selectionMarker.visible = true;
        this.selectionMarker.position.set(
          x - (frame.state.width - 1) / 2,
          0.05,
          y - (frame.state.height - 1) / 2
        );
        this.selectionMarker.scale.set(footprint.w, footprint.h, 1);
      } else {
        this.selectionMarker.visible = false;
      }
    } else if (this.selectionMarker) {
      this.selectionMarker.visible = false;
    }
  }

  private updateDynamicEntities(frame: WorldRendererFrame): void {
    if (!this.scene || !this.dynamicGeometry || !this.dynamicMaterial) return;
    const active = new Set<string>();
    const cameraYaw = frame.camera.orbitYaw ?? frame.camera.rotation * Math.PI / 2;
    const update = (key: string, x: number, y: number, color: string, size: THREE.Vector3) => {
      active.add(key);
      let mesh = this.dynamicMeshes.get(key);
      if (!mesh) {
        mesh = new THREE.Mesh(this.dynamicGeometry!, this.dynamicMaterial!.clone());
        mesh.castShadow = false;
        this.dynamicMeshes.set(key, mesh);
        this.scene!.add(mesh);
      }
      mesh.material.color.set(color);
      mesh.position.set(
        x - (frame.state.width - 1) / 2,
        size.y / 2 + 0.025,
        y - (frame.state.height - 1) / 2
      );
      mesh.scale.set(key.startsWith('train:') ? size.z : size.x, size.y, 1);
      mesh.rotation.y = cameraYaw;
      mesh.visible = !key.startsWith('courier:') || frame.input.showCouriers !== false;
    };

    for (const train of Object.values(frame.state.trains)) {
      update(`train:${train.id}`, train.x, train.y, '#c49a57', new THREE.Vector3(0.8, 0.55, 1.25));
    }
    for (const courier of frame.state.couriers ?? []) {
      update(`courier:${courier.id}`, courier.x, courier.y, courier.coatColor, new THREE.Vector3(0.22, 0.48, 0.22));
    }
    for (const [key, mesh] of this.dynamicMeshes) {
      if (active.has(key)) continue;
      this.scene.remove(mesh);
      mesh.material.dispose();
      this.dynamicMeshes.delete(key);
    }
  }

  private updateHitboxes(frame: WorldRendererFrame): void {
    const warnings = frame.input.warningHitboxes;
    if (warnings) {
      warnings.length = 0;
      for (const building of Object.values(frame.state.buildings)) {
        if (!hasCanvasWarningBadge(building.status)) continue;
        const def = BUILDINGS[building.defId];
        if (!def) continue;
        const footprint = getRotatedFootprint(def, building.rotation);
        const centerX = building.x + (footprint.w - 1) / 2;
        const centerY = building.y + (footprint.h - 1) / 2;
        const tile = getTile(frame.state, Math.round(building.x), Math.round(building.y));
        const buildingHeight = this.modelHeight(getModelFamily(def), building.level, 1);
        const groundY = tile?.biome === 'water' ? 0.18 : 0;
        const pos = this.gridToScreen(
          centerX,
          centerY,
          (groundY + buildingHeight + 0.16) / 0.14,
          frame.camera,
          frame.state,
          frame.width,
          frame.height
        );
        if (pos) {
          warnings.push({ buildingId: building.id, x: pos.sx, y: pos.sy, r: 12 });
        }
      }
    }
    const trains = frame.input.trainHitboxes;
    if (trains) {
      trains.length = 0;
      for (const train of Object.values(frame.state.trains)) {
        const pos = this.gridToScreen(train.x, train.y, 1, frame.camera, frame.state, frame.width, frame.height);
        if (pos) trains.push({ trainId: train.id, x: pos.sx, y: pos.sy, r: 18 });
      }
    }
  }
}

interface BuildingInstanceLike {
  building: GameState['buildings'][string];
  def: BuildingDef;
}
