// اتجاه البيت (أرباع دورة): 0 الواجهة +z، 1 +x، 2 -z، 3 -x
export const houseRot = { r: 0 };
const turn = (x: number, z: number, r: number): [number, number] =>
  r === 1 ? [z, -x] : r === 2 ? [-x, -z] : r === 3 ? [-z, x] : [x, z];
/** إزاحة من إحداثيات البيت المحلية إلى إحداثيات العالم */
export const houseToWorld = (x: number, z: number) => turn(x, z, houseRot.r);
/** إزاحة من إحداثيات العالم (نسبة لمركز البيت) إلى المحلية */
export const houseToLocal = (x: number, z: number) => turn(x, z, (4 - houseRot.r) % 4);
