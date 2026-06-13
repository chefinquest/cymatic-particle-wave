import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import GUI from 'lil-gui';

const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
const micBtn = document.querySelector<HTMLButtonElement>('#micBtn')!;
const demoBtn = document.querySelector<HTMLButtonElement>('#demoBtn')!;
const fileInput = document.querySelector<HTMLInputElement>('#audioFile')!;
const bassMeter = document.querySelector<HTMLElement>('#bassMeter')!;
const midMeter = document.querySelector<HTMLElement>('#midMeter')!;
const highMeter = document.querySelector<HTMLElement>('#highMeter')!;

const params = {
  particleCount: 26000,
  symmetry: 9,
  complexity: 1.45,
  particleDepth: 1.15,
  waveHeight: 1.2,
  glow: 1.35,
  autoOrbit: true,
  paused: false,
};

const state = {
  bass: 0.38,
  mid: 0.28,
  high: 0.2,
  volume: 0.34,
  seed: 7331,
  usingRealAudio: false,
};

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x02030a, 0.045);

const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 140);
camera.position.set(0, 17.5, 18.5);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.055;
controls.minDistance = 12;
controls.maxDistance = 42;
controls.maxPolarAngle = Math.PI * 0.47;
controls.target.set(0, 0, 0);

scene.add(new THREE.AmbientLight(0x9de8ff, 0.38));
const key = new THREE.DirectionalLight(0xffe0a0, 2.5);
key.position.set(-8, 12, 9);
scene.add(key);
const rim = new THREE.PointLight(0x86e7ff, 9.5, 50);
rim.position.set(9, 6, -11);
scene.add(rim);

const plateGeo = new THREE.CircleGeometry(9.2, 192);
const plateMat = new THREE.MeshStandardMaterial({
  color: 0x29303a,
  metalness: 0.72,
  roughness: 0.29,
  emissive: 0x07101c,
  emissiveIntensity: 0.18,
  side: THREE.DoubleSide,
});
const plate = new THREE.Mesh(plateGeo, plateMat);
plate.rotation.x = -Math.PI / 2;
plate.receiveShadow = true;
scene.add(plate);

const ringGroup = new THREE.Group();
scene.add(ringGroup);
for (let i = 0; i < 7; i++) {
  const r = 1.4 + i * 1.18;
  const torus = new THREE.Mesh(
    new THREE.TorusGeometry(r, 0.006 + i * 0.001, 8, 256),
    new THREE.MeshBasicMaterial({ color: i % 2 ? 0xf7c76a : 0x9de8ff, transparent: true, opacity: 0.14 - i * 0.01 })
  );
  torus.rotation.x = Math.PI / 2;
  torus.position.y = 0.035 + i * 0.005;
  ringGroup.add(torus);
}

let rng = mulberry32(state.seed);
const positions = new Float32Array(params.particleCount * 3);
const colors = new Float32Array(params.particleCount * 3);
const sizes = new Float32Array(params.particleCount);
const base = new Float32Array(params.particleCount * 4); // radius, theta, phase, affinity

const colorA = new THREE.Color('#fff7df');
const colorB = new THREE.Color('#f7c76a');
const colorC = new THREE.Color('#9de8ff');

function seedParticles() {
  rng = mulberry32(state.seed);
  for (let i = 0; i < params.particleCount; i++) {
    const j = i * 3;
    const k = i * 4;
    const radialBias = Math.pow(rng(), 0.48);
    const r = 0.18 + radialBias * 8.75;
    const theta = rng() * Math.PI * 2;
    base[k] = r;
    base[k + 1] = theta;
    base[k + 2] = rng() * Math.PI * 2;
    base[k + 3] = rng();
    positions[j] = Math.cos(theta) * r;
    positions[j + 1] = 0.12;
    positions[j + 2] = Math.sin(theta) * r;
    const c = colorA.clone().lerp(rng() > 0.72 ? colorC : colorB, rng() * 0.65);
    colors[j] = c.r; colors[j + 1] = c.g; colors[j + 2] = c.b;
    sizes[i] = 0.035 + rng() * 0.08;
  }
}
seedParticles();

const particleGeo = new THREE.BufferGeometry();
particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
particleGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
particleGeo.setAttribute('size', new THREE.BufferAttribute(sizes, 1));

const particleMat = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  vertexColors: true,
  uniforms: { uPixelRatio: { value: renderer.getPixelRatio() }, uGlow: { value: params.glow } },
  vertexShader: `
    attribute float size;
    varying vec3 vColor;
    uniform float uPixelRatio;
    uniform float uGlow;
    void main() {
      vColor = color;
      vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
      gl_PointSize = size * uPixelRatio * uGlow * (370.0 / -mvPosition.z);
      gl_Position = projectionMatrix * mvPosition;
    }
  `,
  fragmentShader: `
    varying vec3 vColor;
    void main() {
      vec2 uv = gl_PointCoord - vec2(0.5);
      float d = length(uv);
      float core = smoothstep(0.5, 0.0, d);
      float halo = smoothstep(0.5, 0.12, d) * 0.42;
      gl_FragColor = vec4(vColor * (core + halo * 1.8), (core + halo) * 0.92);
    }
  `,
});
const particles = new THREE.Points(particleGeo, particleMat);
scene.add(particles);

