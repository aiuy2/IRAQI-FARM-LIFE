import * as THREE from 'three';
type Crop = { mesh: THREE.Group; age: number };
export class FarmSystems {
  private crops: Crop[] = [];
  constructor(private scene: THREE.Scene, private world: unknown) {}
  plantNear(position: THREE.Vector3) {
    const x = Math.round(position.x/3)*3 + 3;
    const z = Math.round(position.z/3)*3;
    if (Math.abs(x)>38 || Math.abs(z)>38) return false;
    if (this.crops.some(c => c.mesh.position.distanceTo(new THREE.Vector3(x,0,z))<2.2)) return false;
    const group = new THREE.Group();
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.07,0.12,0.8,6), new THREE.MeshStandardMaterial({color:0x547b35}));
    stem.position.y=0.4; group.add(stem);
    const leaves = new THREE.Mesh(new THREE.SphereGeometry(0.55,8,6), new THREE.MeshStandardMaterial({color:0x3b873f}));
    leaves.position.y=0.9; group.add(leaves);
    group.position.set(x,0,z); this.scene.add(group); this.crops.push({mesh:group,age:0}); return true;
  }
  update(dt:number) {
    for (const crop of this.crops) {
      crop.age += dt;
      const scale = Math.min(1.8, 0.7 + crop.age*0.015);
      crop.mesh.scale.setScalar(scale);
    }
  }
}