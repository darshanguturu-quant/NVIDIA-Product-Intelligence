import { Canvas, useFrame, useLoader, useThree } from "@react-three/fiber";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { EXPLODE_Y, cameraAt, explodeAmount } from "@/lib/heroMath";

const MODEL_URL = `${import.meta.env.BASE_URL}models/edge-ai-module.glb`;
const GREEN = 0x76b900;
/** Dev-friendly timing that leaves no entries behind in the performance buffer. */
const timed = (name: string, start: number) => { try { performance.measure(name, { start, end: performance.now() }); performance.clearMeasures(name); } catch { /* ignore */ } };

export interface SceneProps {
  /** Shared, mutable scroll progress (0..1). Written by the page, read every frame: no React re-renders while scrolling. */
  progress: { current: number };
  /** Render only while the hero is on screen and the tab is visible. */
  active: boolean;
  onReady?: () => void;
  /** The GPU context was lost: the parent should fall back to the static poster. */
  onLost?: () => void;
  /** Dev-only: freeze the pose and keep the drawing buffer so a transparent poster can be captured. */
  snapshot?: { p: number };
}

// ───────────────────────────── procedural circuit textures (drawn once, 1024², no network) ─────────────────────────────
function rng(seed: number) { let a = seed; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function drawBoard(seed: number, kind: "pcb" | "die"): { color: HTMLCanvasElement; emissive: HTMLCanvasElement } {
  const S = kind === "pcb" ? 768 : 512, mk = () => { const c = document.createElement("canvas"); c.width = c.height = S; return c; };
  const color = mk(), emis = mk(), cg = color.getContext("2d")!, eg = emis.getContext("2d")!, r = rng(seed);
  cg.fillStyle = kind === "pcb" ? "#0b1512" : "#080c0f"; cg.fillRect(0, 0, S, S);
  eg.fillStyle = "#000"; eg.fillRect(0, 0, S, S);
  const k = S / 1024, grid = Math.round((kind === "pcb" ? 16 : 12) * k), N = kind === "pcb" ? 120 : 110;
  for (let i = 0; i < N; i++) {
    let x = Math.round((r() * S) / grid) * grid, y = Math.round((r() * S) / grid) * grid;
    const lit = r() < (kind === "pcb" ? 0.3 : 0.45), w = (kind === "pcb" ? 2.2 : 1.6) * Math.max(0.8, k);
    cg.beginPath(); eg.beginPath(); cg.moveTo(x, y); eg.moveTo(x, y);
    for (let s = 0, n = 3 + Math.floor(r() * 5); s < n; s++) {
      const run = (1 + Math.floor(r() * 5)) * grid * (kind === "pcb" ? 2 : 1), d = Math.floor(r() * 8);
      const dx = [1, 1, 0, -1, -1, -1, 0, 1][d], dy = [0, 1, 1, 1, 0, -1, -1, -1][d];
      x = Math.min(S - 8, Math.max(8, x + dx * run)); y = Math.min(S - 8, Math.max(8, y + dy * run));
      cg.lineTo(x, y); eg.lineTo(x, y);
    }
    cg.strokeStyle = kind === "pcb" ? "rgba(48,92,70,.75)" : "rgba(70,92,104,.6)"; cg.lineWidth = w; cg.lineJoin = "round"; cg.stroke();
    if (lit) { eg.strokeStyle = "rgba(118,185,0,.95)"; eg.lineWidth = w * 0.9; eg.lineJoin = "round"; eg.stroke();
      eg.fillStyle = "rgba(160,230,40,1)"; eg.fillRect(x - 3, y - 3, 6, 6); }
    cg.fillStyle = "rgba(200,170,90,.55)"; cg.fillRect(x - 3, y - 3, 6, 6);
  }
  if (kind === "die") { // tile-like compute blocks
    for (let i = 0; i < 26; i++) {
      const bw = (70 + r() * 150) * k, bh = (60 + r() * 130) * k, bx = r() * (S - bw), by = r() * (S - bh);
      cg.strokeStyle = "rgba(90,115,125,.55)"; cg.lineWidth = 2; cg.strokeRect(bx, by, bw, bh);
      eg.strokeStyle = "rgba(118,185,0,.55)"; eg.lineWidth = 1.5; eg.strokeRect(bx, by, bw, bh);
      if (r() < 0.4) { eg.fillStyle = "rgba(118,185,0,.12)"; eg.fillRect(bx, by, bw, bh); }
    }
  }
  return { color, emissive: emis };
}
const tex = (c: HTMLCanvasElement, srgb = true) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

function radialShadow() {
  const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(128, 128, 8, 128, 128, 128); gr.addColorStop(0, "rgba(0,0,0,.65)"); gr.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256); return new THREE.CanvasTexture(c);
}

