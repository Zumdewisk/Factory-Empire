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
  if (/tower|reactor|stack|drill|pump|mine|quarry|advanced_.*extractor/i.test(def.id)) return 'tower';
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

function getForestTreeSignature(state: GameState): number {
  let signature = 2166136261;
  for (let i = 0; i < state.tiles.length; i++) {
    const tile = state.tiles[i];
    if (tile?.deposit !== 'wood' || tile.depositAmount <= 0) continue;
    signature = Math.imul(signature ^ (i + 1), 16777619);
  }
  return signature >>> 0;
}

class BuildingModelBuilder {
  private readonly parts: THREE.BufferGeometry[] = [];

  box(
    width: number,
    height: number,
    depth: number,
    x: number,
    y: number,
    z: number,
    color: THREE.ColorRepresentation,
    rotationZ = 0,
    rotationY = 0,
    rotationX = 0
  ): void {
    const geometry = new THREE.BoxGeometry(width, height, depth);
    geometry.rotateX(rotationX);
    geometry.rotateZ(rotationZ);
    geometry.rotateY(rotationY);
    geometry.translate(x, y, z);
    this.add(geometry, color);
  }

  cylinder(
    radiusTop: number,
    radiusBottom: number,
    height: number,
    x: number,
    y: number,
    z: number,
    color: THREE.ColorRepresentation,
    segments = 12,
    rotationZ = 0
  ): void {
    const geometry = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments);
    geometry.rotateZ(rotationZ);
    geometry.translate(x, y, z);
    this.add(geometry, color);
  }

  cone(
    radius: number,
    height: number,
    x: number,
    y: number,
    z: number,
    color: THREE.ColorRepresentation,
    segments = 8
  ): void {
    const geometry = new THREE.ConeGeometry(radius, height, segments);
    geometry.translate(x, y, z);
    this.add(geometry, color);
  }

  sphere(
    radius: number,
    x: number,
    y: number,
    z: number,
    color: THREE.ColorRepresentation,
    widthSegments = 8,
    heightSegments = 6
  ): void {
    const geometry = new THREE.SphereGeometry(radius, widthSegments, heightSegments);
    geometry.translate(x, y, z);
    this.add(geometry, color);
  }

  beam(
    from: THREE.Vector3,
    to: THREE.Vector3,
    thickness: number,
    color: THREE.ColorRepresentation,
    depth = thickness
  ): void {
    const direction = to.clone().sub(from);
    const geometry = new THREE.BoxGeometry(thickness, direction.length(), depth);
    geometry.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize())
    );
    geometry.translate(
      (from.x + to.x) / 2,
      (from.y + to.y) / 2,
      (from.z + to.z) / 2
    );
    this.add(geometry, color);
  }

  torus(
    radius: number,
    tube: number,
    x: number,
    y: number,
    z: number,
    color: THREE.ColorRepresentation,
    rotationX = Math.PI / 2
  ): void {
    const geometry = new THREE.TorusGeometry(radius, tube, 6, 14);
    geometry.rotateX(rotationX);
    geometry.translate(x, y, z);
    this.add(geometry, color);
  }

  finish(): THREE.BufferGeometry {
    return mergeModelParts(this.parts);
  }

  private add(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation): void {
    addVertexColor(geometry, color);
    this.parts.push(geometry);
  }
}

function createForestTreeGeometry(type: 'pine' | 'broadleaf'): THREE.BufferGeometry {
  const tree = new BuildingModelBuilder();
  tree.cylinder(0.035, 0.055, 0.42, 0, 0.21, 0, '#65452f', 8);
  if (type === 'pine') {
    tree.cone(0.24, 0.46, 0, 0.43, 0, '#315a32', 9);
    tree.cone(0.2, 0.4, 0, 0.64, 0, '#3c713c', 9);
    tree.cone(0.14, 0.34, 0, 0.82, 0, '#4b8246', 9);
  } else {
    tree.beam(new THREE.Vector3(0, 0.28, 0), new THREE.Vector3(-0.15, 0.58, 0), 0.045, '#65452f');
    tree.beam(new THREE.Vector3(0, 0.31, 0), new THREE.Vector3(0.16, 0.61, 0.02), 0.045, '#65452f');
    tree.sphere(0.19, -0.13, 0.62, 0, '#477a3e');
    tree.sphere(0.2, 0.12, 0.66, 0.015, '#568943');
    tree.sphere(0.17, 0, 0.78, -0.015, '#64984b');
  }
  return tree.finish();
}

