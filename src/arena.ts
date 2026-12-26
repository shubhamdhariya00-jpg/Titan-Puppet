import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SHOULDER, type Point } from './arm';
import { BAYS, BELT, type Kind } from './cargo';
import type { Mission } from './mission';

const Y = new T.Vector3(0, 1, 0);
const PLANE = new T.Plane(new T.Vector3(0, 0, 1), 0);
const ink = 0x10191c;
const steel = 0x34434a;
const trim = 0x687778;
const brass = 0xe5a650;
const teal = 0x59e8d3;
const materials = new Map<string, T.MeshStandardMaterial>();
function material(color: T.ColorRepresentation, glow = false) {
  const key = String(color) + glow;
  let found = materials.get(key);
  if (!found) {
    found = new T.MeshStandardMaterial({
      color, roughness: 0.69, metalness: glow ? 0.08 : 0.28,
      emissive: glow ? color : 0x000000, emissiveIntensity: glow ? 0.48 : 0,
    });
    materials.set(key, found);
  }
  return found;
}
function box(parent: T.Object3D, w: number, h: number, d: number, x: number, y: number, z: number,
  color: T.ColorRepresentation, glow = false) {
  const mesh = new T.Mesh(new T.BoxGeometry(w, h, d), material(color, glow));
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
function cylinder(parent: T.Object3D, r: number, h: number, x: number, y: number, z: number,
  color: T.ColorRepresentation, radial = 16) {
  const mesh = new T.Mesh(new T.CylinderGeometry(r, r, h, radial), material(color));
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
function plate(parent: T.Object3D, w: number, h: number, x: number, y: number, z: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(128, Math.ceil(w * 128));
  canvas.height = Math.max(64, Math.ceil(h * 128));
  draw(canvas.getContext('2d')!, canvas.width, canvas.height);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  const mesh = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({
    map: texture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
  }));
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}
function label(parent: T.Object3D, w: number, h: number, x: number, y: number, z: number,
  message: string, color = '#d5e0de', fill = '#172124') {
  return plate(parent, w, h, x, y, z, (ctx, width, height) => {
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = color;
    ctx.font = `bold ${height * 0.55}px monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(message, width / 2, height / 2, width * 0.9);
  });
}
function hazard(parent: T.Object3D, w: number, h: number, x: number, y: number, z: number) {
  return plate(parent, w, h, x, y, z, (ctx, width, height) => {
    ctx.fillStyle = '#ad773d';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#242929';
    for (let i = -height; i < width + height; i += height * 1.24) {
      ctx.beginPath();
      ctx.moveTo(i, height);
      ctx.lineTo(i + height * 0.62, height);
      ctx.lineTo(i + height * 1.38, 0);
      ctx.lineTo(i + height * 0.76, 0);
      ctx.fill();
    }
  });
}

function buildHangar(scene: T.Object3D) {
  box(scene, 51, 0.32, 42, 0, -0.27, -5, 0x141c20);
  for (let x = -5; x <= 5; x++) {
    for (let z = -4; z <= 4; z++) {
      box(scene, 2.43, 0.06, 2.43, x * 2.48, -0.08, z * 2.48,
        (x * x + z * 3 + 13) % 3 === 0 ? 0x202b2e : 0x273238);
    }
  }
  box(scene, 22.5, 0.5, 8, 0, 0.17, -0.4, 0x323a3b);
  box(scene, 23, 0.19, 8.4, 0, 0.41, -0.4, ink);
  for (let x = -10; x <= 10; x += 2) {
    box(scene, 1.96, 0.035, 7.78, x, 0.489, -0.4, x % 4 ? 0x3e4949 : 0x424d4c);
    box(scene, 1.46, 0.06, 0.095, x, 0.51, 2.92, 0xb18b57);
    box(scene, 0.11, 0.075, 0.045, x - 0.75, 0.24, 3.62, teal, true);
  }
  hazard(scene, 2.2, 0.29, -9.75, 0.22, 3.64);
  hazard(scene, 2.2, 0.29, 9.75, 0.22, 3.64);
  for (const z of [-3.9, 3.08]) {
    box(scene, 21.6, 0.025, 0.035, 0, 0.526, z, 0x84918b);
  }
  // Rear bulkhead, structural columns, service panels, and warm fixture strips.
  box(scene, 38, 13, 0.6, 0, 5.4, -7.2, 0x202c32);
  for (let i = -4; i <= 4; i++) {
    const x = i * 4.25;
    box(scene, 3.9, 5.05, 0.16, x, 3.07, -6.83, i % 2 ? 0x304247 : 0x2d3e43);
    box(scene, 3.8, 1.55, 0.25, x, 7.15, -6.76, 0x171f24);
    box(scene, 0.21, 9, 0.46, x - 2.1, 4.3, -6.55, steel);
    box(scene, 0.065, 8.4, 0.49, x - 2.1, 4.3, -6.55, 0x5b625c);
    box(scene, 2.05, 0.19, 0.32, x, 6.05, -6.55, 0x100f0d);
    box(scene, 1.88, 0.08, 0.08, x, 6.06, -6.35, 0xffcc89, true);
    for (let j = 0; j < 5; j++) {
      box(scene, 3.2, 0.025, 0.025, x, 7.47 - j * 0.185, -6.61, 0x43575b);
    }
  }
  box(scene, 38, 0.17, 0.43, 0, 5.7, -6.52, 0x536366);
  box(scene, 38, 0.22, 0.43, 0, 0.95, -6.5, ink);
  for (const x of [-10, 9.85]) {
    const cabinet = new T.Group();
    scene.add(cabinet);
    cabinet.position.set(x, 0.49, -3.32);
    box(cabinet, 1.1, 1.35, 0.9, 0, 0.67, 0, ink);
    box(cabinet, 1.2, 0.13, 0.99, 0, 1.36, 0, steel);
    box(cabinet, 0.88, 1.0, 0.07, 0, 0.73, 0.47, 0x1e5355);
    box(cabinet, 0.6, 0.3, 0.08, 0, 1.02, 0.5, 0x4bb5aa, true);
    label(cabinet, 0.55, 0.18, 0, 1.02, 0.55, 'SYS OK', '#e7fff4', '#286e67');
    for (let i = 0; i < 3; i++) box(cabinet, 0.58, 0.035, 0.06, 0, 0.59 - i * 0.105, 0.53, 0x122829);
  }
  for (const x of [-9, 7.4]) {
    box(scene, 2.7, 2.22, 0.15, x, 3.6, -6.6, ink);
    box(scene, 2.43, 1.96, 0.05, x, 3.6, -6.49, 0x174248);
    for (let i = 0; i < 6; i++) {
      box(scene, 2.15, 0.04, 0.03, x, 2.87 + i * 0.28, -6.45, 0x296067);
    }
    label(scene, 2.07, 0.35, x, 4.26, -6.42, x < 0 ? 'INTAKE 01' : 'RECOVERY 02', '#8bd8cc', '#17383d');
  }
  plate(scene, 4.9, 1.4, -5.9, 8.08, -6.28, (ctx, w, h) => {
    ctx.fillStyle = '#889d9b';
    ctx.font = `bold ${h * 0.61}px monospace`;
    ctx.fillText('CARGO', 12, h * 0.64);
    ctx.font = `${h * 0.15}px monospace`;
    ctx.fillStyle = '#6c9493';
    ctx.fillText('BAY 07 / RECOVERY WORKS', 16, h * 0.86);
  });
  for (const x of [-10.4, 10.4]) {
    for (const z of [1.95, -1.65, -3.15]) {
      box(scene, 0.14, 1.25, 0.16, x, 1.03, z, 0x8d683f);
      box(scene, 0.26, 0.08, 0.3, x, 0.52, z, ink);
    }
    box(scene, 0.12, 0.11, 5.28, x, 1.6, -0.61, 0xc18d51);
    box(scene, 0.08, 0.075, 5.28, x, 1.14, -0.61, 0x8d683f);
  }
}

function batchScenery(hangar: T.Group) {
  const batches = new Map<T.MeshStandardMaterial, T.Mesh[]>();
  hangar.traverse(node => {
    if (!(node instanceof T.Mesh) || !(node.material instanceof T.MeshStandardMaterial)) return;
    const batch = batches.get(node.material) ?? [];
    batch.push(node);
    batches.set(node.material, batch);
  });
  hangar.updateMatrixWorld(true);
  for (const [surface, meshes] of batches) {
    const geometry = mergeGeometries(meshes.map(mesh => mesh.geometry.applyMatrix4(mesh.matrixWorld)));
    if (!geometry) throw new Error('Could not merge hangar geometry.');
    const batch = new T.Mesh(geometry, surface);
    batch.castShadow = true;
    batch.receiveShadow = true;
    hangar.add(batch);
    for (const mesh of meshes) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
  }
}

function buildBelt(scene: T.Scene) {
  const width = BELT.right - BELT.left;
  const mid = (BELT.left + BELT.right) / 2;
  box(scene, width + 0.18, 0.45, 1.65, mid, 0.77, 0, ink);
  box(scene, width, 0.075, 1.4, mid, 0.963, 0, 0x263137);
  for (const z of [-0.83, 0.83]) {
    box(scene, width + 0.24, 0.115, 0.16, mid, 1.02, z, 0x617270);
    for (let i = 0; i < 12; i++) {
      box(scene, 0.16, 0.15, 0.1, BELT.left + i, 0.7, z, i % 4 === 0 ? brass : steel);
    }
  }
  hazard(scene, 2.0, 0.27, BELT.left + 1, 0.73, 0.93);
  label(scene, 2.6, 0.29, -2.92, 0.72, 0.94, 'TRANSFER BELT  /  01', '#b2c2b9');
  const slats = Array.from({ length: 32 }, () => box(scene, 0.075, 0.024, 1.42, 0, 1.015, 0, 0x61716f));
  return { slats, width };
}

function buildBays(scene: T.Scene) {
  return Object.fromEntries((Object.keys(BAYS) as Kind[]).map(kind => {
    const bay = BAYS[kind];
    box(scene, 2.2, 0.18, 1.76, bay.x, 0.56, 0, ink);
    box(scene, 1.99, 0.055, 1.35, bay.x, 0.63, 0, kind === 'cell' ? 0x285155 : 0x684d32);
    const lights = new T.MeshStandardMaterial({ color: bay.color, emissive: bay.color, emissiveIntensity: 0.44 });
    for (const side of [-1, 1]) {
      box(scene, 0.084, 0.061, 1.58, bay.x + side * 1.02, 0.672, 0, bay.color).material = lights;
      box(scene, 2.03, 0.058, 0.077, bay.x, 0.67, side * 0.78, bay.color).material = lights;
    }
    const stencil = label(scene, 0.9, 0.75, bay.x, 0.666, 0, bay.symbol, bay.color, '#00000000');
    stencil.rotation.x = -Math.PI / 2;
    box(scene, 1.8, 0.42, 0.11, bay.x, 0.55, 1.06, steel);
    label(scene, 1.72, 0.34, bay.x, 0.565, 1.12, `${bay.symbol}  ${kind === 'cell' ? 'CELLS' : 'MED'}`, bay.color);
    return [kind, lights];
  })) as Record<Kind, T.MeshStandardMaterial>;
}

function buildArm(scene: T.Scene) {
  const base = new T.Group();
  scene.add(base);
  base.position.set(SHOULDER.x, 0.5, SHOULDER.z);
  cylinder(base, 1.39, 0.18, 0, 0.09, 0, ink, 12);
  cylinder(base, 1.20, 0.27, 0, 0.29, 0, steel, 12);
  cylinder(base, 1.04, 0.12, 0, 0.48, 0, brass, 12);
  cylinder(base, 0.79, 0.57, 0, 0.76, 0, ink, 12);
  box(base, 1.16, 0.46, 1.21, 0, 0.72, 0, steel);
  label(base, 1.05, 0.24, 0, 0.72, 0.625, 'TITAN / 07', '#f4d299');
  for (let i = 0; i < 10; i++) {
    const angle = i * Math.PI * 0.2;
    cylinder(base, 0.075, 0.15, Math.cos(angle) * 1.19, 0.33, Math.sin(angle) * 1.19, trim, 6);
  }
  const joint = (size: number) => {
    const group = new T.Group();
    scene.add(group);
    for (const [radius, depth, z, color] of [
      [size, 0.82, 0, ink], [size * 0.88, 0.17, 0.49, steel],
      [size * 0.66, 0.19, 0.57, brass], [size * 0.46, 0.20, 0.66, ink],
    ] as const) cylinder(group, radius, depth, 0, 0, z, color).rotation.x = Math.PI / 2;
    cylinder(group, size * 0.19, 0.14, 0, 0, 0.79, teal, 8).rotation.x = Math.PI / 2;
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      cylinder(group, size * 0.075, 0.09, Math.cos(a) * size * 0.52, Math.sin(a) * size * 0.52,
        0.68, trim, 6).rotation.x = Math.PI / 2;
    }
    return group;
  };
  const shoulder = joint(0.92);
  shoulder.position.copy(SHOULDER);
  const elbow = joint(0.73);
  const makeLink = (length: number, width: number) => {
    const group = new T.Group();
    scene.add(group);
    box(group, width, length - 0.65, 0.73, 0, length / 2, 0, ink);
    box(group, width * 0.82, length - 1.03, 0.79, 0, length / 2, 0, brass);
    box(group, width * 0.70, length - 1.50, 0.13, 0, length / 2, 0.46, 0x956433);
    box(group, width * 0.48, length - 1.70, 0.18, 0, length / 2, 0.53, 0x1e2c30);
    box(group, width * 0.15, length - 2.3, 0.1, 0, length / 2, 0.64, 0x95a097);
    for (const y of [0.72, length - 0.72]) {
      box(group, width + 0.15, 0.44, 0.95, 0, y, 0, steel);
      for (const x of [-width * 0.37, width * 0.37]) {
        cylinder(group, 0.09, 0.09, x, y, 0.49, trim, 6).rotation.x = Math.PI / 2;
      }
    }
    for (const side of [-1, 1]) {
      cylinder(group, 0.095, length - 1.03, side * (width / 2 + 0.13), length / 2, -0.12, trim, 8);
    }
    return group;
  };
  const upper = makeLink(5.85, 0.93);
  const lower = makeLink(5.65, 0.73);
  const wrist = new T.Group();
  scene.add(wrist);
  box(wrist, 1.05, 0.44, 0.76, 0, 0.77, 0, ink);
  box(wrist, 0.86, 0.24, 0.8, 0, 0.85, 0, brass);
  box(wrist, 0.26, 0.078, 0.045, 0, 0.74, 0.405, teal, true);
  const fingers = [-1, 1].map(side => {
    const finger = new T.Group();
    wrist.add(finger);
    finger.position.set(side * 0.42, 0.63, 0);
    box(finger, 0.21, 0.57, 0.51, 0, -0.20, 0, steel);
    box(finger, 0.22, 0.37, 0.51, -side * 0.075, -0.58, 0, brass).rotation.z = -side * 0.40;
    box(finger, 0.23, 0.13, 0.5, -side * 0.15, -0.75, 0, ink);
    return finger;
  });
  return { upper, lower, elbow, wrist, fingers };
}

function ring(color: T.ColorRepresentation, inner: number, outer: number) {
  return new T.Mesh(new T.RingGeometry(inner, outer, 44),
    new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, side: T.DoubleSide, depthWrite: false }));
}

function crate(kind: Kind) {
  const group = new T.Group();
  const spec = BAYS[kind];
  box(group, 0.88, 0.88, 0.91, 0, 0, 0, kind === 'cell' ? 0x204b4a : 0x714d31);
  box(group, 0.73, 0.73, 0.94, 0, 0, 0, kind === 'cell' ? 0x327366 : 0xb17a3d);
  for (const x of [-0.39, 0.39]) {
    box(group, 0.10, 0.91, 0.98, x, 0, 0, ink);
    box(group, 0.05, 0.63, 0.019, x, 0, 0.5, spec.color, true);
  }
  for (const y of [-0.39, 0.39]) box(group, 0.91, 0.09, 0.96, 0, y, 0, steel);
  label(group, 0.45, 0.39, 0, 0.025, 0.482, spec.symbol, spec.color, '#132325');
  return group;
}

export class Arena {
  readonly scene = new T.Scene();
  readonly camera = new T.OrthographicCamera();
  readonly renderer: T.WebGLRenderer;
  private projector = new T.Raycaster();
  private arm: ReturnType<typeof buildArm>;
  private belt: ReturnType<typeof buildBelt>;
  private bays: ReturnType<typeof buildBays>;
  private models = new Map<number, T.Group>();
  private target = ring(teal, 0.245, 0.279);
  private highlight = ring(0xbffdee, 0.63, 0.655);
  private warning = new T.Group();
  private sun: T.DirectionalLight;
  private high = true;
  private jaw = 0;
  private lightHaze: T.PointLight[] = [];

  constructor(readonly element: HTMLElement) {
    this.scene.background = new T.Color(0x142126);
    this.scene.fog = new T.FogExp2(0x1a282c, 0.026);
    this.renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = T.SRGBColorSpace;
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.37;
    this.renderer.shadowMap.type = T.PCFShadowMap;
    this.renderer.domElement.setAttribute('aria-label', '3D cargo bay');
    this.element.prepend(this.renderer.domElement);
    this.camera.near = 0.1;
    this.camera.far = 120;
    this.camera.position.set(9.5, 11.2, 26.8);
    this.camera.lookAt(0, 3.15, -0.85);
    this.scene.add(new T.HemisphereLight(0xbad9dc, 0x66543a, 2.25));
    this.sun = new T.DirectionalLight(0xffd4a4, 3.25);
    this.sun.position.set(-5.5, 11, 6.2);
    this.sun.target.position.set(0, 2, 0);
    this.sun.shadow.camera.left = -13;
    this.sun.shadow.camera.right = 13;
    this.sun.shadow.camera.top = 10;
    this.sun.shadow.camera.bottom = -10;
    this.sun.shadow.camera.far = 37;
    this.sun.shadow.mapSize.set(1536, 1536);
    this.sun.shadow.normalBias = 0.04;
    this.sun.shadow.bias = -0.0003;
    this.scene.add(this.sun, this.sun.target);
    for (const x of [-7, 0, 7]) {
      const lamp = new T.PointLight(x ? 0xffae61 : 0x67dbcc, x ? 41 : 28, 12, 2);
      lamp.position.set(x, 5.7, -4.85);
      this.lightHaze.push(lamp);
      this.scene.add(lamp);
    }
    const hangar = new T.Group();
    buildHangar(hangar);
    batchScenery(hangar);
    this.scene.add(hangar);
    this.belt = buildBelt(this.scene);
    this.bays = buildBays(this.scene);
    this.arm = buildArm(this.scene);
    const floorWarn = ring(0xffb34b, 0.55, 0.64);
    floorWarn.rotateX(-Math.PI / 2);
    floorWarn.position.y = 1.06;
    this.warning.add(floorWarn);
    const rail = box(this.warning, 0.024, 5.6, 0.035, 0, 3.93, 0, 0xffae44, true);
    rail.castShadow = false;
    label(this.warning, 1.22, 0.39, 0, 6.9, 0.16, '▼ DROP', '#ffc36c', '#392717');
    this.scene.add(this.warning, this.target, this.highlight);
    this.target.quaternion.copy(this.camera.quaternion);
    this.highlight.quaternion.copy(this.camera.quaternion);
    this.setGraphics(true);
    new ResizeObserver(() => this.resize()).observe(element);
    this.resize();
  }

  setGraphics(high: boolean) {
    this.high = high;
    this.renderer.shadowMap.enabled = high;
    this.sun.castShadow = high;
    this.lightHaze.forEach(light => { light.visible = high; });
    this.resize();
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.element;
    if (!(w && h)) return;
    const ratio = w / h;
    const half = Math.max(5.85, 10.85 / ratio);
    this.camera.left = -half * ratio;
    this.camera.right = half * ratio;
    this.camera.top = half;
    this.camera.bottom = -half;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.high ? Math.min(devicePixelRatio, 1.65) : Math.min(devicePixelRatio, 0.85));
    this.renderer.setSize(w, h);
  }

  point(clientX: number, clientY: number): Point | undefined {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.projector.setFromCamera(new T.Vector2(
      2 * (clientX - rect.left) / rect.width - 1, 1 - 2 * (clientY - rect.top) / rect.height,
    ), this.camera);
    return this.projector.ray.intersectPlane(PLANE, new T.Vector3()) ?? undefined;
  }

  private orient(link: T.Object3D, from: T.Vector3, to: T.Vector3) {
    link.position.copy(from);
    link.quaternion.setFromUnitVectors(Y, to.clone().sub(from).normalize());
  }

  draw(mission: Mission, seconds: number, dt: number) {
    const { tip, elbow } = mission.arm;
    this.orient(this.arm.upper, SHOULDER, elbow);
    this.orient(this.arm.lower, elbow, tip);
    this.arm.elbow.position.copy(elbow);
    this.arm.wrist.position.copy(tip);
    if (!mission.paused) this.jaw += ((mission.cargo.closed ? 1 : 0) - this.jaw) * Math.min(1, dt * 20);
    this.arm.fingers.forEach((finger, index) => { finger.rotation.z = (index ? 1 : -1) * (0.48 - this.jaw * 0.52); });
    this.target.visible = mission.active && !mission.paused;
    this.target.position.copy(tip).add(new T.Vector3(0, 0, 0.57));
    const nearby = mission.cargo.nearest(tip);
    this.highlight.visible = !!nearby && this.target.visible;
    if (nearby) this.highlight.position.set(nearby.x, nearby.y, 0.6);
    this.belt.slats.forEach((slat, i, all) => {
      const t = mission.screen === 'lobby' ? seconds : mission.clock;
      slat.position.x = BELT.left + ((i / all.length + 1000 - t * 0.105) % 1) * this.belt.width;
    });
    this.warning.visible = mission.warning !== undefined;
    if (mission.warning !== undefined) {
      this.warning.position.x = mission.warning;
      this.warning.scale.x = 1 + Math.sin(mission.clock * 14) * 0.09;
    }
    for (const key of Object.keys(BAYS) as Kind[]) {
      const flash = mission.flash;
      const active = flash?.bay === key && flash.until > mission.clock;
      this.bays[key].emissive.set(active && flash?.good === false ? 0xff624f : BAYS[key].color);
      this.bays[key].emissiveIntensity = active ? 1.75 : 0.44;
    }
    const current = new Set<number>();
    for (const item of mission.cargo.items) {
      current.add(item.id);
      let model = this.models.get(item.id);
      if (!model || model.userData.kind !== item.kind) {
        if (model) this.removeCargo(model);
        model = crate(item.kind);
        model.userData.kind = item.kind;
        this.models.set(item.id, model);
        this.scene.add(model);
      }
      model.position.set(item.x, item.y, 0);
    }
    for (const [id, model] of this.models) {
      if (current.has(id)) continue;
      this.removeCargo(model);
      this.models.delete(id);
    }
    this.renderer.render(this.scene, this.camera);
  }

  private removeCargo(model: T.Group) {
    this.scene.remove(model);
    model.traverse(node => {
      if (!(node instanceof T.Mesh)) return;
      node.geometry.dispose();
      if (node.material instanceof T.MeshBasicMaterial) {
        node.material.map?.dispose();
        node.material.dispose();
      }
    });
  }
}
