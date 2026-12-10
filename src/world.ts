import * as THREE from 'three';

function material(color: number) { return new THREE.MeshStandardMaterial({ color, roughness: 1 }); }
function box(w:number,h:number,d:number,color:number,x:number,y:number,z:number) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w,h,d), material(color));
  mesh.position.set(x,y,z); return mesh;
}
export function createWorld(scene: THREE.Scene) {
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(100,100), material(0x9a875d));
  ground.rotation.x = -Math.PI/2; ground.position.y = -0.08; scene.add(ground);
  const boundaryMat = material(0x725333);
  for (let i=0;i<4;i++) {
    const fence = new THREE.Mesh(new THREE.BoxGeometry(i%2===0?90:0.25,1.1,i%2===0?0.25:90), boundaryMat);
    fence.position.set(0,0.5,0); scene.add(fence);
  }
  // Simple irrigation rows and a dirt track
  for (let z=-35;z<=35;z+=10) {
    const row = new THREE.Mesh(new THREE.BoxGeometry(78,0.025,0.12), material(0x6e6844));
    row.position.set(0,0.01,z); scene.add(row);
  }
  const track = new THREE.Mesh(new THREE.PlaneGeometry(5,90), material(0xb9a27a));
  track.rotation.x=-Math.PI/2; track.position.set(0,0.015,0); scene.add(track);
  // Well and water tank
  const well = new THREE.Mesh(new THREE.CylinderGeometry(1.1,1.2,1.1,16), material(0x8b8d8b));
  well.position.set(-12,0.55,-12); scene.add(well);
  const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.8,0.8,0.08,16), material(0x172d36));
  hole.position.set(-12,1.12,-12); scene.add(hole);
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.5,1.5,2.7,20), material(0x254d72));
  tank.position.set(-8,1.35,-12); scene.add(tank);
  const tankTop = new THREE.Mesh(new THREE.CylinderGeometry(1.5,1.5,0.12,20), material(0x1b354f));
  tankTop.position.set(-8,2.73,-12); scene.add(tankTop);
  // Placeholder palm grove, stylized but generated entirely from code
  for (let i=0;i<12;i++) {
    const x=-30+(i%4)*9, z=-28+Math.floor(i/4)*13;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28,0.48,5.5,8), material(0x79502d));
    trunk.position.set(x,2.75,z); scene.add(trunk);
    for(let j=0;j<7;j++) {
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.38,5.5,5), material(0x28613a));
      leaf.position.set(x+Math.cos(j*Math.PI/3.5)*1.6,5.1,z+Math.sin(j*Math.PI/3.5)*1.6);
      leaf.rotation.z=Math.PI/2.7; leaf.rotation.y=j*Math.PI/3.5; scene.add(leaf);
    }
  }
  // Small starter farmhouse shell
  const house = new THREE.Group();
  house.add(box(8,3.1,6,0xc9b18a,0,1.55,0));
  house.add(box(8.5,0.35,6.5,0x8b765e,0,3.25,0));
  house.position.set(17,0,-19); scene.add(house);
  house.visible = false;
  return {
    houseBuilt: false,
    buildHouse() { house.visible = true; this.houseBuilt = true; }
  };
}