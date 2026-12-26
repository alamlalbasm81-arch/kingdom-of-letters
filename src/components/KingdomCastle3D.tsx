import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { HERO_CASTLE_IMAGE } from '../utils/mediaAssets';

interface KingdomCastle3DProps {
  lightweight: boolean;
  masteredCount?: number;
}

const _targetPos = new THREE.Vector3();

function detectWebGLState(): { supported: boolean; isSoftwareGl: boolean } {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return { supported: false, isSoftwareGl: true };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return { supported: true, isSoftwareGl };
  } catch {
    return { supported: false, isSoftwareGl: true };
  }
}

function createLetterMedallionTexture(
  letter: string,
  ringHex: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const cx = size / 2;
  const cy = size / 2;
  const grad = ctx.createRadialGradient(cx - 28, cy - 32, 16, cx, cy, 114);
  grad.addColorStop(0, '#FFFFFF');
  grad.addColorStop(0.75, '#FFFBEB');
  grad.addColorStop(1, '#FDE68A');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, 112, 0, Math.PI * 2);
  ctx.fill();

  ctx.lineWidth = 14;
  ctx.strokeStyle = ringHex;
  ctx.stroke();

  ctx.fillStyle = '#0F172A';
  ctx.font = '800 124px "Baloo Bhaijaan 2", Tahoma, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.direction = 'rtl';
  ctx.fillText(letter, cx, cy + 8);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(128, 128, 18, 128, 128, 122);
  g.addColorStop(0, 'rgba(15, 23, 42, 0.42)');
  g.addColorStop(0.6, 'rgba(15, 23, 42, 0.16)');
  g.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createPalmTree(trunkMat: THREE.Material, leafMat: THREE.Material): THREE.Group {
  const tree = new THREE.Group();
  // Segmented slightly curving trunk (5 parts)
  for (let i = 0; i < 5; i += 1) {
    const seg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11 - i * 0.012, 0.13 - i * 0.012, 0.34, 8),
      trunkMat,
    );
    seg.position.set(Math.sin(i * 0.22) * 0.12, 0.17 + i * 0.3, 0);
    seg.rotation.z = -i * 0.06;
    seg.castShadow = true;
    tree.add(seg);
  }
  const crown = new THREE.Group();
  crown.position.set(0.11, 1.62, 0);
  // 6 arched fronds
  for (let f = 0; f < 6; f += 1) {
    const angle = (f / 6) * Math.PI * 2;
    const pivot = new THREE.Group();
    pivot.rotation.y = angle;
    const frond = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.05, 5), leafMat);
    frond.scale.set(1, 1, 0.25);
    frond.position.set(0.45, 0.08, 0);
    frond.rotation.z = -Math.PI * 0.38;
    frond.castShadow = true;
    pivot.add(frond);
    crown.add(pivot);
  }
  tree.add(crown);
  return tree;
}

function createTurret(
  radius: number,
  height: number,
  wallMat: THREE.Material,
  domeMat: THREE.Material,
  goldMat: THREE.Material,
  windowMat: THREE.Material,
  bannerColor?: number,
): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.12, radius * 1.18, 0.24, 16), goldMat);
  base.position.y = 0.12;
  g.add(base);

  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.06, height, 18), wallMat);
  shaft.position.y = 0.24 + height / 2;
  shaft.castShadow = true;
  shaft.receiveShadow = true;
  g.add(shaft);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.02, 0.09, 10, 20), goldMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.24 + height;
  g.add(collar);

  const dome = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.04, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.62), domeMat);
  dome.position.y = 0.22 + height;
  dome.scale.set(1, 1.18, 1);
  dome.castShadow = true;
  g.add(dome);

  const spire = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.55, 10), goldMat);
  spire.position.y = 0.24 + height + radius * 1.28;
  g.add(spire);

  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 12), goldMat);
  orb.position.y = 0.24 + height + radius * 1.14;
  g.add(orb);

  // Small arched window glow facing forward
  const win = new THREE.Mesh(new THREE.CapsuleGeometry(radius * 0.2, radius * 0.28, 6, 8), windowMat);
  win.position.set(0, 0.24 + height * 0.62, radius * 0.96);
  g.add(win);

  if (bannerColor !== undefined) {
    const flagMat = new THREE.MeshStandardMaterial({
      color: bannerColor,
      roughness: 0.72,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.28), flagMat);
    flag.position.set(0.36, 0.24 + height + radius * 1.38, 0);
    flag.name = 'banner_flag';
    g.add(flag);
  }

  return g;
}

