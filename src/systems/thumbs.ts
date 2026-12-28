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

/** صورة الحظيرة من كدّام (مثل صور البوابة)، بمشهد وإضاءة خاصة حتى ما تتأثر بالليل أو الضباب */
export function snapshotModel(model: THREE.Object3D, lv: number): string | undefined {
  try {
    renderer ??= new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  } catch { return undefined; }
  renderer.setSize(256, 256);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xbfd3e0);
  const sun = new THREE.DirectionalLight(0xfff0d0, 2.2); sun.position.set(6, 14, 12);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: 0x6f9e48, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7a55, 1.8), sun, ground, model);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 300);
  camera.position.set(0, 7.5, 19.5 + 0.2 * Math.min(lv, 7));
  camera.lookAt(0, 1.6, 0);
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL('image/png');
  ground.geometry.dispose(); ground.material.dispose();
  return url;
}
