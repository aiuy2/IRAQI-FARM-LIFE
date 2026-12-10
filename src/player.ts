import * as THREE from 'three';

export function createPlayer(scene: THREE.Scene) {
  const group = new THREE.Group();
  const cloth = new THREE.MeshStandardMaterial({ color: 0xe8e2d0, roughness: 1 });   // دشداشة
  const skin = new THREE.MeshStandardMaterial({ color: 0xb9825a, roughness: 1 });
  const vest = new THREE.MeshStandardMaterial({ color: 0x315b3d, roughness: 1 });
  const hatMat = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 1 });   // يشماغ

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.38, 0.9, 4, 8), cloth);
  body.position.y = 1.05; group.add(body);
  const jacket = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.5, 10), vest);
  jacket.position.y = 1.3; group.add(jacket);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.29, 12, 10), skin);
  head.position.y = 1.85; group.add(head);
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.35, 0.2, 12), hatMat);
  hat.position.y = 2.08; group.add(hat);

  const limb = (r: number, h: number, mat: THREE.Material, x: number, y: number) => {
    const pivot = new THREE.Group(); pivot.position.set(x, y, 0);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 6), mat);
    m.position.y = -h / 2; pivot.add(m); group.add(pivot); return pivot;
  };
  const legL = limb(0.12, 0.75, vest, -0.18, 0.75);
  const legR = limb(0.12, 0.75, vest, 0.18, 0.75);
  const armL = limb(0.09, 0.7, skin, -0.5, 1.6);
  const armR = limb(0.09, 0.7, skin, 0.5, 1.6);

  scene.add(group);
  const position = new THREE.Vector3(0, 0, 8);
  const facing = new THREE.Vector3(0, 0, -1);
  group.position.copy(position);
  let phase = 0;

  return {
    group, position, facing,
    animate(dt: number, moving: boolean) {
      phase += moving ? dt * 9 : 0;
      const s = moving ? Math.sin(phase) * 0.7 : 0;
      legL.rotation.x = s; legR.rotation.x = -s;
      armL.rotation.x = -s; armR.rotation.x = s;
      body.position.y = 1.05 + (moving ? Math.abs(Math.sin(phase)) * 0.04 : 0);
    }
  };
}
