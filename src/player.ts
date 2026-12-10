import * as THREE from 'three';
export function createPlayer(scene: THREE.Scene) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.38,0.9,4,8), new THREE.MeshStandardMaterial({color:0x315b3d}));
  body.position.y=1.05; group.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.29,12,10), new THREE.MeshStandardMaterial({color:0xb9825a}));
  head.position.y=1.85; group.add(head);
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.34,0.34,0.12,12), new THREE.MeshStandardMaterial({color:0x6a4528}));
  hat.position.y=2.12; group.add(hat);
  scene.add(group);
  const position = new THREE.Vector3(0,0,8);
  group.position.copy(position);
  return { group, position };
}