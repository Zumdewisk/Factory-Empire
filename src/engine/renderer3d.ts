import * as THREE from 'three';
import { BUILDINGS } from '../data/buildings';
import { BuildingDef, CameraState, Direction, GameState, Tile } from '../types/game';
import { hasCanvasWarningBadge } from './diagnostics';
import { getRotatedFootprint, getTile, validatePlacement } from './placement';
import { getLayoutRevision } from './stateCache';
import { WorldRenderer, WorldRendererFrame } from './worldRenderer';

const BIOME_COLORS: Record<Tile['biome'], THREE.ColorRepresentation> = {
  grassland: '#608550',
  forest: '#456b43',
  fertile: '#718d4a',
  sand: '#c0a76e',
  rock: '#737b7c',
  hill: '#77875c',
  mountain: '#8b8b91',
  water: '#32769d',
};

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
  const color = new THREE.Color(palettes[def.category] || '#87919b');
  let hash = 0;
  for (let i = 0; i < def.id.length; i++) hash = (hash * 31 + def.id.charCodeAt(i)) | 0;
  color.offsetHSL(((hash & 31) - 15) / 420, 0.04, ((hash >> 5 & 15) - 7) / 90);
  return color;
}

export class ThreeWorldRenderer implements WorldRenderer {
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private terrain: THREE.InstancedMesh | null = null;
  private tileByInstance: Tile[] = [];
  private staticMeshes: THREE.Object3D[] = [];
  private dynamicMeshes = new Map<
    string,
    THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>
  >();
  private dynamicGeometry: THREE.BoxGeometry | null = null;
  private dynamicMaterial: THREE.MeshStandardMaterial | null = null;
  private hoverMarker: THREE.Mesh | null = null;
  private selectionMarker: THREE.Mesh | null = null;
  private markerMaterial: THREE.MeshBasicMaterial | null = null;
  private warningGeometry: THREE.SphereGeometry | null = null;
  private warningMaterial: THREE.MeshBasicMaterial | null = null;
  private warningMesh: THREE.InstancedMesh | null = null;
  private warningCapacity = 0;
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
    this.renderer.setClearColor('#101419');
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#101419');
    this.scene.fog = new THREE.Fog('#101419', 75, 240);
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 500);

    this.scene.add(new THREE.HemisphereLight('#d9e8ff', '#303c2d', 2.1));
    const sun = new THREE.DirectionalLight('#fff0d6', 2.2);
    sun.position.set(-35, 60, 25);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    this.scene.add(sun);

    this.dynamicGeometry = new THREE.BoxGeometry(1, 1, 1);
    this.previewGeometry = new THREE.BoxGeometry(1, 1, 1);
    this.dynamicMaterial = new THREE.MeshStandardMaterial({ color: '#c49a57', roughness: 0.74 });
    this.markerMaterial = new THREE.MeshBasicMaterial({
      color: '#86b88a',
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    });
    this.warningGeometry = new THREE.SphereGeometry(0.15, 8, 6);
    this.warningMaterial = new THREE.MeshBasicMaterial({ color: '#e17d66' });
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
    if (nextKey !== this.terrainKey) {
      this.rebuildStaticScene(frame.state, frame.input.selectedBuildingId);
      this.terrainKey = nextKey;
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
    if (hit?.instanceId === undefined) return null;
    const tile = this.tileByInstance[hit.instanceId];
    return tile ? { gx: tile.x, gy: tile.y } : null;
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
    this.tileByInstance = [];
    this.clearPreviewObjects();
    this.disposeOverlayObject();
    this.scene?.clear();
    this.warningGeometry?.dispose();
    this.warningMaterial?.dispose();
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
    this.dynamicGeometry = null;
    this.dynamicMaterial = null;
    this.previewGeometry = null;
    this.markerMaterial = null;
    this.warningGeometry = null;
    this.warningMaterial = null;
    this.warningMesh = null;
    this.warningCapacity = 0;
    this.hoverMarker = null;
    this.selectionMarker = null;
    this.terrainKey = '';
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
    const distance = Math.max(14, Math.max(state.width, state.height) * 0.95 / zoom);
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

  private rebuildStaticScene(state: GameState, selectedBuildingId?: string | null): void {
    if (!this.scene) return;
    for (const faded of this.fadedInstances) {
      faded.mesh.setMatrixAt(faded.instanceId, faded.matrix);
      faded.mesh.instanceMatrix.needsUpdate = true;
    }
    this.fadedInstances = [];
    this.occlusionKey = '';
    for (const object of this.staticMeshes) {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        const material = object.material;
        if (Array.isArray(material)) material.forEach((entry) => entry.dispose());
        else material.dispose();
      }
      this.scene.remove(object);
    }
    this.staticMeshes = [];

    const terrainTiles = state.tiles;
    if (terrainTiles.length > 0) {
      const terrainGeometry = new THREE.BoxGeometry(1, 1, 1);
      const terrainMaterial = new THREE.MeshStandardMaterial({
        color: '#ffffff',
        vertexColors: true,
        roughness: 0.95,
      });
      const terrain = new THREE.InstancedMesh(terrainGeometry, terrainMaterial, terrainTiles.length);
      terrain.castShadow = false;
      terrain.receiveShadow = true;
      const matrix = new THREE.Matrix4();
      const position = new THREE.Vector3();
      const scale = new THREE.Vector3();
      const quaternion = new THREE.Quaternion();
      for (let i = 0; i < terrainTiles.length; i++) {
        const tile = terrainTiles[i];
        const tileHeight = Math.max(0.18, (tile.biome === 'water' ? 0.12 : tile.elevation * 0.14) + 0.18);
        position.set(
          tile.x - (state.width - 1) / 2,
          tileHeight / 2 - 0.06,
          tile.y - (state.height - 1) / 2
        );
        scale.set(1, tileHeight, 1);
        matrix.compose(position, quaternion, scale);
        terrain.setMatrixAt(i, matrix);
        const color = new THREE.Color(BIOME_COLORS[tile.biome] || '#608550');
        color.offsetHSL(0, 0, Math.max(-0.15, Math.min(0.12, (tile.elevation - 3) * 0.015)));
        terrain.setColorAt(i, color);
      }
      terrain.instanceMatrix.needsUpdate = true;
      if (terrain.instanceColor) terrain.instanceColor.needsUpdate = true;
      terrain.computeBoundingSphere();
      terrain.userData.kind = 'terrain';
      this.tileByInstance = terrainTiles;
      this.terrain = terrain;
      this.scene.add(terrain);
      this.staticMeshes.push(terrain);
    }

    const families = new Map<ModelFamily, BuildingInstanceLike[]>();
    for (const building of Object.values(state.buildings)) {
      if (building.constructionProgress <= 0) continue;
      const def = BUILDINGS[building.defId];
      if (!def) continue;
      const family = getModelFamily(def);
      const entries = families.get(family) || [];
      entries.push({ building, def });
      families.set(family, entries);
    }

    for (const [family, entries] of families) {
      const geometry = this.geometryForFamily(family);
      const material = new THREE.MeshStandardMaterial({
        color: '#ffffff',
        vertexColors: true,
        roughness: 0.7,
        metalness: family === 'infra' || family === 'industrial' ? 0.16 : 0.03,
      });
      const mesh = new THREE.InstancedMesh(geometry, material, entries.length);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const matrix = new THREE.Matrix4();
      const position = new THREE.Vector3();
      const scale = new THREE.Vector3();
      const rotation = new THREE.Quaternion();
      const originalMatrices: THREE.Matrix4[] = [];
      entries.forEach(({ building, def }, i) => {
        const footprint = getRotatedFootprint(def, building.rotation);
        const width = Math.max(0.35, footprint.w * 0.84);
        const depth = Math.max(0.35, footprint.h * 0.84);
        const height = this.modelHeight(family, building.level, building.constructionProgress);
        const worldX = building.x + (footprint.w - 1) / 2 - (state.width - 1) / 2;
        const worldZ = building.y + (footprint.h - 1) / 2 - (state.height - 1) / 2;
        const terrain = getTile(state, Math.round(building.x), Math.round(building.y));
        const groundY = (terrain?.biome === 'water' ? 0.18 : (terrain?.elevation ?? 0) * 0.14);
        position.set(worldX, groundY + height / 2, worldZ);
        scale.set(width, height, depth);
        rotation.setFromAxisAngle(new THREE.Vector3(0, 1, 0), building.rotation * Math.PI / 2);
        matrix.compose(position, rotation, scale);
        mesh.setMatrixAt(i, matrix);
        originalMatrices.push(matrix.clone());
        mesh.setColorAt(
          i,
          building.id === selectedBuildingId ? new THREE.Color('#e3bb6a') : getBuildingColor(def)
        );
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.userData.buildingIds = entries.map(({ building }) => building.id);
      mesh.userData.originalMatrices = originalMatrices;
      this.scene.add(mesh);
      this.staticMeshes.push(mesh);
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
        vertexColors: true,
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
          (tile.biome === 'water' ? 0.12 : tile.elevation * 0.14 + 0.12) + 0.025,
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
        const y = (tile.biome === 'water' ? 0.12 : tile.elevation * 0.14 + 0.12) + 0.015;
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
        opacity: 0.14,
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
      (targetTile?.elevation ?? 0) * 0.14 + this.modelHeight(getModelFamily(def), targetBuilding.level, 1) * 0.65,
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
        (tile.biome === 'water' ? 0.18 : tile.elevation * 0.14) + height / 2,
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
    switch (family) {
      case 'cylinder':
        return new THREE.CylinderGeometry(0.48, 0.58, 1, 12);
      case 'tower':
        return new THREE.CylinderGeometry(0.36, 0.72, 1, 8);
      case 'farm':
        return new THREE.BoxGeometry(1, 0.45, 1);
      case 'infra':
        return new THREE.BoxGeometry(1, 0.16, 1);
      case 'house':
      case 'industrial':
        return new THREE.BoxGeometry(1, 1, 1);
    }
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
        (tile?.elevation ?? 0) * 0.14 + 0.14,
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
          (tile?.elevation ?? 0) * 0.14 + 0.16,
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
    const update = (key: string, x: number, y: number, color: string, size: THREE.Vector3) => {
      active.add(key);
      let mesh = this.dynamicMeshes.get(key);
      if (!mesh) {
        mesh = new THREE.Mesh(this.dynamicGeometry!, this.dynamicMaterial!.clone());
        mesh.castShadow = true;
        this.dynamicMeshes.set(key, mesh);
        this.scene!.add(mesh);
      }
      mesh.material.color.set(color);
      mesh.position.set(
        x - (frame.state.width - 1) / 2,
        0.42,
        y - (frame.state.height - 1) / 2
      );
      mesh.scale.copy(size);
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
    const warningPositions: THREE.Vector3[] = [];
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
        const groundY = tile?.biome === 'water' ? 0.18 : (tile?.elevation ?? 0) * 0.14;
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
          warningPositions.push(
            new THREE.Vector3(
              centerX - (frame.state.width - 1) / 2,
              groundY + buildingHeight + 0.36,
              centerY - (frame.state.height - 1) / 2
            )
          );
        }
      }
    }
    this.updateWarningMarkers(warningPositions);
    const trains = frame.input.trainHitboxes;
    if (trains) {
      trains.length = 0;
      for (const train of Object.values(frame.state.trains)) {
        const pos = this.gridToScreen(train.x, train.y, 1, frame.camera, frame.state, frame.width, frame.height);
        if (pos) trains.push({ trainId: train.id, x: pos.sx, y: pos.sy, r: 18 });
      }
    }
  }

  private updateWarningMarkers(positions: THREE.Vector3[]): void {
    if (!this.scene || !this.warningGeometry || !this.warningMaterial) return;
    if (positions.length !== this.warningCapacity) {
      if (this.warningMesh) this.scene.remove(this.warningMesh);
      this.warningCapacity = positions.length;
      this.warningMesh =
        positions.length > 0
          ? new THREE.InstancedMesh(this.warningGeometry, this.warningMaterial, positions.length)
          : null;
      if (this.warningMesh) this.scene.add(this.warningMesh);
    }
    if (!this.warningMesh) return;
    const matrix = new THREE.Matrix4();
    const scale = new THREE.Vector3(1, 1, 1);
    const rotation = new THREE.Quaternion();
    positions.forEach((position, index) => {
      matrix.compose(position, rotation, scale);
      this.warningMesh?.setMatrixAt(index, matrix);
    });
    this.warningMesh.count = positions.length;
    this.warningMesh.instanceMatrix.needsUpdate = true;
  }
}

interface BuildingInstanceLike {
  building: GameState['buildings'][string];
  def: BuildingDef;
}
