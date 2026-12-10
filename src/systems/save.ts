export type SaveData = {
  money: number;
  waterLitres: number;
  player: [number,number,number];
  houseBuilt: boolean;
};
const KEY = 'iraqi-farm-life-save-v1';
export function saveGame(data: SaveData) {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* device storage unavailable */ }
}
export function loadGame(): Partial<SaveData> {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<SaveData>; }
  catch { return {}; }
}