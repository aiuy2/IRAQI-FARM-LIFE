import * as THREE from 'three';

let renderer: THREE.WebGLRenderer | null = null;

/** يصور جزء من المشهد كصورة مصغرة؛ only = اعرض هاي المجسمات بس (مع الإضاءة) */
export function snapshot(scene: THREE.Scene, from: THREE.Vector3, to: THREE.Vector3, only?: THREE.Object3D[]): string | undefined {
  try {
    renderer ??= new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  } catch { return undefined; }   // جهاز ضعيف: تبقى الأيقونة العادية
  renderer.setSize(256, 256);
  const hidden: THREE.Object3D[] = [];
  scene.traverse(o => {
    const sprite = (o as THREE.Sprite).isSprite;
    const other = !!only && o.parent === scene && !(o as THREE.Light).isLight && !only.includes(o);
    if (o.visible && (sprite || other)) { o.visible = false; hidden.push(o); }
  });
  const bg = scene.background, fog = scene.fog;
  if (only) scene.background = null;
  scene.fog = null;
  const light = new THREE.AmbientLight(0xffffff, 0.7); scene.add(light);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 200);
  camera.position.copy(from); camera.lookAt(to);
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL('image/png');
  scene.remove(light); scene.background = bg; scene.fog = fog;
  for (const o of hidden) o.visible = true;
  return url;
}
