// Envelope intro in three.js: embossed body, two hinged flaps that open in real perspective
// (lit, so their shading changes as they turn), and a gold wax seal that lifts and fades.
// Textures are the SVG layers drawn by LUX.build (classic script in the page).
import * as THREE from 'three';
window.__envStarted = true;

const tap = document.getElementById('tap');
const stage = tap.querySelector('.stage');
const canvas = document.createElement('canvas'); canvas.className = 'env3d'; canvas.setAttribute('aria-hidden', 'true');

const DPR = Math.min(devicePixelRatio || 1, 2);
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); }
catch (e) { window.envFallback && window.envFallback(); throw e; }
if (tap.classList.contains('flat')) throw new Error('fallback envelope already shown');
stage.replaceChildren(canvas);
renderer.setPixelRatio(DPR);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 1, 10000);
// lights tuned so a flat, camera-facing layer renders at its original colour (~1.0)
scene.add(new THREE.AmbientLight(0xffffff, .62 * Math.PI));
const sun = new THREE.DirectionalLight(0xfff1e6, .44 * Math.PI);
sun.position.set(-.35, .45, .82); scene.add(sun);

const loadTex = url => new Promise(res => {
  const img = new Image();
  img.onload = () => { const t = new THREE.Texture(img); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true; res(t); };
  img.onerror = () => window.envFallback && window.envFallback();   // never resolves: the flat fallback takes over
  img.src = url;
});
const mat = (map, order) => {
  const m = new THREE.MeshLambertMaterial({ map, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
  return m;
};

let W = 0, H = 0, parts = null, startT = null, alive = true;

function vignetteTex() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 512;
  const g = c.getContext('2d');
  let gr = g.createRadialGradient(256 * .38, 512 * .3, 0, 256 * .38, 512 * .3, 256 * .9);
  gr.addColorStop(0, 'rgba(255,220,220,.07)'); gr.addColorStop(1, 'rgba(255,220,220,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 512);
  gr = g.createRadialGradient(128, 256, 120, 128, 256, 330);
  gr.addColorStop(0, 'rgba(18,2,5,0)'); gr.addColorStop(1, 'rgba(18,2,5,.6)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 512);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

async function build() {
  W = innerWidth; H = innerHeight;
  renderer.setSize(W, H, false);
  const D = H * 1.5;
  camera.fov = 2 * Math.atan(H / 2 / D) * 180 / Math.PI;
  camera.aspect = W / H; camera.position.set(0, 0, D); camera.near = 10; camera.far = D * 4; camera.updateProjectionMatrix();

  const u = LUX.build(W, H, DPR);
  const [tb, tl, tr, ts] = await Promise.all([u.body, u.left, u.right, u.seal].map(loadTex));
  if (tap.classList.contains('flat')) return;
  if (parts) {
    parts.root.removeFromParent();
    parts.root.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { o.material.map && o.material.map.dispose(); o.material.dispose(); } });
  }
  const root = new THREE.Group(); scene.add(root);
  const plane = () => new THREE.PlaneGeometry(W, H);

  const body = new THREE.Mesh(plane(), mat(tb)); body.renderOrder = 0; root.add(body);

  const leftHinge = new THREE.Group(); leftHinge.position.x = -W / 2; root.add(leftHinge);
  const left = new THREE.Mesh(plane(), mat(tl)); left.position.x = W / 2; left.renderOrder = 1; leftHinge.add(left);

  const rightHinge = new THREE.Group(); rightHinge.position.x = W / 2; root.add(rightHinge);
  const right = new THREE.Mesh(plane(), mat(tr)); right.position.x = -W / 2; right.renderOrder = 2; rightHinge.add(right);

  const sealG = new THREE.Group(); root.add(sealG);
  const seal = new THREE.Mesh(plane(), mat(ts)); seal.renderOrder = 3; sealG.add(seal);

  const vig = new THREE.Mesh(plane(), new THREE.MeshBasicMaterial({ map: vignetteTex(), transparent: true, depthTest: false, depthWrite: false }));
  vig.renderOrder = 4; root.add(vig);

  parts = { root, body, leftHinge, rightHinge, left, right, sealG, seal, vig };
  tap.classList.add('ready');
}

const clamp = v => Math.min(1, Math.max(0, v));
const easeOut = t => 1 - Math.pow(1 - clamp(t), 3);
const easeInOut = t => { t = clamp(t); return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };

function frame(now) {
  if (!alive) return;
  requestAnimationFrame(frame);
  if (!parts) return;
  const p = parts;
  if (startT == null) {
    // idle: the seal breathes very slightly, light drifts
    const b = 1 + Math.sin(now / 1100) * .012;
    p.sealG.scale.set(b, b, 1);
    sun.position.x = -.35 + Math.sin(now / 2600) * .06;
  } else {
    const t = (now - startT) / 1000;
    // seal: lifts towards the viewer, then fades
    const s = easeOut(t / .7);
    p.sealG.scale.set(1 + .14 * s, 1 + .14 * s, 1);
    p.sealG.position.z = 40 * s;
    p.seal.material.opacity = 1 - easeOut((t - .15) / .55);
    // flaps swing open on their hinges, towards the viewer
    const a = easeInOut((t - .3) / 1.9) * THREE.MathUtils.degToRad(100);
    p.leftHinge.rotation.y = -a;
    p.rightHinge.rotation.y = a;
    const fo = 1 - easeOut((t - 1.45) / .55);
    p.left.material.opacity = p.right.material.opacity = fo;
    p.vig.material.opacity = 1 - easeOut((t - .4) / .8);
  }
  renderer.render(scene, camera);
}

new MutationObserver(() => {
  if (tap.classList.contains('opening') && startT == null) startT = performance.now();
  if (!document.body.contains(tap)) { alive = false; renderer.dispose(); }
}).observe(tap, { attributes: true, attributeFilter: ['class'] });
new MutationObserver(() => { if (!document.body.contains(tap)) { alive = false; renderer.dispose(); } })
  .observe(document.body, { childList: true });

let rt; addEventListener('resize', () => { if (startT != null) return; clearTimeout(rt); rt = setTimeout(build, 250); });
build().then(() => requestAnimationFrame(frame));