const waveGeo = new THREE.PlaneGeometry(18, 18, 180, 180);
const waveMat = new THREE.MeshStandardMaterial({
  color: 0x101926,
  emissive: 0x071729,
  emissiveIntensity: 0.42,
  metalness: 0.3,
  roughness: 0.6,
  wireframe: true,
  transparent: true,
  opacity: 0.26,
});
const wave = new THREE.Mesh(waveGeo, waveMat);
wave.rotation.x = -Math.PI / 2;
wave.position.y = -0.055;
scene.add(wave);
const waveBase = waveGeo.attributes.position.array.slice() as Float32Array;

let audioCtx: AudioContext | null = null;
let analyser: AnalyserNode | null = null;
let dataArray: Uint8Array<ArrayBuffer> | null = null;
let demoOscillators: OscillatorNode[] = [];
let mediaEl: HTMLAudioElement | null = null;

async function ensureAudio() {
  if (!audioCtx) audioCtx = new AudioContext();
  if (audioCtx.state === 'suspended') await audioCtx.resume();
  analyser = audioCtx.createAnalyser();
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0.82;
  dataArray = new Uint8Array(analyser.frequencyBinCount) as Uint8Array<ArrayBuffer>;
  analyser.connect(audioCtx.destination);
  state.usingRealAudio = true;
  return audioCtx;
}

micBtn.addEventListener('click', async () => {
  try {
    stopDemo();
    const ctx = await ensureAudio();
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false } });
    const src = ctx.createMediaStreamSource(stream);
    src.connect(analyser!);
    micBtn.textContent = 'Mic active';
  } catch (err) {
    micBtn.textContent = 'Mic blocked';
    console.error(err);
  }
});

fileInput.addEventListener('change', async () => {
  const file = fileInput.files?.[0];
  if (!file) return;
  stopDemo();
  const ctx = await ensureAudio();
  if (mediaEl) mediaEl.pause();
  mediaEl = new Audio(URL.createObjectURL(file));
  mediaEl.loop = true;
  mediaEl.crossOrigin = 'anonymous';
  const src = ctx.createMediaElementSource(mediaEl);
  src.connect(analyser!);
  await mediaEl.play();
});

demoBtn.addEventListener('click', async () => {
  stopDemo();
  const ctx = await ensureAudio();
  const master = ctx.createGain();
  master.gain.value = 0.12;
  master.connect(analyser!);
  [55, 110, 220, 440, 880].forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = idx < 2 ? 'sine' : idx === 2 ? 'triangle' : 'sawtooth';
    osc.frequency.value = freq;
    gain.gain.value = idx < 2 ? 0.6 : 0.16;
    osc.connect(gain).connect(master);
    osc.start();
    demoOscillators.push(osc);
  });
  demoBtn.textContent = 'Demo running';
});

function stopDemo() {
  demoOscillators.forEach(o => { try { o.stop(); } catch {} });
  demoOscillators = [];
  demoBtn.textContent = 'Demo synth';
}

const gui = new GUI({ title: 'Cymatic controls' });
gui.add(params, 'symmetry', 3, 18, 1).name('nodal symmetry');
gui.add(params, 'complexity', 0.6, 3.4, 0.01).name('wave complexity');
gui.add(params, 'particleDepth', 0.1, 2.7, 0.01).name('particle depth');
gui.add(params, 'waveHeight', 0.1, 2.6, 0.01).name('plate displacement');
gui.add(params, 'glow', 0.45, 2.8, 0.01).name('particle glow').onChange((v: number) => particleMat.uniforms.uGlow.value = v);
gui.add(params, 'autoOrbit').name('auto orbit');

addEventListener('keydown', (e) => {
  if (e.code === 'Space') params.paused = !params.paused;
  if (e.key.toLowerCase() === 'r') { state.seed = Math.floor(Math.random() * 999999); seedParticles(); }
});

const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const t = clock.getElapsedTime();
  if (!params.paused) {
    readAudio(t);
    updateParticles(t);
    updateWave(t);
  }
  if (params.autoOrbit) {
    camera.position.x += Math.sin(t * 0.07) * 0.0025;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.28 + state.volume * 0.52;
  } else controls.autoRotate = false;
  plate.scale.setScalar(1 + state.bass * 0.018);
  plateMat.emissiveIntensity = 0.13 + state.volume * 0.42;
  rim.intensity = 5.5 + state.high * 18;
  controls.update();
  renderer.render(scene, camera);
}
animate();

