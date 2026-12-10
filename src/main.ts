import * as THREE from 'three';
import './style.css';
import { createWorld } from './world';
import { createPlayer } from './player';
import { loadGame, saveGame, type SaveData } from './systems/save';
import { FarmSystems } from './systems/farm';

const host = document.querySelector<HTMLDivElement>('#game')!;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9cc9df);
scene.fog = new THREE.Fog(0x9cc9df, 55, 150);
const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.1, 300);
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = false;
renderer.outputColorSpace = THREE.SRGBColorSpace;
host.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xddeeff, 0x786044, 2.0));
const sun = new THREE.DirectionalLight(0xffedc7, 2.0);
sun.position.set(-25, 45, 20);
scene.add(sun);

const world = createWorld(scene);
const player = createPlayer(scene);
const farm = new FarmSystems(scene, world);
const saved = loadGame();
let money = saved.money ?? 250000;
let waterLitres = saved.waterLitres ?? 0;
let cameraAngle = 0;
let dragging = false;
let lastX = 0;
const keys = new Set<string>();

function message(text: string) {
  const el = document.querySelector('#message');
  if (el) el.textContent = text;
}
function updateHud() {
  document.querySelector('#money')!.textContent = `الرصيد: ${money.toLocaleString('en-US')} د.ع`;
  document.querySelector('#water')!.textContent = `الماء: ${waterLitres} / 10000 لتر`;
}
updateHud();

addEventListener('keydown', e => keys.add(e.key.toLowerCase()));
addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
document.querySelectorAll<HTMLButtonElement>('[data-move]').forEach(btn => {
  const dir = btn.dataset.move!;
  btn.addEventListener('pointerdown', e => { e.preventDefault(); keys.add(dir); });
  const stop = () => keys.delete(dir);
  btn.addEventListener('pointerup', stop); btn.addEventListener('pointerleave', stop);
  btn.addEventListener('pointercancel', stop);
});
renderer.domElement.addEventListener('pointerdown', e => { dragging = true; lastX = e.clientX; });
addEventListener('pointerup', () => dragging = false);
addEventListener('pointermove', e => {
  if (dragging) { cameraAngle -= (e.clientX - lastX) * 0.006; lastX = e.clientX; }
});

document.querySelectorAll<HTMLButtonElement>('[data-action]').forEach(btn => {
  btn.addEventListener('click', () => {
    const action = btn.dataset.action;
    if (action === 'plant') {
      if (money < 2500) return message('الرصيد لا يكفي لشراء شتلة.');
      if (farm.plantNear(player.position)) { money -= 2500; message('تمت زراعة شتلة فاكهة. اعتنِ بها واسقها.'); }
      else message('اقترب من مكان الزراعة الفارغ أولاً.');
    }
    if (action === 'water') {
      if (waterLitres >= 10000) return message('الخزان ممتلئ.');
      waterLitres = Math.min(10000, waterLitres + 2000);
      money -= 1500;
      message('تم شراء 2000 لتر ماء تجريبياً. نظام البئر قيد التطوير.');
    }
    if (action === 'build') {
      if (world.houseBuilt) return message('البيت موجود بالفعل.');
      if (money < 50000) return message('تحتاج 50,000 دينار لمواد البناء.');
      money -= 50000; world.buildHouse(); message('بدأ بناء بيت المزارع.');
    }
    if (action === 'save') {
      const data: SaveData = { money, waterLitres, player: [player.position.x, player.position.y, player.position.z], houseBuilt: world.houseBuilt };
      saveGame(data); message('تم حفظ تقدمك على هذا الجهاز.');
    }
    updateHud();
  });
});

const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.04);
  const forward = keys.has('w') || keys.has('arrowup') || keys.has('forward');
  const back = keys.has('s') || keys.has('arrowdown') || keys.has('back');
  const left = keys.has('a') || keys.has('arrowleft') || keys.has('left');
  const right = keys.has('d') || keys.has('arrowright') || keys.has('right');
  const move = new THREE.Vector3(Number(right)-Number(left), 0, Number(back)-Number(forward));
  if (move.lengthSq()) {
    move.normalize().applyAxisAngle(new THREE.Vector3(0,1,0), cameraAngle);
    player.position.addScaledVector(move, dt * 5);
    player.group.rotation.y = Math.atan2(move.x, move.z);
  }
  player.position.x = THREE.MathUtils.clamp(player.position.x, -43, 43);
  player.position.z = THREE.MathUtils.clamp(player.position.z, -43, 43);
  player.group.position.copy(player.position);
  const offset = new THREE.Vector3(Math.sin(cameraAngle)*8, 5.2, Math.cos(cameraAngle)*8);
  camera.position.copy(player.position).add(offset);
  camera.lookAt(player.position.x, 1.2, player.position.z);
  farm.update(dt);
  renderer.render(scene, camera);
}
animate();

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