// ───────────────────────────── the module ─────────────────────────────
function Module({ progress, onReady, onCompiled, snapshot }: Pick<SceneProps, "progress" | "onReady" | "snapshot"> & { onCompiled: () => void }) {
  const gltf = useLoader(GLTFLoader, MODEL_URL);
  const rig = useRef<THREE.Group>(null);
  const mouse = useRef({ x: 0, y: 0, sx: 0, sy: 0 });
  const state = useRef({ p: snapshot?.p ?? 0, yaw: snapshot ? 0.62 : 0.4, look: new THREE.Vector3(-0.1, 0.2, 0) });
  const { camera, gl, scene } = useThree();

  const built = useMemo(() => {
    const t0 = performance.now();
    const root = gltf.scene.clone(true);
    const pcb = drawBoard(11, "pcb"), die = drawBoard(29, "die");
    timed("hero:textures", t0);
    const T = { pcbColor: tex(pcb.color), pcbEmis: tex(pcb.emissive), dieColor: tex(die.color), dieEmis: tex(die.emissive), shadow: radialShadow() };
    const mats: Record<string, THREE.Material> = {
      pcb: new THREE.MeshStandardMaterial({ map: T.pcbColor, emissive: GREEN, emissiveMap: T.pcbEmis, emissiveIntensity: 0.7, roughness: 0.6, metalness: 0.15 }),
      soc_substrate: new THREE.MeshStandardMaterial({ color: 0x2a3b33, map: T.pcbColor, emissive: GREEN, emissiveMap: T.pcbEmis, emissiveIntensity: 0.35, roughness: 0.5, metalness: 0.2 }),
      die: new THREE.MeshPhysicalMaterial({ map: T.dieColor, emissive: GREEN, emissiveMap: T.dieEmis, emissiveIntensity: 1.2, metalness: 0.85, roughness: 0.28, clearcoat: 0.6, clearcoatRoughness: 0.25 }),
      ihs: new THREE.MeshStandardMaterial({ color: 0xb4bac0, metalness: 1, roughness: 0.38 }),
      heatsink: new THREE.MeshStandardMaterial({ color: 0xa3abb2, metalness: 0.9, roughness: 0.5 }),
      memory: new THREE.MeshPhysicalMaterial({ color: 0x0d0e10, metalness: 0.25, roughness: 0.38, clearcoat: 0.4 }),
      flash: new THREE.MeshStandardMaterial({ color: 0x131417, metalness: 0.25, roughness: 0.42 }),
      connector: new THREE.MeshStandardMaterial({ color: 0x1b1c1f, roughness: 0.55, metalness: 0.2 }),
      connector_pins: new THREE.MeshStandardMaterial({ color: 0xd4af61, metalness: 1, roughness: 0.28 }),
      passives: new THREE.MeshStandardMaterial({ color: 0x6b6d72, metalness: 0.6, roughness: 0.45 }),
      bga: new THREE.MeshStandardMaterial({ color: 0xd2d5da, metalness: 1, roughness: 0.3 }),
    };
    const parts: { mesh: THREE.Object3D; base: number; off: number; name: string }[] = [];
    root.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh) return;
      const m = o as THREE.Mesh, key = m.name.startsWith("memory") ? "memory" : m.name.startsWith("flash") ? "flash" : m.name;
      m.material = mats[key] ?? mats.pcb;
      parts.push({ mesh: m, base: m.position.y, off: EXPLODE_Y[m.name] ?? 0, name: m.name });
    });
    // BGA balls: generated at runtime (one InstancedMesh, nothing to download)
    const ball = new THREE.InstancedMesh(new THREE.SphereGeometry(0.03, 8, 6), mats.bga, 169);
    const mtx = new THREE.Matrix4();
    for (let i = -6, n = 0; i <= 6; i++) for (let j = -6; j <= 6; j++) { mtx.makeTranslation(i * 0.105, 0, j * 0.105); ball.setMatrixAt(n++, mtx); }
    ball.name = "bga"; ball.position.set(-0.35, 0.078, 0); root.add(ball);
    parts.push({ mesh: ball, base: 0.078, off: EXPLODE_Y.bga, name: "bga" });
    const shadowMat = new THREE.MeshBasicMaterial({ map: T.shadow, transparent: true, depthWrite: false, opacity: 0.55 });
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), shadowMat);
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = -0.09; shadow.scale.set(7.4, 5.2, 1); shadow.visible = !snapshot; // the poster gets a CSS drop-shadow instead
    return { root, parts, mats, shadow, disposables: [ball, ball.geometry, shadow.geometry, shadowMat, ...Object.values(mats), ...Object.values(T)] as { dispose: () => void }[] };
  }, [gltf]);

  useEffect(() => () => built.disposables.forEach((d) => d.dispose()), [built]);
  // Compile every shader program with KHR_parallel_shader_compile BEFORE the first frame, so the main thread is never
  // blocked by synchronous program linking (the dominant cost on ANGLE/D3D11). Frames start only when this resolves.
  useEffect(() => {
    let alive = true;
    const t0 = performance.now();
    const done = () => {
      if (!alive) return;
      timed("hero:shader-compile", t0);
      onCompiled();                                   // frames may start now; the poster fades out only after real frames (see useFrame below)
    };
    const compile = (gl as unknown as { compileAsync?: (o: THREE.Object3D, c: THREE.Camera, t?: THREE.Scene) => Promise<void> }).compileAsync;
    if (compile) compile.call(gl, scene, camera).then(done, done); else done();
    return () => { alive = false; };
  }, [gl, scene, camera, built, onCompiled]);
  useEffect(() => {
    const mv = (e: PointerEvent) => { mouse.current.x = (e.clientX / window.innerWidth) * 2 - 1; mouse.current.y = (e.clientY / window.innerHeight) * 2 - 1; };
    window.addEventListener("pointermove", mv, { passive: true });
    return () => window.removeEventListener("pointermove", mv);
  }, []);

  const painted = useRef({ n: 0, t0: performance.now() });
  useFrame((s, rawDt) => {
    const dt = Math.min(rawDt, 0.05), st = state.current, m = mouse.current;
    if (painted.current.n < 3 && ++painted.current.n === 3) { timed("hero:first-frames", painted.current.t0); onReady?.(); }   // 3 frames really rendered -> cross-fade the poster out
    const target = snapshot ? snapshot.p : progress.current;
    st.p += (target - st.p) * (1 - Math.exp(-dt * 5));                      // smoothed scroll progress
    m.sx += (m.x - m.sx) * (1 - Math.exp(-dt * 3)); m.sy += (m.y - m.sy) * (1 - Math.exp(-dt * 3));
    if (!snapshot) st.yaw += dt * 0.14;                                      // slow auto-rotation
    const g = rig.current!;
    g.rotation.y = st.yaw + st.p * 0.9 + m.sx * 0.22;                        // + gentle mouse response + scroll swing
    g.rotation.x = m.sy * 0.07; g.rotation.z = -m.sx * 0.03;
    const e = explodeAmount(st.p);
    for (const p of built.parts) p.mesh.position.y = p.base + p.off * e;
    const cam = cameraAt(st.p), k = 1 - Math.exp(-dt * 4);
    camera.position.x += (cam.pos[0] - camera.position.x) * k; camera.position.y += (cam.pos[1] - camera.position.y) * k; camera.position.z += (cam.pos[2] - camera.position.z) * k;
    st.look.x += (cam.look[0] - st.look.x) * k; st.look.y += (cam.look[1] - st.look.y) * k; st.look.z += (cam.look[2] - st.look.z) * k;
    camera.lookAt(st.look);
    const breathe = 0.5 + 0.5 * Math.sin(s.clock.elapsedTime * 0.9);          // very slow circuit "breathing"
    (built.mats.die as THREE.MeshPhysicalMaterial).emissiveIntensity = 1.0 + breathe * 0.45;
    (built.mats.pcb as THREE.MeshStandardMaterial).emissiveIntensity = 0.55 + breathe * 0.25;
  });

  return (
    <group ref={rig}>
      <primitive object={built.root} />
      <primitive object={built.shadow} />
    </group>
  );
}