function readAudio(t: number) {
  if (analyser && dataArray) {
    analyser.getByteFrequencyData(dataArray);
    const bass = avgRange(dataArray, 1, 12) / 255;
    const mid = avgRange(dataArray, 18, 120) / 255;
    const high = avgRange(dataArray, 135, 420) / 255;
    state.bass = lerp(state.bass, bass, 0.16);
    state.mid = lerp(state.mid, mid, 0.13);
    state.high = lerp(state.high, high, 0.11);
  } else {
    // First-load demo motion: deterministic pseudo-audio so the site feels alive before permission.
    state.bass = 0.34 + 0.24 * Math.pow(Math.sin(t * 1.45) * 0.5 + 0.5, 2.0);
    state.mid = 0.24 + 0.24 * (Math.sin(t * 2.1 + 1.4) * 0.5 + 0.5);
    state.high = 0.18 + 0.18 * (Math.sin(t * 5.8 + 3.2) * 0.5 + 0.5);
  }
  state.volume = THREE.MathUtils.clamp(state.bass * 0.48 + state.mid * 0.34 + state.high * 0.3, 0, 1);
  bassMeter.textContent = String(Math.round(state.bass * 99)).padStart(2, '0');
  midMeter.textContent = String(Math.round(state.mid * 99)).padStart(2, '0');
  highMeter.textContent = String(Math.round(state.high * 99)).padStart(2, '0');
}

function updateParticles(t: number) {
  const arr = particleGeo.attributes.position.array as Float32Array;
  const sym = params.symmetry + Math.round(state.mid * 8);
  const detail = params.complexity + state.high * 1.7;
  const pulse = state.bass * 1.2 + state.volume * 0.65;
  for (let i = 0; i < params.particleCount; i++) {
    const j = i * 3;
    const k = i * 4;
    const r = base[k];
    const theta0 = base[k + 1];
    const phase = base[k + 2];
    const affinity = base[k + 3];

    const theta = theta0 + Math.sin(t * 0.08 + r * 0.2) * 0.035;
    const standing = Math.sin(sym * theta + r * detail - t * (0.42 + state.mid * 0.8));
    const radial = Math.cos(r * (1.3 + detail * 0.3) - t * (1.1 + state.bass * 2.6));
    const nodal = Math.abs(standing * 0.72 + radial * 0.34);
    const gather = Math.pow(1.0 - Math.min(1, nodal), 2.2);
    const orbit = (gather - 0.38) * (0.12 + state.mid * 0.28) + Math.sin(phase + t * (0.9 + state.high * 2.0)) * 0.018;
    const rr = r + orbit + Math.sin(theta * 5.0 + t + phase) * state.bass * 0.045;
    const jitter = (affinity - 0.5) * state.high * 0.32;

    arr[j] = Math.cos(theta + jitter * 0.05) * rr;
    arr[j + 2] = Math.sin(theta - jitter * 0.05) * rr;
    arr[j + 1] = 0.08 + gather * params.particleDepth * (0.25 + pulse) + Math.sin(t * 18 + phase) * state.high * 0.065;
  }
  particleGeo.attributes.position.needsUpdate = true;
}

function updateWave(t: number) {
  const pos = waveGeo.attributes.position.array as Float32Array;
  for (let i = 0; i < pos.length; i += 3) {
    const x = waveBase[i];
    const y = waveBase[i + 1];
    const r = Math.sqrt(x * x + y * y);
    const th = Math.atan2(y, x);
    const mask = THREE.MathUtils.smoothstep(9.2, 7.6, r);
    const z = mask * params.waveHeight * (
      Math.sin(r * (2.1 + state.mid * 3.8) - t * (2.2 + state.bass * 4.6)) * state.bass * 0.22 +
      Math.cos(th * params.symmetry + r * (1.2 + state.high * 2.0) + t * 0.9) * state.mid * 0.16 +
      Math.sin((x * 1.8 + y * 1.4) + t * 3.7) * state.high * 0.045
    );
    pos[i + 2] = z;
  }
  waveGeo.attributes.position.needsUpdate = true;
  waveGeo.computeVertexNormals();
  ringGroup.children.forEach((child, idx) => {
    const mesh = child as THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
    mesh.scale.setScalar(1 + Math.sin(t * (1.4 + idx * 0.13) - idx) * state.bass * 0.028);
    mesh.material.opacity = 0.05 + state.volume * 0.18 + idx * 0.004;
  });
}

function avgRange(arr: ArrayLike<number>, start: number, end: number) {
  let sum = 0;
  const hi = Math.min(end, arr.length - 1);
  for (let i = start; i <= hi; i++) sum += arr[i];
  return sum / Math.max(1, hi - start + 1);
}
function lerp(a: number, b: number, f: number) { return a + (b - a) * f; }
function mulberry32(a: number) {
  return function() {
    let t = a += 0x6D2B79F5;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  particleMat.uniforms.uPixelRatio.value = renderer.getPixelRatio();
});