function createBuildingModelGeometry(def: BuildingDef): THREE.BufferGeometry {
  const model = new BuildingModelBuilder();
  const identity = `${def.id} ${def.name}`.toLowerCase();
  const wall = getBuildingColor(def);
  const roof = new THREE.Color(def.roofColor || def.color);
  const accent = new THREE.Color(def.accentColor || '#d49b38');
  const metal = new THREE.Color('#59656a');
  const dark = new THREE.Color('#343b3e');
  const glass = new THREE.Color('#57818a');
  const trim = new THREE.Color('#e0d1ad');
  const resourceColors: Record<string, string> = {
    wood: '#8a603a',
    stone: '#99978d',
    iron: '#a16e58',
    coal: '#383d43',
    copper: '#c77743',
    sand: '#d3bd83',
    clay: '#a65e48',
    oil: '#272b30',
  };
  const resourceColor = resourceColors[def.requiredDeposit?.[0] ?? ''] || '#99978d';
  let hash = 0;
  for (let i = 0; i < def.id.length; i++) hash = (hash * 31 + def.id.charCodeAt(i)) | 0;
  const variant = Math.abs(hash);

  const foundation = () => model.box(0.96, 0.08, 0.96, 0, 0.04, 0, dark);
  const windows = (count = 3, y = 0.38, width = 0.085, height = 0.13) => {
    for (let i = 0; i < count; i++) {
      const x = count === 1 ? 0 : -0.31 + (0.62 * i) / (count - 1);
      model.box(width + 0.035, height + 0.035, 0.035, x, y, 0.422, trim);
      model.box(width, height, 0.018, x, y, 0.445, glass);
      model.box(0.012, height, 0.009, x, y, 0.457, '#c6d9d3');
    }
  };
  const door = (x = 0, width = 0.13, height = 0.27) => {
    model.box(width, height, 0.035, x, height / 2 + 0.08, 0.425, '#654b37');
    model.box(0.025, 0.035, 0.015, x + width * 0.28, height / 2 + 0.08, 0.45, '#e3b65d');
  };
  const gabledShell = (
    bodyWidth = 0.84,
    bodyDepth = 0.82,
    bodyHeight = 0.53,
    bodyColor: THREE.ColorRepresentation = wall,
    windowCount = 3
  ) => {
    foundation();
    model.box(bodyWidth, bodyHeight, bodyDepth, 0, 0.08 + bodyHeight / 2, 0, bodyColor);
    model.box(0.58, 0.065, bodyDepth + 0.08, -0.2, 0.69, 0, roof, 0.52);
    model.box(0.58, 0.065, bodyDepth + 0.08, 0.2, 0.69, 0, roof, -0.52);
    model.box(0.055, 0.055, bodyDepth + 0.1, 0, 0.82, 0, accent);
    windows(windowCount, 0.38);
    door();
  };
  const flatShell = (
    bodyWidth = 0.88,
    bodyDepth = 0.82,
    bodyHeight = 0.58,
    bodyColor: THREE.ColorRepresentation = wall,
    windowCount = 4
  ) => {
    foundation();
    model.box(bodyWidth, bodyHeight, bodyDepth, 0, 0.08 + bodyHeight / 2, 0, bodyColor);
    model.box(bodyWidth + 0.04, 0.065, bodyDepth + 0.04, 0, 0.12 + bodyHeight, 0, roof);
    windows(windowCount, 0.39, 0.07, 0.12);
    door(0.29, 0.19, 0.38);
  };
  const chimney = (x: number, z: number, height = 0.4) => {
    model.cylinder(0.055, 0.075, height, x, 0.5 + height / 2, z, dark, 8);
    model.cylinder(0.075, 0.075, 0.045, x, 0.5 + height, z, accent, 8);
  };
  const tank = (x: number, z: number, radius = 0.2, height = 0.66) => {
    model.cylinder(radius * 0.88, radius, height, x, 0.08 + height / 2, z, wall, 14);
    model.cylinder(radius * 0.9, radius * 0.9, 0.035, x, 0.08 + height * 0.55, z, trim, 14);
    model.cylinder(radius * 0.9, radius * 0.9, 0.035, x, 0.08 + height * 0.84, z, trim, 14);
    model.cone(radius, 0.16, x, 0.08 + height + 0.08, z, roof, 12);
    model.box(0.025, height * 0.8, 0.025, x + radius * 0.72, 0.08 + height * 0.46, z + radius * 0.72, metal);
    for (let y = 0.18; y < height * 0.85; y += 0.13) {
      model.box(0.07, 0.018, 0.025, x + radius * 0.83, y, z + radius * 0.83, accent);
    }
  };
  const addMachineBlocks = (count = 3) => {
    for (let i = 0; i < count; i++) {
      const x = -0.3 + i * (0.6 / Math.max(1, count - 1));
      model.box(0.13, 0.2 + ((variant + i) % 3) * 0.045, 0.15, x, 0.18, -0.25, metal);
      model.box(0.09, 0.035, 0.17, x, 0.29 + ((variant + i) % 3) * 0.045, -0.25, accent);
    }
  };

  if (def.isRoad) {
    model.box(0.98, 0.1, 0.98, 0, 0.05, 0, '#665f52');
    for (let x = -0.34; x <= 0.34; x += 0.22) {
      for (let z = -0.34; z <= 0.34; z += 0.22) {
        const stoneTone = (Math.abs(Math.round(x * 10) + Math.round(z * 10)) + variant) % 3;
        const stoneColor = stoneTone === 0 ? '#aaa18b' : stoneTone === 1 ? '#8a8374' : '#756f64';
        model.box(0.19, 0.045, 0.19, x, 0.12, z, stoneColor);
      }
    }
  } else if (def.isBelt) {
    if (/underground/i.test(identity)) {
      model.box(0.98, 0.05, 0.98, 0, 0.025, 0, dark);
      model.box(0.84, 0.12, 0.12, 0, 0.1, -0.32, metal);
      model.box(0.84, 0.12, 0.12, 0, 0.1, 0.32, metal);
      model.box(0.54, 0.025, 0.44, 0, 0.13, 0, '#29343a');
      model.box(0.4, 0.045, 0.12, 0, 0.16, 0.34, accent);
      model.box(0.18, 0.16, 0.18, 0, 0.13, -0.34, wall);
    } else {
      const raised = /bridge|ramp/i.test(identity);
      const isRamp = /ramp/i.test(identity);
      const beltY = /bridge/i.test(identity) ? 0.62 : isRamp ? 0.4 : 0.32;
      const incline = isRamp ? 0.32 : 0;
      const legHeight = beltY - 0.12;
      for (const z of [-0.42, 0.42]) {
        for (const x of [-0.31, 0.31]) {
          model.box(0.055, legHeight, 0.055, x, legHeight / 2, z, metal);
          model.box(0.09, 0.045, 0.09, x, 0.025, z, dark);
        }
      }
      for (const x of [-0.35, 0.35]) {
        model.box(0.07, 0.13, 0.98, x, beltY - 0.055, 0, metal, 0, 0, incline);
      }
      for (const z of [-0.44, 0, 0.44]) {
        model.box(0.73, 0.045, 0.055, 0, beltY - 0.1, z, dark);
      }
      for (let z = -0.39; z <= 0.39; z += 0.13) {
        model.cylinder(0.045, 0.045, 0.62, 0, beltY, z, '#89949a', 10, Math.PI / 2);
      }
      model.box(0.67, 0.035, 0.98, 0, beltY + 0.04, 0, '#30373b', 0, 0, incline);
      for (let z = -0.4; z <= 0.4; z += 0.15) {
        model.box(0.64, 0.012, 0.025, 0, beltY + 0.064, z, '#59656a', 0, 0, incline);
      }
      for (const x of [-0.4, 0.4]) {
        model.box(0.055, 0.15, 0.99, x, beltY + 0.13, 0, accent, 0, 0, incline);
        model.box(0.035, 0.07, 0.99, x, beltY + 0.24, 0, trim, 0, 0, incline);
      }
      model.box(0.14, 0.17, 0.19, 0.44, beltY - 0.02, -0.31, dark);
      model.cylinder(0.08, 0.08, 0.1, 0.44, beltY - 0.02, -0.31, accent, 10, Math.PI / 2);
      if (/splitter|merger|filter/i.test(identity)) {
        model.box(0.2, 0.19, 0.24, 0, beltY + 0.14, 0, accent);
        model.box(0.42, 0.06, 0.2, 0, beltY + 0.22, -0.23, metal);
        if (/splitter|merger/i.test(identity)) {
          model.box(0.18, 0.045, 0.31, -0.28, beltY + 0.06, 0.2, '#30373b', 0, -0.45);
          model.box(0.18, 0.045, 0.31, 0.28, beltY + 0.06, 0.2, '#30373b', 0, 0.45);
          model.box(0.04, 0.2, 0.18, 0, beltY + 0.23, -0.27, trim);
        }
        if (/filter/i.test(identity)) {
          model.beam(new THREE.Vector3(-0.2, beltY + 0.35, 0.08), new THREE.Vector3(0.18, beltY + 0.08, 0.08), 0.035, '#d6a64f');
        }
      }
      if (/loader|unloader/i.test(identity)) {
        model.box(0.38, 0.12, 0.3, 0, beltY + 0.28, 0.24, roof);
        model.box(0.26, 0.14, 0.18, 0, beltY + 0.15, 0.24, dark);
      }
    }
  } else if (def.isRail) {
    if (/tunnel/i.test(identity)) {
      model.box(0.18, 0.7, 0.18, -0.39, 0.35, 0.36, dark);
      model.box(0.18, 0.7, 0.18, 0.39, 0.35, 0.36, dark);
      model.box(0.96, 0.13, 0.18, 0, 0.72, 0.36, roof);
      model.box(0.62, 0.52, 0.05, 0, 0.29, 0.27, '#202a2d');
    }
    if (/bridge/i.test(identity)) {
      model.box(0.82, 0.13, 0.98, 0, 0.35, 0, '#62686a');
      for (const x of [-0.34, 0.34]) {
        model.box(0.12, 0.35, 0.12, x, 0.175, 0, metal);
      }
      for (const x of [-0.28, 0.28]) model.box(0.045, 0.055, 0.98, x, 0.45, 0, '#8a8e8d');
    } else {
      model.box(0.92, 0.07, 0.2, 0, 0.07, 0, '#6d5840');
      for (let z = -0.43; z <= 0.43; z += 0.17) {
        model.box(0.78, 0.045, 0.065, 0, 0.11, z, '#765d42');
      }
      model.box(0.045, 0.07, 0.98, -0.28, 0.16, 0, '#8a8e8d');
      model.box(0.045, 0.07, 0.98, 0.28, 0.16, 0, '#8a8e8d');
    }
    if (/station/i.test(identity)) {
      model.box(0.74, 0.18, 0.17, 0, 0.2, -0.3, trim);
      model.box(0.68, 0.31, 0.28, 0, 0.43, -0.3, wall);
      model.box(0.72, 0.06, 0.32, 0, 0.62, -0.3, roof);
      for (const x of [-0.2, 0, 0.2]) model.box(0.08, 0.11, 0.02, x, 0.43, -0.14, glass);
    }
    if (/sales/i.test(identity)) {
      model.box(0.58, 0.08, 0.04, 0, 0.83, 0.45, accent);
      model.box(0.18, 0.22, 0.08, 0, 0.16, -0.28, wall);
    }
  } else if (def.isPowerLine) {
    foundation();
    model.cylinder(0.055, 0.055, 0.82, 0, 0.16, 0, metal, 10, Math.PI / 2);
    for (const x of [-0.38, 0.38]) {
      model.cylinder(0.09, 0.09, 0.06, x, 0.16, 0, accent, 10, Math.PI / 2);
      model.box(0.08, 0.08, 0.08, x, 0.16, 0, trim);
    }
  } else if (def.isWaterPipe) {
    model.box(0.92, 0.06, 0.92, 0, 0.03, 0, dark);
    model.cylinder(0.08, 0.08, 0.85, 0, 0.19, 0, '#658d9b', 12, Math.PI / 2);
    for (const x of [-0.3, 0.3]) {
      model.cylinder(0.12, 0.12, 0.06, x, 0.19, 0, accent, 10, Math.PI / 2);
    }
  } else if (def.isPlatform) {
    model.box(0.96, 0.12, 0.96, 0, 0.38, 0, wall);
    model.box(0.98, 0.045, 0.98, 0, 0.46, 0, accent);
    for (const x of [-0.38, 0.38]) {
      for (const z of [-0.38, 0.38]) model.box(0.08, 0.38, 0.08, x, 0.19, z, metal);
    }
  } else if (def.category === 'extraction') {
    if (/oil_pump/i.test(identity)) {
      foundation();
      for (const x of [-0.3, 0.3]) {
        model.beam(new THREE.Vector3(x, 0.1, 0), new THREE.Vector3(x * 0.55, 0.78, 0), 0.045, metal);
      }
      model.beam(new THREE.Vector3(-0.38, 0.78, 0), new THREE.Vector3(0.38, 0.78, 0), 0.055, accent);
      model.beam(new THREE.Vector3(-0.15, 0.78, 0), new THREE.Vector3(0.22, 0.56, 0), 0.055, dark);
      model.cylinder(0.07, 0.08, 0.36, 0.29, 0.47, 0, metal, 10);
      model.box(0.18, 0.07, 0.2, -0.25, 0.24, 0, wall);
    } else if (/water_pump/i.test(identity)) {
      gabledShell(0.66, 0.64, 0.42, wall, 1);
      model.cylinder(0.12, 0.15, 0.34, -0.25, 0.2, -0.24, metal, 12);
      model.cylinder(0.035, 0.035, 0.42, 0.28, 0.34, 0.22, glass, 8);
    } else if (/lumber|woodcutter/i.test(identity)) {
      gabledShell(0.82, 0.82, 0.5, wall, 2);
      for (let i = 0; i < 4; i++) {
        model.cylinder(0.045, 0.045, 0.36, -0.3 + i * 0.1, 0.11, -0.32, '#8a603a', 8, Math.PI / 2);
      }
      model.box(0.22, 0.08, 0.16, 0.3, 0.12, -0.28, accent);
    } else if (/mine|quarry|advanced|deep|core/i.test(identity)) {
      gabledShell(0.64, 0.58, 0.4, wall, 1);
      for (const x of [-0.32, 0.32]) {
        model.beam(new THREE.Vector3(x, 0.5, 0.18), new THREE.Vector3(x, 0.92, 0.18), 0.045, metal);
      }
      model.beam(new THREE.Vector3(-0.38, 0.9, 0.18), new THREE.Vector3(0.38, 0.9, 0.18), 0.05, accent);
      model.cylinder(0.12, 0.08, 0.24, 0.1, 0.12, -0.32, resourceColor, 7);
      model.cylinder(0.1, 0.07, 0.18, -0.12, 0.1, -0.28, new THREE.Color(resourceColor).multiplyScalar(0.8), 7);
      if (/advanced|deep|core/i.test(identity)) {
        model.cylinder(0.12, 0.16, 0.5, 0, 0.46, 0, '#4da9b2', 12);
        model.torus(0.18, 0.025, 0, 0.45, 0, accent);
      }
    } else if (/sand/i.test(identity)) {
      foundation();
      model.box(0.8, 0.16, 0.6, 0, 0.14, 0, '#c7ae78');
      for (let i = 0; i < 3; i++) {
        model.cone(0.17, 0.2, -0.25 + i * 0.25, 0.25, -0.2, '#d3bd83', 7);
      }
      model.cylinder(0.09, 0.14, 0.32, 0.29, 0.3, 0.16, metal, 10);
      model.beam(new THREE.Vector3(-0.3, 0.15, 0.28), new THREE.Vector3(0.28, 0.55, 0.28), 0.055, accent);
    } else if (/clay/i.test(identity)) {
      foundation();
      model.box(0.76, 0.12, 0.62, 0, 0.13, 0, '#8e5643');
      model.box(0.48, 0.05, 0.36, 0, 0.22, 0, '#a65e48');
      model.cylinder(0.07, 0.09, 0.34, -0.25, 0.28, -0.2, metal, 10);
      model.box(0.12, 0.28, 0.12, 0.25, 0.22, 0.24, roof);
    } else {
      foundation();
      model.box(0.48, 0.28, 0.42, 0, 0.22, 0.05, wall);
      model.cone(0.31, 0.3, 0, 0.53, 0.05, roof);
      model.cylinder(0.08, 0.16, 0.34, 0.29, 0.19, -0.22, metal, 10);
      model.box(0.28, 0.12, 0.22, -0.25, 0.13, -0.25, accent);
    }
  } else if (def.category === 'processing') {
    if (/refinery|chemical|petro|oil/i.test(identity)) {
      flatShell(0.9, 0.78, 0.46, wall, 2);
      tank(-0.25, -0.22, 0.17, 0.67);
      tank(0.23, -0.22, 0.17, 0.58);
      chimney(0.34, 0.24, 0.38);
      model.beam(new THREE.Vector3(-0.32, 0.45, 0.3), new THREE.Vector3(0.32, 0.45, 0.3), 0.045, accent);
      model.beam(new THREE.Vector3(-0.25, 0.58, 0.28), new THREE.Vector3(0.25, 0.58, 0.28), 0.035, metal);
    } else if (/furnace|smelt|foundry|kiln/i.test(identity)) {
      flatShell(0.9, 0.84, 0.56, wall, 2);
      for (const x of [-0.28, 0.25]) {
        model.cylinder(0.14, 0.18, 0.45, x, 0.43, -0.12, dark, 10);
        model.box(0.16, 0.12, 0.035, x, 0.22, 0.39, '#e58a42');
      }
      chimney(0.32, -0.28, 0.42);
      if (/brick|kiln/i.test(identity)) {
        for (let i = 0; i < 4; i++) model.box(0.16, 0.08, 0.13, -0.3 + i * 0.19, 0.12, -0.35, '#a35f42');
      }
    } else if (/glass|crystal/i.test(identity)) {
      flatShell(0.9, 0.84, 0.5, wall, 2);
      model.box(0.72, 0.24, 0.62, 0, 0.72, -0.03, glass);
      chimney(0.32, -0.28, 0.36);
      model.cylinder(0.12, 0.16, 0.25, -0.28, 0.2, -0.28, accent, 10);
    } else {
      flatShell(0.9, 0.84, 0.55, wall, 4);
      addMachineBlocks(3 + (variant % 2));
      if (/saw|cutter|crusher/i.test(identity)) {
        model.torus(0.14, 0.025, -0.28, 0.24, 0.27, accent, 0);
      }
      if (/textile|mill/i.test(identity)) {
        for (let x = -0.3; x <= 0.3; x += 0.3) model.box(0.16, 0.22, 0.22, x, 0.78, -0.2, roof);
      } else {
        chimney(0.34, -0.3, 0.3);
      }
    }
  } else if (def.category === 'manufacturing') {
    if (/vehicle|automotive/i.test(identity)) {
      flatShell(0.94, 0.86, 0.5, wall, 2);
      model.box(0.34, 0.22, 0.22, -0.2, 0.19, -0.28, accent);
      model.box(0.28, 0.14, 0.18, 0.2, 0.15, -0.28, '#66818a');
      for (const x of [-0.28, 0.2]) {
        model.cylinder(0.07, 0.07, 0.04, x, 0.12, -0.28, dark, 10, Math.PI / 2);
      }
      model.box(0.75, 0.35, 0.04, 0, 0.35, 0.4, dark);
    } else if (/electronic|robot|quantum|computer|fusion|advanced/i.test(identity)) {
      flatShell(0.9, 0.84, 0.54, wall, 3);
      for (let i = 0; i < 3; i++) {
        const x = -0.28 + i * 0.28;
        model.cylinder(0.075, 0.09, 0.52, x, 0.5, -0.16, i === 1 ? '#58bac3' : metal, 12);
        model.box(0.13, 0.035, 0.16, x, 0.78, -0.16, accent);
      }
      model.beam(new THREE.Vector3(-0.35, 0.82, 0.25), new THREE.Vector3(0.35, 0.82, 0.25), 0.025, '#62c4c6');
    } else if (/clothing|textile/i.test(identity)) {
      flatShell(0.9, 0.82, 0.54, wall, 4);
      for (let i = 0; i < 4; i++) {
        model.box(0.1, 0.2, 0.12, -0.3 + i * 0.2, 0.76, -0.2, i % 2 ? accent : '#77a1a1');
      }
      addMachineBlocks(2);
    } else if (/construction|material/i.test(identity)) {
      flatShell(0.9, 0.82, 0.54, wall, 3);
      for (let row = 0; row < 2; row++) {
        for (let i = 0; i < 3; i++) {
          model.box(0.17, 0.1, 0.14, -0.28 + i * 0.28, 0.13 + row * 0.11, -0.28, row ? '#8a7770' : '#aa6d52');
        }
      }
    } else if (/alloy|foundry/i.test(identity)) {
      flatShell(0.9, 0.82, 0.54, wall, 2);
      for (const x of [-0.24, 0.24]) {
        model.cylinder(0.12, 0.16, 0.4, x, 0.35, -0.18, dark, 10);
        model.box(0.14, 0.1, 0.035, x, 0.18, 0.34, '#e58a42');
      }
      chimney(0.32, -0.28, 0.38);
    } else if (/energy_cell|battery/i.test(identity)) {
      flatShell(0.9, 0.82, 0.54, wall, 3);
      for (let i = 0; i < 4; i++) {
        const x = -0.3 + i * 0.2;
        model.box(0.12, 0.26, 0.12, x, 0.78, -0.18, i % 2 ? '#529ba8' : '#59656a');
        model.box(0.07, 0.035, 0.07, x, 0.93, -0.18, accent);
      }
    } else {
      flatShell(0.9, 0.82, 0.56, wall, 4);
      addMachineBlocks(3);
      if (/furniture|wood|tool|machine/i.test(identity)) {
        for (let i = 0; i < 3; i++) {
          model.box(0.16, 0.12, 0.16, -0.27 + i * 0.27, 0.13, -0.3, accent);
        }
      } else {
        chimney(0.32, -0.28, 0.32);
      }
    }
  } else if (def.category === 'agriculture') {
    if (/orchard/i.test(identity)) {
      model.box(0.96, 0.09, 0.96, 0, 0.045, 0, '#76583a');
      for (const x of [-0.28, 0, 0.28]) {
        for (const z of [-0.28, 0.2]) {
          model.cylinder(0.035, 0.045, 0.25, x, 0.21, z, '#765035', 7);
          model.sphere(0.15, x, 0.42, z, variant % 2 ? '#668844' : '#76964b');
          model.sphere(0.045, x + 0.05, 0.45, z, accent, 6, 5);
        }
      }
    } else if (/livestock|cattle|dairy|ranch/i.test(identity)) {
      gabledShell(0.86, 0.72, 0.51, wall, 2);
      for (const x of [-0.35, -0.12, 0.12, 0.35]) {
        model.box(0.035, 0.23, 0.035, x, 0.12, -0.3, trim);
      }
      model.box(0.78, 0.035, 0.04, 0, 0.16, -0.3, trim);
      model.box(0.78, 0.035, 0.04, 0, 0.27, -0.3, trim);
      for (const x of [-0.22, 0.18]) {
        model.sphere(0.075, x, 0.17, -0.1, '#e5ddd0');
        model.sphere(0.045, x, 0.18, -0.02, dark);
      }
      if (/dairy/i.test(identity)) tank(0.29, -0.25, 0.11, 0.45);
    } else if (/greenhouse/i.test(identity)) {
      foundation();
      model.box(0.84, 0.48, 0.82, 0, 0.32, 0, '#79a7a4');
      model.box(0.87, 0.045, 0.88, 0, 0.58, 0, metal, 0.52);
      model.box(0.04, 0.52, 0.04, -0.38, 0.34, -0.36, metal);
      model.box(0.04, 0.52, 0.04, 0.38, 0.34, -0.36, metal);
      for (const x of [-0.24, 0, 0.24]) model.box(0.025, 0.48, 0.82, x, 0.33, 0, trim);
      for (let z = -0.25; z <= 0.25; z += 0.24) model.box(0.78, 0.06, 0.035, 0, 0.15, z, '#678747');
    } else if (/mill/i.test(identity)) {
      gabledShell(0.7, 0.72, 0.54, wall, 2);
      model.cylinder(0.055, 0.075, 0.38, 0.25, 0.62, 0.32, metal, 8);
      model.beam(new THREE.Vector3(0.25, 0.62, 0.32), new THREE.Vector3(0.25, 0.92, 0.32), 0.045, trim);
      model.beam(new THREE.Vector3(0.1, 0.77, 0.32), new THREE.Vector3(0.4, 0.77, 0.32), 0.045, trim);
    } else if (/bakery|butcher/i.test(identity)) {
      gabledShell(0.82, 0.78, 0.48, wall, 2);
      model.box(0.62, 0.1, 0.06, 0, 0.65, 0.45, accent);
      model.box(0.35, 0.13, 0.025, 0, 0.53, 0.46, '#f0d7a4');
    } else {
      model.box(0.98, 0.07, 0.98, 0, 0.035, 0, '#76583a');
      const rows = /wheat|grain/i.test(identity) ? 5 : 4;
      for (let row = 0; row < rows; row++) {
        const z = -0.36 + row * (0.72 / Math.max(1, rows - 1));
        model.box(0.84, 0.055, 0.05, 0, 0.1, z, '#574936');
        for (let x = -0.32; x <= 0.32; x += 0.16) {
          model.cylinder(0.018, 0.025, 0.17, x, 0.2, z, /wheat|grain/i.test(identity) ? '#c2a147' : '#6a9043', 5);
          model.sphere(0.035, x, 0.29, z, accent, 5, 4);
        }
      }
      if (/automated|mega/i.test(identity)) {
        model.box(0.26, 0.16, 0.18, 0, 0.16, 0.33, accent);
        for (const x of [-0.1, 0.1]) model.cylinder(0.05, 0.05, 0.035, x, 0.12, 0.33, dark, 8, Math.PI / 2);
      }
    }
  } else if (def.category === 'storage') {
    if (/tank|silo|reservoir|vessel/i.test(identity)) {
      foundation();
      const count = /silo|reservoir/i.test(identity) ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const x = count === 1 ? 0 : (i === 0 ? -0.22 : 0.22);
        tank(x, -0.03, count === 1 ? 0.33 : 0.21, 0.75);
      }
    } else {
      flatShell(0.94, 0.86, 0.56, /cold|refriger/i.test(identity) ? '#7698a4' : wall, 4);
      for (let i = 0; i < 3; i++) {
        const x = -0.28 + i * 0.28;
        model.box(0.18, 0.35, 0.04, x, 0.28, 0.43, dark);
        model.box(0.14, 0.28, 0.02, x, 0.28, 0.46, /cold|refriger/i.test(identity) ? '#91c4ce' : '#887050');
      }
      if (/distribution/i.test(identity)) {
        for (const x of [-0.3, 0, 0.3]) model.box(0.18, 0.12, 0.18, x, 0.12, -0.34, accent);
      }
    }
  } else if (def.category === 'residential') {
    if (/apartment|arcology|residential_complex/i.test(identity)) {
      foundation();
      const floors = /arcology/i.test(identity) ? 5 : 4;
      for (let floor = 0; floor < floors; floor++) {
        const y = 0.09 + floor * (0.78 / floors);
        model.box(0.78 - (floor % 2) * 0.05, 0.78 / floors - 0.025, 0.72, 0, y + 0.78 / floors / 2, 0, floor % 2 ? wall : roof);
        for (let x = -0.27; x <= 0.27; x += 0.18) {
          model.box(0.09, 0.12, 0.025, x, y + 0.09, 0.37, glass);
          model.box(0.12, 0.045, 0.07, x, y + 0.025, 0.4, accent);
        }
      }
      model.box(0.12, 0.14, 0.12, 0, 0.95, 0, metal);
    } else if (/barrack/i.test(identity)) {
      gabledShell(0.92, 0.76, 0.52, wall, 5);
      for (let i = 0; i < 3; i++) model.box(0.015, 0.55, 0.84, -0.31 + i * 0.31, 0.36, 0, roof);
    } else if (/manor/i.test(identity)) {
      gabledShell(0.58, 0.7, 0.54, wall, 2);
      model.box(0.24, 0.36, 0.7, -0.28, 0.26, 0, wall);
      model.box(0.24, 0.36, 0.7, 0.28, 0.26, 0, wall);
      for (const x of [-0.35, -0.2, 0.2, 0.35]) model.box(0.035, 0.42, 0.035, x, 0.22, 0.39, trim);
    } else {
      gabledShell(0.82, 0.78, 0.53, wall, /townhouse/i.test(identity) ? 4 : 3);
      if (/townhouse/i.test(identity)) {
        model.box(0.055, 0.53, 0.84, -0.2, 0.345, 0, roof);
        model.box(0.055, 0.53, 0.84, 0.2, 0.345, 0, roof);
        door(-0.23, 0.1, 0.25);
        door(0.23, 0.1, 0.25);
      }
    }
  } else if (def.category === 'commercial') {
    flatShell(0.88, 0.8, 0.52, wall, /mall|market/i.test(identity) ? 5 : 3);
    const signColor = /bakery/i.test(identity) ? '#c87f53' :
      /grocery|market/i.test(identity) ? '#6d9650' :
      /clothing|boutique/i.test(identity) ? '#9a6f9c' :
      /furniture/i.test(identity) ? '#98714b' : accent;
    model.box(0.7, 0.1, 0.05, 0, 0.69, 0.43, signColor);
    model.box(0.88, 0.07, 0.16, 0, 0.55, 0.48, roof);
    if (/mall|market/i.test(identity)) {
      model.box(0.92, 0.18, 0.86, 0, 0.78, 0, wall);
      for (let x = -0.3; x <= 0.3; x += 0.3) model.box(0.14, 0.08, 0.14, x, 0.91, -0.2, trim);
    }
  } else if (def.category === 'infrastructure') {
    if (/wind_turbine/i.test(identity)) {
      foundation();
      model.cylinder(0.035, 0.085, 0.62, 0, 0.35, 0, trim, 10);
      model.sphere(0.09, 0, 0.67, 0, metal);
      for (let blade = 0; blade < 3; blade++) {
        const angle = blade * Math.PI * 2 / 3;
        const end = new THREE.Vector3(Math.sin(angle) * 0.29, 0.67 + Math.cos(angle) * 0.29, 0);
        model.beam(new THREE.Vector3(0, 0.67, 0), end, 0.055, '#e7e4dc', 0.07);
      }
    } else if (/solar/i.test(identity)) {
      foundation();
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 3; col++) {
          const x = -0.29 + col * 0.29;
          const z = -0.2 + row * 0.4;
          model.box(0.24, 0.035, 0.28, x, 0.38, z, '#416b87', -0.32);
          model.box(0.025, 0.28, 0.025, x, 0.2, z, metal);
        }
      }
    } else if (/water_tower/i.test(identity)) {
      foundation();
      for (const x of [-0.28, 0.28]) {
        for (const z of [-0.28, 0.28]) model.beam(new THREE.Vector3(x, 0.08, z), new THREE.Vector3(x * 0.55, 0.65, z * 0.55), 0.045, metal);
      }
      model.cylinder(0.32, 0.3, 0.28, 0, 0.75, 0, wall, 14);
      model.cone(0.33, 0.12, 0, 0.94, 0, roof, 14);
    } else if (/dam|hydro/i.test(identity)) {
      model.box(0.96, 0.68, 0.38, 0, 0.34, 0, wall);
      for (let x = -0.3; x <= 0.3; x += 0.2) {
        model.box(0.1, 0.4, 0.1, x, 0.22, 0.24, '#6a9aa0');
        model.box(0.12, 0.06, 0.13, x, 0.45, 0.24, trim);
      }
    } else if (/power_plant|coal/i.test(identity)) {
      flatShell(0.9, 0.82, 0.54, wall, 3);
      for (const x of [-0.28, 0.28]) {
        model.cylinder(0.14, 0.2, 0.48, x, 0.36, -0.18, metal, 12);
        model.cylinder(0.08, 0.11, 0.38, x, 0.73, -0.18, dark, 10);
        model.cylinder(0.13, 0.13, 0.04, x, 0.94, -0.18, accent, 10);
      }
    } else if (/fusion|reactor/i.test(identity)) {
      foundation();
      model.cylinder(0.31, 0.34, 0.6, 0, 0.39, 0, dark, 16);
      model.cylinder(0.23, 0.23, 0.36, 0, 0.39, 0, '#4da9b2', 16);
      for (let i = 0; i < 4; i++) {
        const angle = i * Math.PI / 2;
        const x = Math.cos(angle) * 0.37;
        const z = Math.sin(angle) * 0.37;
        model.cylinder(0.055, 0.075, 0.58, x, 0.39, z, metal, 10);
      }
    } else if (/water[_ ]?wheel/i.test(identity)) {
      foundation();
      model.torus(0.32, 0.06, 0, 0.42, 0, '#76583a', 0);
      model.cylinder(0.06, 0.06, 0.76, 0, 0.42, 0, metal, 10, Math.PI / 2);
      for (let i = 0; i < 8; i++) {
        const angle = i * Math.PI / 4;
        model.beam(
          new THREE.Vector3(0, 0.42, 0),
          new THREE.Vector3(Math.cos(angle) * 0.3, 0.42 + Math.sin(angle) * 0.3, 0),
          0.035,
          accent
        );
      }
    } else if (/substation|transformer/i.test(identity)) {
      flatShell(0.82, 0.72, 0.38, wall, 1);
      for (const x of [-0.28, 0, 0.28]) {
        model.box(0.15, 0.28, 0.17, x, 0.53, -0.12, metal);
        model.box(0.21, 0.035, 0.21, x, 0.69, -0.12, accent);
      }
    } else if (/hospital|clinic|fire_station|administration|research|maintenance|water_treatment/i.test(identity)) {
      flatShell(0.9, 0.82, 0.6, wall, 4);
      model.box(0.23, 0.13, 0.04, 0, 0.7, 0.43, accent);
      if (/hospital|clinic/i.test(identity)) {
        model.box(0.07, 0.22, 0.045, 0, 0.7, 0.46, '#f4f0e5');
        model.box(0.22, 0.07, 0.045, 0, 0.7, 0.46, '#f4f0e5');
      } else if (/fire_station/i.test(identity)) {
        model.box(0.3, 0.22, 0.04, 0, 0.23, 0.45, '#be5540');
      } else if (/water_treatment/i.test(identity)) {
        tank(-0.28, -0.24, 0.18, 0.48);
        tank(0.28, -0.24, 0.18, 0.48);
      } else {
        model.box(0.4, 0.06, 0.06, 0, 0.82, -0.2, glass);
      }
    } else {
      flatShell(0.88, 0.82, 0.54, wall, 4);
      addMachineBlocks(3);
      chimney(0.32, -0.28, 0.36);
    }
  } else {
    flatShell(0.9, 0.82, 0.55, wall, 4);
    addMachineBlocks(2 + (variant % 3));
  }

  return model.finish();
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
  private buildingModelGeometries = new Map<string, THREE.BufferGeometry>();
  private forestTreeGeometries: Record<'pine' | 'broadleaf', THREE.BufferGeometry> | null = null;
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
      getForestTreeSignature(frame.state),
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
        if (object.userData.sharedCachedGeometry !== true) object.geometry.dispose();
        const material = object.material;
        if (Array.isArray(material)) material.forEach((entry) => entry.dispose());
        else material.dispose();
      }
      this.scene?.remove(object);
    }
    this.staticMeshes = [];
    this.buildingModelGeometries.forEach((geometry) => geometry.dispose());
    this.buildingModelGeometries.clear();
    if (this.forestTreeGeometries) {
      Object.values(this.forestTreeGeometries).forEach((geometry) => geometry.dispose());
      this.forestTreeGeometries = null;
    }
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

        if (tile.deposit && tile.deposit !== 'wood' && tile.depositAmount > 0) {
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
        if (object.userData.sharedCachedGeometry !== true) object.geometry.dispose();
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

    this.addForestTrees(state);

    const buildingModels = new Map<string, BuildingInstanceLike[]>();
    for (const building of Object.values(state.buildings)) {
      if (building.constructionProgress <= 0) continue;
      const def = BUILDINGS[building.defId];
      if (!def) continue;
      const modelEntries = buildingModels.get(def.id) || [];
      modelEntries.push({ building, def });
      buildingModels.set(def.id, modelEntries);
    }

    for (const entries of buildingModels.values()) {
      const def = entries[0].def;
      let geometry = this.buildingModelGeometries.get(def.id);
      if (!geometry) {
        geometry = createBuildingModelGeometry(def);
        this.buildingModelGeometries.set(def.id, geometry);
      }
      const material = new THREE.MeshStandardMaterial({
        color: '#ffffff',
        vertexColors: true,
        roughness: 0.72,
        metalness: 0.1,
        emissive: '#28251c',
        emissiveIntensity: 0.12,
      });
      const mesh = new THREE.InstancedMesh(geometry, material, entries.length);
      mesh.userData.sharedCachedGeometry = true;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const matrix = new THREE.Matrix4();
      const position = new THREE.Vector3();
      const scale = new THREE.Vector3();
      const rotation = new THREE.Quaternion();
      const originalMatrices: THREE.Matrix4[] = [];
      entries.forEach(({ building, def }, i) => {
        const footprint = getRotatedFootprint(def, building.rotation);
        const footprintScale = def.isBelt ? 1 : 0.84;
        const width = Math.max(0.35, def.width * footprintScale);
        const depth = Math.max(0.35, def.height * footprintScale);
        const height = this.modelHeight(def, building.level, building.constructionProgress);
        const worldX = building.x + (footprint.w - 1) / 2 - (state.width - 1) / 2;
        const worldZ = building.y + (footprint.h - 1) / 2 - (state.height - 1) / 2;
        const terrain = getTile(state, Math.round(building.x), Math.round(building.y));
        const groundY = terrain?.biome === 'water' ? 0.18 : 0;
        position.set(worldX, groundY + height / 2, worldZ);
        scale.set(width, height, depth);
        const rotationDirection = def.isBelt ? -1 : 1;
        rotation.setFromAxisAngle(
          new THREE.Vector3(0, 1, 0),
          rotationDirection * building.rotation * Math.PI / 2
        );
        matrix.compose(position, rotation, scale);
        mesh.setMatrixAt(i, matrix);
        originalMatrices.push(matrix.clone());
        mesh.setColorAt(
          i,
          building.id === selectedBuildingId
            ? new THREE.Color('#fff0c8')
            : new THREE.Color('#ffffff')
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

  private addForestTrees(state: GameState): void {
    if (!this.scene) return;
    const placements: Record<
      'pine' | 'broadleaf',
      Array<{ x: number; z: number; scale: number; rotation: number }>
    > = { pine: [], broadleaf: [] };
    for (const tile of state.tiles) {
      if (tile.deposit !== 'wood' || tile.depositAmount <= 0) continue;
      for (let i = 0; i < 2; i++) {
        const seed = Math.sin((tile.x + 1) * 12.9898 + (tile.y + 1) * 78.233 + (i + 1) * 37.719) * 43758.5453;
        const fraction = seed - Math.floor(seed);
        const spread = i === 0 ? -1 : 1;
        const type = i === 0 ? 'pine' : 'broadleaf';
        placements[type].push({
          x: tile.x - (state.width - 1) / 2 + spread * (0.12 + fraction * 0.035),
          z: tile.y - (state.height - 1) / 2 + (fraction - 0.5) * 0.22,
          scale: 0.82 + fraction * 0.24,
          rotation: fraction * Math.PI * 2,
        });
      }
    }
    if (placements.pine.length === 0 && placements.broadleaf.length === 0) return;

    this.forestTreeGeometries ??= {
      pine: createForestTreeGeometry('pine'),
      broadleaf: createForestTreeGeometry('broadleaf'),
    };
    for (const type of ['pine', 'broadleaf'] as const) {
      const entries = placements[type];
      if (entries.length === 0) continue;
      const mesh = new THREE.InstancedMesh(
        this.forestTreeGeometries[type],
        new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.95 }),
        entries.length
      );
      const matrix = new THREE.Matrix4();
      const position = new THREE.Vector3();
      const scale = new THREE.Vector3();
      const rotation = new THREE.Quaternion();
      entries.forEach((tree, index) => {
        const height = tree.scale * (type === 'pine' ? 1.12 : 1);
        position.set(tree.x, height / 2, tree.z);
        scale.set(tree.scale, height, tree.scale);
        rotation.setFromAxisAngle(new THREE.Vector3(0, 1, 0), tree.rotation);
        matrix.compose(position, rotation, scale);
        mesh.setMatrixAt(index, matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.userData.kind = 'forestTrees';
      mesh.userData.sharedCachedGeometry = true;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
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
        this.modelHeight(def, targetBuilding.level, 1) * 0.65,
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
        ? this.modelHeight(def, 1, 0.55)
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
      mesh.scale.set(
        Math.max(0.35, (def?.width ?? footprint.w) * 0.84),
        height,
        Math.max(0.35, (def?.height ?? footprint.h) * 0.84)
      );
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

  private modelHeight(def: BuildingDef, level: number, construction: number): number {
    const identity = `${def.id} ${def.name}`;
    const family = getModelFamily(def);
    let baseHeight: number;
    if (def.isPowerLine) baseHeight = 0.22;
    else if (def.isBelt) {
      baseHeight = /underground/i.test(identity)
        ? 0.18
        : /bridge/i.test(identity)
          ? 0.95
          : /ramp/i.test(identity)
            ? 0.85
            : 0.62;
    } else if (def.isWaterPipe || def.isRoad) baseHeight = 0.18;
    else if (def.isRail) baseHeight = /station|tunnel|bridge/i.test(identity) ? 0.82 : 0.2;
    else if (def.isPlatform) baseHeight = 0.58;
    else if (/wind_turbine|water_tower|oil_pump|advanced_.*extractor/i.test(def.id)) baseHeight = 2.4;
    else if (def.id === 'water_pump') baseHeight = 0.9;
    else if (def.id === 'advanced_residential_complex') baseHeight = 2;
    else if (def.id === 'apartment_building') baseHeight = 1.6;
    else if (def.category === 'agriculture' && /livestock|dairy|greenhouse|bakery|butcher/i.test(identity)) baseHeight = 1.15;
    else if (family === 'infra') baseHeight = 0.18;
    else if (family === 'house') baseHeight = 1.15;
    else if (family === 'farm') baseHeight = 0.65;
    else if (family === 'cylinder') baseHeight = 1.8;
    else if (family === 'tower') baseHeight = 2.2;
    else baseHeight = 1.45;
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
        const buildingHeight = this.modelHeight(def, building.level, 1);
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
