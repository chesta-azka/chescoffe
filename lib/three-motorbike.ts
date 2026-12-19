import * as THREE from 'three';

export interface ChescoffeMotorRig {
  root: THREE.Group;
  modelContainer: THREE.Group;
  frontWheel: THREE.Group | null;
  rearWheel: THREE.Group | null;
  headlightGlow: THREE.Mesh | null;
  dispose: () => void;
}

/**
 * Procedural low-poly 3D Chescoffe Delivery Motorbike (10 distinct sub-parts):
 * - Body fairing (#003D29), dark saddle, rear Chescoffe insulated delivery box,
 *   metallic handlebars/forks, front & rear spinning wheel hubs, rider silhouette,
 *   emissive headlight + translucent forward beam cone (brighter in Night Mode), and taillight.
 *
 * Forward axis in local space is +Y (North when rotation.z = 0 in Mapbox Mercator coordinates),
 * vertical UP is +Z (Mapbox 3D surface normal).
 */
export function buildProceduralChescoffeMotor(isNightMode: boolean): ChescoffeMotorRig {
  const root = new THREE.Group();
  const modelContainer = new THREE.Group();
  root.add(modelContainer);

  const forestMat = new THREE.MeshStandardMaterial({
    color: 0x003d29,
    roughness: 0.34,
    metalness: 0.25,
  });
  const darkSeatMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.85,
    metalness: 0.05,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xd1d5db,
    roughness: 0.22,
    metalness: 0.82,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.88,
    metalness: 0.08,
  });
  const whiteBoxTrimMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.35,
    metalness: 0.1,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: 0xfef08a,
    emissiveIntensity: isNightMode ? 3.4 : 1.35,
    roughness: 0.2,
    metalness: 0.1,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xdc2626,
    emissiveIntensity: isNightMode ? 2.2 : 1.1,
    roughness: 0.3,
    metalness: 0.1,
  });
  const beamMat = new THREE.MeshBasicMaterial({
    color: isNightMode ? 0xfef08a : 0xfde68a,
    transparent: true,
    opacity: isNightMode ? 0.34 : 0.14,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.18,
    metalness: 0.6,
  });

  // Ground contact shadow disc
  const shadowGeo = new THREE.CircleGeometry(1.15, 24);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x001a11,
    transparent: true,
    opacity: isNightMode ? 0.45 : 0.26,
    depthWrite: false,
  });
  const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
  shadowDisc.position.set(0, 0, 0.03);
  modelContainer.add(shadowDisc);

  // Wheel helper (orient axle along local X so wheel rolls along local Y)
  const createWheel = (yPos: number, radius: number): THREE.Group => {
    const wheelGroup = new THREE.Group();
    wheelGroup.position.set(0, yPos, radius);

    const tireGeo = new THREE.CylinderGeometry(radius, radius, 0.24, 18);
    tireGeo.rotateZ(Math.PI / 2);
    const tireMesh = new THREE.Mesh(tireGeo, tireMat);
    wheelGroup.add(tireMesh);

    const hubGeo = new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, 0.26, 12);
    hubGeo.rotateZ(Math.PI / 2);
    const hubMesh = new THREE.Mesh(hubGeo, chromeMat);
    wheelGroup.add(hubMesh);

    const spokeGeo = new THREE.BoxGeometry(0.28, radius * 1.15, 0.055);
    const spokeMesh = new THREE.Mesh(spokeGeo, darkSeatMat);
    wheelGroup.add(spokeMesh);

    return wheelGroup;
  };

  const frontWheel = createWheel(0.74, 0.3);
  const rearWheel = createWheel(-0.68, 0.3);
  modelContainer.add(frontWheel);
  modelContainer.add(rearWheel);

  // Primary chassis floorboard + body fairing (#003D29)
  const frameGeo = new THREE.BoxGeometry(0.56, 1.32, 0.34);
  const frameMesh = new THREE.Mesh(frameGeo, forestMat);
  frameMesh.position.set(0, 0.02, 0.44);
  modelContainer.add(frameMesh);

  // Front fairing shield (angled slightly upward)
  const cowlGeo = new THREE.BoxGeometry(0.54, 0.46, 0.66);
  const cowlMesh = new THREE.Mesh(cowlGeo, forestMat);
  cowlMesh.position.set(0, 0.62, 0.78);
  cowlMesh.rotation.x = -0.22;
  modelContainer.add(cowlMesh);

  // Dark saddle seat
  const seatGeo = new THREE.BoxGeometry(0.42, 0.62, 0.18);
  const seatMesh = new THREE.Mesh(seatGeo, darkSeatMat);
  seatMesh.position.set(0, -0.05, 0.72);
  modelContainer.add(seatMesh);

  // Handlebar & metallic fork stem
  const stemGeo = new THREE.CylinderGeometry(0.05, 0.06, 0.52, 8);
  stemGeo.rotateX(Math.PI / 2 - 0.25);
  const stemMesh = new THREE.Mesh(stemGeo, chromeMat);
  stemMesh.position.set(0, 0.66, 0.94);
  modelContainer.add(stemMesh);

  const handlebarGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.76, 8);
  handlebarGeo.rotateZ(Math.PI / 2);
  const handlebarMesh = new THREE.Mesh(handlebarGeo, chromeMat);
  handlebarMesh.position.set(0, 0.6, 1.16);
  modelContainer.add(handlebarMesh);

  // Chescoffe Insulated Delivery Box (#003D29 + Crisp White Lid Accent)
  const boxGeo = new THREE.BoxGeometry(0.68, 0.64, 0.58);
  const boxMesh = new THREE.Mesh(boxGeo, forestMat);
  boxMesh.position.set(0, -0.62, 0.96);
  modelContainer.add(boxMesh);

  const boxLidGeo = new THREE.BoxGeometry(0.7, 0.66, 0.1);
  const boxLidMesh = new THREE.Mesh(boxLidGeo, whiteBoxTrimMat);
  boxLidMesh.position.set(0, -0.62, 1.28);
  modelContainer.add(boxLidMesh);

  // Rider torso + helmet silhouette
  const torsoGeo = new THREE.BoxGeometry(0.4, 0.34, 0.54);
  const torsoMesh = new THREE.Mesh(torsoGeo, forestMat);
  torsoMesh.position.set(0, 0.04, 1.1);
  torsoMesh.rotation.x = 0.18;
  modelContainer.add(torsoMesh);

  const helmetGeo = new THREE.SphereGeometry(0.21, 14, 12);
  const helmetMesh = new THREE.Mesh(helmetGeo, whiteBoxTrimMat);
  helmetMesh.position.set(0, 0.1, 1.54);
  modelContainer.add(helmetMesh);

  const visorMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.3, 0.16, 0.12),
    visorMat
  );
  visorMesh.position.set(0, 0.22, 1.53);
  modelContainer.add(visorMesh);

  // Headlight lens & translucent ground light cone along +Y forward
  const headlightGeo = new THREE.BoxGeometry(0.24, 0.1, 0.14);
  const headlightMesh = new THREE.Mesh(headlightGeo, headlightMat);
  headlightMesh.position.set(0, 0.87, 0.96);
  modelContainer.add(headlightMesh);

  const beamGeo = new THREE.ConeGeometry(0.95, 2.8, 16, 1, true);
  // Cone tip at origin pointing -Y by default -> rotate so tip is near front of bike and widens toward +Y
  beamGeo.rotateX(Math.PI / 2);
  const headlightGlow = new THREE.Mesh(beamGeo, beamMat);
  headlightGlow.position.set(0, 2.25, 0.42);
  modelContainer.add(headlightGlow);

  // Rear taillight
  const taillightMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.26, 0.08, 0.1),
    taillightMat
  );
  taillightMesh.position.set(0, -0.96, 0.72);
  modelContainer.add(taillightMesh);

  return {
    root,
    modelContainer,
    frontWheel,
    rearWheel,
    headlightGlow,
    dispose: () => disposeThreeObject(root),
  };
}