function Setup({ onLost }: { onLost?: () => void }) {
  const { gl, scene } = useThree();
  useEffect(() => {
    gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.05; gl.outputColorSpace = THREE.SRGBColorSpace;
    const t0 = performance.now();
    const pm = new THREE.PMREMGenerator(gl), env = new RoomEnvironment();
    const rt = pm.fromScene(env, 0.04);
    scene.environment = rt.texture; scene.environmentIntensity = 1.15;      // image-based lighting for the metals (set BEFORE shaders compile)
    timed("hero:environment", t0);
    return () => { scene.environment = null; rt.dispose(); pm.dispose(); env.dispose(); };
  }, [gl, scene]);
  useEffect(() => { // a lost GPU context draws nothing and throws nothing: hand control back so the poster is shown again
    const el = gl.domElement;
    const lost = (e: Event) => { e.preventDefault(); onLost?.(); };
    el.addEventListener("webglcontextlost", lost);
    return () => el.removeEventListener("webglcontextlost", lost);
  }, [gl, onLost]);
  // adaptive resolution: if most frames are consistently slow, render fewer pixels (ignores one-off hitches and the warm-up frames)
  const acc = useRef({ slow: 0, n: 0, level: 0, skip: 30 });
  useFrame((_, dt) => {
    const a = acc.current;
    if (a.skip > 0) { a.skip--; return; }
    a.n++; if (dt > 0.026) a.slow++;
    if (a.n >= 90) {
      const mostlySlow = a.slow / a.n > 0.6; a.slow = 0; a.n = 0;
      if (mostlySlow && a.level < 2) { a.level++; gl.setPixelRatio(Math.max(0.75, gl.getPixelRatio() * 0.75)); }
    }
  });
  return null;
}