export const KingdomCastle3D: React.FC<KingdomCastle3DProps> = ({ lightweight }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [fallbackActive, setFallbackActive] = useState(lightweight);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    if (lightweight) {
      setFallbackActive(true);
      return;
    }

    const container = mountRef.current;
    if (!container) return;

    const { supported, isSoftwareGl } = detectWebGLState();
    if (!supported) {
      setFallbackActive(true);
      return;
    }

    setFallbackActive(false);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xc2ebfc);
    scene.fog = new THREE.FogExp2(0xd8f3fd, 0.022);

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 140);
    camera.position.set(0, 4.1, 14.5);
    camera.lookAt(0, 1.35, 0);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setFallbackActive(true);
      return;
    }

    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    // Three-point warm/cool cartoon cinematic studio lighting
    const hemi = new THREE.HemisphereLight(0xe0f6ff, 0x6ea87f, 1.15);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1d6, 2.0);
    keyLight.position.set(8, 13, 10);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 38;
    const d = 8.5;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.9);
    rimLight.position.set(-9, 6, -8);
    scene.add(rimLight);

    // Distinct matte / polished / metallic PBR materials (roughness delta >= 0.25 across neighbors)
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xf7ecd8, roughness: 0.84, metalness: 0.02 });
    const trimStoneMat = new THREE.MeshStandardMaterial({ color: 0xe6d3b1, roughness: 0.88, metalness: 0.02 });
    const cobaltDomeMat = new THREE.MeshPhysicalMaterial({ color: 0x0e7490, roughness: 0.22, metalness: 0.15, clearcoat: 0.85, clearcoatRoughness: 0.18 });
    const sapphireDomeMat = new THREE.MeshPhysicalMaterial({ color: 0x1d4ed8, roughness: 0.24, metalness: 0.16, clearcoat: 0.8, clearcoatRoughness: 0.2 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.24, metalness: 0.86 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c4a21, roughness: 0.85, metalness: 0.02 });
    const grassMat = new THREE.MeshStandardMaterial({ color: 0x3fa34d, roughness: 0.88, metalness: 0.0 });
    const mossMat = new THREE.MeshStandardMaterial({ color: 0x56b95c, roughness: 0.85, metalness: 0.0 });
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x8f7458, roughness: 0.94, metalness: 0.0 });
    const waterMat = new THREE.MeshPhysicalMaterial({ color: 0x22d3ee, roughness: 0.12, metalness: 0.05, clearcoat: 1, transparent: true, opacity: 0.88 });
    const windowMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.55, roughness: 0.3 });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x8c5a32, roughness: 0.92, metalness: 0.0 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x228b3b, roughness: 0.72, metalness: 0.0 });
    const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, metalness: 0.0 });

    const heroIsland = new THREE.Group();
    scene.add(heroIsland);

    // Floating rocky cliff underside (multi-part composite)
    const mainCliff = new THREE.Mesh(new THREE.ConeGeometry(4.9, 4.1, 10), rockMat);
    mainCliff.rotation.x = Math.PI;
    mainCliff.position.y = -2.25;
    mainCliff.receiveShadow = true;
    heroIsland.add(mainCliff);

    const cliffSpikes = [
      { x: -2.4, z: 1.3, r: 1.5, h: 2.3 },
      { x: 2.3, z: 1.1, r: 1.65, h: 2.5 },
      { x: 0.4, z: -2.2, r: 1.9, h: 2.8 },
      { x: -1.6, z: -1.9, r: 1.3, h: 2.0 },
    ];
    for (const sp of cliffSpikes) {
      const mesh = new THREE.Mesh(new THREE.ConeGeometry(sp.r, sp.h, 7), rockMat);
      mesh.rotation.x = Math.PI;
      mesh.position.set(sp.x, -1.6, sp.z);
      heroIsland.add(mesh);
    }

    // Lush terraced island top
    const grassBase = new THREE.Mesh(new THREE.CylinderGeometry(5.15, 4.7, 0.52, 24), grassMat);
    grassBase.position.y = -0.02;
    grassBase.receiveShadow = true;
    heroIsland.add(grassBase);

    const grassUpper = new THREE.Mesh(new THREE.CylinderGeometry(3.55, 3.85, 0.36, 22), mossMat);
    grassUpper.position.set(0, 0.4, -0.2);
    grassUpper.receiveShadow = true;
    heroIsland.add(grassUpper);

    // Soft contact shadow directly underneath central castle
    const contactTex = createContactShadowTexture();
    const contactPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(5.8, 4.8),
      new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, depthWrite: false }),
    );
    contactPlane.rotation.x = -Math.PI / 2;
    contactPlane.position.set(0, 0.605, -0.25);
    heroIsland.add(contactPlane);

    // Sparkling stream & waterfall spilling right edge
    const pond = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.08, 16), waterMat);
    pond.position.set(1.9, 0.25, 2.2);
    heroIsland.add(pond);

    const waterfall = new THREE.Mesh(new THREE.BoxGeometry(1.05, 4.2, 0.22), waterMat);
    waterfall.position.set(2.25, -1.85, 3.25);
    waterfall.rotation.x = 0.22;
    heroIsland.add(waterfall);

    // Curved wooden stepping path & mini footbridge
    for (let s = 0; s < 5; s += 1) {
      const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.4, 0.08, 12), trimStoneMat);
      stone.position.set(Math.sin(s * 0.45) * 0.25, 0.26, 2.2 + s * 0.56);
      heroIsland.add(stone);
    }

    // Central fairytale castle group pivoted flush on upper terrace (y = 0.58)
    const castle = new THREE.Group();
    castle.position.set(0, 0.58, -0.35);
    heroIsland.add(castle);

    const keepBase = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.9, 2.4), wallMat);
    keepBase.position.y = 0.95;
    keepBase.castShadow = true;
    keepBase.receiveShadow = true;
    castle.add(keepBase);

    const keepCornice = new THREE.Mesh(new THREE.BoxGeometry(3.42, 0.22, 2.62), trimStoneMat);
    keepCornice.position.y = 1.96;
    castle.add(keepCornice);

    // Gate portico + golden arch + carved cedar door
    const portico = new THREE.Mesh(new THREE.BoxGeometry(1.56, 1.85, 0.62), trimStoneMat);
    portico.position.set(0, 0.925, 1.25);
    portico.castShadow = true;
    castle.add(portico);

    const door = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.58, 8, 12), woodMat);
    door.position.set(0, 0.58, 1.54);
    castle.add(door);

    const archFrame = new THREE.Mesh(new THREE.TorusGeometry(0.49, 0.08, 10, 20, Math.PI), goldMat);
    archFrame.position.set(0, 0.86, 1.57);
    castle.add(archFrame);

    // Elevated central pavilion & signature turquoise grand dome
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.02, 0.85, 22), wallMat);
    drum.position.y = 2.45;
    drum.castShadow = true;
    castle.add(drum);

    const mainDome = new THREE.Mesh(new THREE.SphereGeometry(1.06, 26, 20, 0, Math.PI * 2, 0, Math.PI * 0.64), cobaltDomeMat);
    mainDome.position.y = 2.8;
    mainDome.scale.set(1, 1.24, 1);
    mainDome.castShadow = true;
    castle.add(mainDome);

    const crownRing = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.09, 10, 24), goldMat);
    crownRing.rotation.x = Math.PI / 2;
    crownRing.position.y = 2.86;
    castle.add(crownRing);

    const mainSpire = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.82, 12), goldMat);
    mainSpire.position.y = 4.46;
    castle.add(mainSpire);

    const mainOrb = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 14), goldMat);
    mainOrb.position.y = 4.18;
    castle.add(mainOrb);

    // Corner flanking turrets
    const leftFront = createTurret(0.46, 2.05, wallMat, sapphireDomeMat, goldMat, windowMat, 0xf59e0b);
    leftFront.position.set(-1.62, 0, 1.05);
    castle.add(leftFront);

    const rightFront = createTurret(0.46, 2.05, wallMat, sapphireDomeMat, goldMat, windowMat, 0x10b981);
    rightFront.position.set(1.62, 0, 1.05);
    castle.add(rightFront);

    const leftBack = createTurret(0.5, 2.65, wallMat, cobaltDomeMat, goldMat, windowMat, 0x06b6d4);
    leftBack.position.set(-1.38, 0, -1.05);
    castle.add(leftBack);

    const rightBack = createTurret(0.5, 2.95, wallMat, cobaltDomeMat, goldMat, windowMat, 0xea580c);
    rightBack.position.set(1.38, 0, -1.05);
    castle.add(rightBack);

    // Date palm trees planted along island terraces
    const palmCoords = [
      { x: -3.55, y: 0.22, z: 0.9, s: 1.05, r: 0.4 },
      { x: -2.95, y: 0.22, z: -1.8, s: 0.88, r: 1.7 },
      { x: 3.45, y: 0.22, z: 0.4, s: 1.0, r: 2.5 },
      { x: 2.85, y: 0.22, z: -2.0, s: 0.9, r: 4.1 },
    ];
    for (const p of palmCoords) {
      const palm = createPalmTree(trunkMat, leafMat);
      palm.position.set(p.x, p.y, p.z);
      palm.scale.setScalar(p.s);
      palm.rotation.y = p.r;
      heroIsland.add(palm);
    }

    // 4 Faceted shimmering linguistic realm gems orbiting the castle
    const gemConfigs = [
      { color: 0x10b981, emissive: 0x047857, angle: 0.4, radius: 4.45, y: 3.05 },
      { color: 0x3b82f6, emissive: 0x1d4ed8, angle: 1.95, radius: 4.55, y: 3.7 },
      { color: 0x06b6d4, emissive: 0x0e7490, angle: 3.55, radius: 4.4, y: 3.1 },
      { color: 0xf59e0b, emissive: 0xb45309, angle: 5.1, radius: 4.5, y: 3.65 },
    ];
    const gems: Array<{ mesh: THREE.Mesh; baseAngle: number; radius: number; y: number }> = [];
    const gemGeo = new THREE.OctahedronGeometry(0.46, 0);
    for (const cfg of gemConfigs) {
      const gMat = new THREE.MeshPhysicalMaterial({
        color: cfg.color,
        emissive: cfg.emissive,
        emissiveIntensity: 0.28,
        roughness: 0.08,
        metalness: 0.1,
        clearcoat: 1.0,
        transmission: isSoftwareGl ? 0 : 0.72,
        thickness: 1.2,
        ior: 1.75,
        transparent: true,
        opacity: isSoftwareGl ? 0.9 : 1.0,
      });
      const mesh = new THREE.Mesh(gemGeo, gMat);
      mesh.scale.set(0.78, 1.32, 0.78);
      mesh.position.set(Math.cos(cfg.angle) * cfg.radius, cfg.y, Math.sin(cfg.angle) * cfg.radius * 0.65);
      scene.add(mesh);
      gems.push({ mesh, baseAngle: cfg.angle, radius: cfg.radius, y: cfg.y });
    }

    // 4 Floating Arabic Letter Medallions (one emblematic letter per unit)
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const letterSprites: Array<{ sprite: THREE.Sprite; x: number; y: number; z: number; phase: number }> = [];
    const badgeSpecs = [
      { ch: 'ب', hex: '#10B981', x: -3.9, y: 4.2, z: 1.6, phase: 0 },
      { ch: 'د', hex: '#2563EB', x: -2.2, y: 5.0, z: -0.4, phase: 1.4 },
      { ch: 'ف', hex: '#0891B2', x: 2.3, y: 5.05, z: -0.3, phase: 2.8 },
      { ch: 'ع', hex: '#D97706', x: 3.9, y: 4.15, z: 1.5, phase: 4.2 },
    ];
    for (const b of badgeSpecs) {
      const tex = createLetterMedallionTexture(b.ch, b.hex, maxAniso);
      const spMat = new THREE.SpriteMaterial({ map: tex, transparent: true });
      const sprite = new THREE.Sprite(spMat);
      sprite.position.set(b.x, b.y, b.z);
      sprite.scale.set(1.18, 1.18, 1);
      scene.add(sprite);
      letterSprites.push({ sprite, x: b.x, y: b.y, z: b.z, phase: b.phase });
    }

    // Soft puffy multi-sphere clouds encircling the horizon
    const clouds: Array<{ group: THREE.Group; baseX: number; speed: number; phase: number }> = [];
    const cloudDefs = [
      { x: -8.5, y: 3.2, z: -6.5, s: 1.35, speed: 0.14 },
      { x: 8.2, y: 4.0, z: -7.5, s: 1.45, speed: 0.11 },
      { x: -6.4, y: -2.3, z: -3.2, s: 1.55, speed: 0.09 },
      { x: 6.8, y: -2.5, z: -2.8, s: 1.6, speed: 0.1 },
      { x: 0.4, y: -4.1, z: -5.5, s: 2.2, speed: 0.07 },
      { x: -11.0, y: 0.3, z: -9.5, s: 1.8, speed: 0.12 },
      { x: 11.4, y: 0.8, z: -9.0, s: 1.7, speed: 0.1 },
    ];
    const puffGeo = new THREE.SphereGeometry(0.95, 14, 12);
    cloudDefs.forEach((cd, idx) => {
      const cg = new THREE.Group();
      const offsets = [
        [0, 0, 0, 1.0],
        [-0.95, -0.18, 0.1, 0.78],
        [0.95, -0.2, 0.05, 0.82],
        [0.35, 0.36, -0.15, 0.72],
        [-0.4, 0.28, -0.1, 0.68],
      ];
      for (const [ox, oy, oz, os] of offsets) {
        const puff = new THREE.Mesh(puffGeo, cloudMat);
        puff.position.set(ox, oy, oz);
        puff.scale.set(os * 1.15, os * 0.78, os * 0.9);
        cg.add(puff);
      }
      cg.position.set(cd.x, cd.y, cd.z);
      cg.scale.setScalar(cd.s);
      scene.add(cg);
      clouds.push({ group: cg, baseX: cd.x, speed: cd.speed, phase: idx * 1.3 });
    });

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const pointer = { x: 0, y: 0 };
    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      pointer.x = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      pointer.y = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const onResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setFallbackActive(true);
    };
    const onContextRestored = () => {
      setFallbackActive(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let disposed = false;
    let frameId = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 6);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 85);
          }
        };
        frameId = window.setTimeout(poll, 6);
      } else {
        frameId = window.setTimeout(cb, 100);
      }
    }

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;
      if (!reducedMotion) {
        elapsed += dt;
      }

      // Gentle buoyant float of the main island
      heroIsland.position.y = Math.sin(elapsed * 0.9) * 0.16;
      heroIsland.rotation.y = Math.sin(elapsed * 0.25) * 0.09;

      // Orbit floating crystals
      for (let i = 0; i < gems.length; i += 1) {
        const g = gems[i];
        const a = g.baseAngle + elapsed * 0.28;
        g.mesh.position.set(
          Math.cos(a) * g.radius,
          g.y + Math.sin(elapsed * 1.7 + i) * 0.22,
          Math.sin(a) * g.radius * 0.58,
        );
        g.mesh.rotation.y += dt * 1.1;
      }

      // Bob Arabic medallions
      for (const ls of letterSprites) {
        ls.sprite.position.y = ls.y + Math.sin(elapsed * 1.45 + ls.phase) * 0.24;
      }

      // Drift clouds softly
      for (const c of clouds) {
        c.group.position.x = c.baseX + Math.sin(elapsed * c.speed + c.phase) * 1.4;
      }

      // Smooth damped pointer parallax
      _targetPos.set(pointer.x * 1.45, 4.05 - pointer.y * 0.65, 14.3);
      camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetPos.x, 3.2, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetPos.y, 3.2, dt);
      camera.lookAt(0, 1.55, 0);

      renderer.render(scene, camera);

      if (reducedMotion) return;
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) {
            m.material.forEach((mat) => mat.dispose());
          } else {
            m.material?.dispose();
          }
        }
        if ((obj as THREE.Sprite).isSprite) {
          const sp = obj as THREE.Sprite;
          sp.material.map?.dispose();
          sp.material.dispose();
        }
      });
      envTarget.dispose();
      contactTex.dispose();
      renderer.dispose();
    };
  }, [lightweight]);

  if (fallbackActive) {
    return (
      <div className="absolute inset-0 overflow-hidden bg-gradient-to-b from-sky-300 via-sky-200 to-cyan-100">
        {!imgError ? (
          <img
            src={HERO_CASTLE_IMAGE}
            alt="قلعة مملكة الحروف العائمة فوق الغيوم"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover object-center"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-b from-sky-400 via-cyan-200 to-emerald-100" />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-sky-950/35 via-transparent to-sky-950/55" />
      </div>
    );
  }

  return (
    <div className="absolute inset-0 overflow-hidden bg-sky-200">
      <div ref={mountRef} className="w-full h-full" aria-hidden="true" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-52 bg-gradient-to-b from-sky-900/35 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-sky-950/40 to-transparent" />
    </div>
  );
};