/**
 * Optionally upgrades the procedural motorbike with `/models/motor.glb` when present on disk.
 * Checks `/api/models/check` first so browsers without a custom `.glb` never trigger a 404 console error.
 */
export async function tryLoadCustomMotorGlb(
  rig: ChescoffeMotorRig,
  isNightMode: boolean,
  isCancelled: () => boolean
): Promise<boolean> {
  try {
    const probe = await fetch('/api/models/check', { cache: 'no-store' });
    if (!probe.ok || isCancelled()) return false;
    const probeData = (await probe.json()) as { available?: boolean };
    if (!probeData.available || isCancelled()) return false;

    const { GLTFLoader } = await import(
      'three/examples/jsm/loaders/GLTFLoader.js'
    );
    const loader = new GLTFLoader();
    const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
      loader.load('/models/motor.glb', resolve, undefined, reject);
    });
    if (isCancelled()) {
      disposeThreeObject(gltf.scene);
      return false;
    }

    const model = gltf.scene;
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const scaleFactor = 2.2 / maxDim;
    model.scale.setScalar(scaleFactor);
    model.position.set(
      -center.x * scaleFactor,
      -center.y * scaleFactor,
      -box.min.z * scaleFactor
    );
    // Align Y-up GLTF into Mapbox Z-up (+Y forward)
    model.rotation.x = Math.PI / 2;

    model.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (mat && typeof mat.emissiveIntensity === 'number' && isNightMode) {
          mat.emissiveIntensity = Math.max(mat.emissiveIntensity, 1.5);
        }
      }
    });

    // Preserve spinning/beam references safely while swapping visual hull
    rig.root.remove(rig.modelContainer);
    disposeThreeObject(rig.modelContainer);
    rig.modelContainer = new THREE.Group();
    rig.modelContainer.add(model);
    rig.frontWheel = null;
    rig.rearWheel = null;
    rig.headlightGlow = null;
    rig.root.add(rig.modelContainer);
    return true;
  } catch {
    return false;
  }
}

export function disposeThreeObject(object: THREE.Object3D): void {
  object.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const material = mesh.material;
    if (Array.isArray(material)) {
      material.forEach((m) => disposeMaterial(m));
    } else if (material) {
      disposeMaterial(material);
    }
  });
}

function disposeMaterial(mat: THREE.Material): void {
  const std = mat as THREE.MeshStandardMaterial;
  if (std.map) std.map.dispose();
  if (std.emissiveMap) std.emissiveMap.dispose();
  if (std.roughnessMap) std.roughnessMap.dispose();
  if (std.normalMap) std.normalMap.dispose();
  mat.dispose();
}