export default function ChipScene({ progress, active, onReady, onLost, snapshot }: SceneProps) {
  const [compiled, setCompiled] = useState(false);
  const onCompiled = useCallback(() => setCompiled(true), []);
  return (
    <Canvas
      dpr={[1, 1.75]} frameloop={active && compiled ? "always" : "never"} camera={{ fov: 30, near: 0.1, far: 60, position: [4.1, 3.0, 5.9] }}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance", preserveDrawingBuffer: !!snapshot }}
      onCreated={({ gl }) => {
        if (import.meta.env.DEV) (window as unknown as { __heroInfo: () => unknown }).__heroInfo = () => ({ frame: gl.info.render.frame, calls: gl.info.render.calls, triangles: gl.info.render.triangles, geometries: gl.info.memory.geometries, textures: gl.info.memory.textures, dpr: gl.getPixelRatio() });
        if (snapshot) (window as unknown as { __heroSnapshot: () => string }).__heroSnapshot = () => gl.domElement.toDataURL("image/png"); }}
      style={{ background: "transparent" }}
    >
      <Setup onLost={onLost} />
      <ambientLight intensity={0.25} />
      <directionalLight position={[4, 6, 3]} intensity={1.7} color={0xf2f6ff} />
      <pointLight position={[-3.2, 2.2, -2.6]} intensity={22} distance={12} decay={2} color={GREEN} />
      <pointLight position={[2.5, 1.2, 3.5]} intensity={14} distance={10} decay={2} color={0x9db8ff} />
      <Suspense fallback={null}><Module progress={progress} onReady={onReady} onCompiled={onCompiled} snapshot={snapshot} /></Suspense>
    </Canvas>
  );
}
