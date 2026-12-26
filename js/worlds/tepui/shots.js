// Rögzített kameraállások a grafikai fázisok összehasonlításához: ?shot=1..6
// A számokat ne változtasd, különben a régi és az új képek nem vethetők össze.
// A nézet ugyanaz, mint játék közben: a figura mögül, 6,5 m távolságból.
const shot = (name, x, y, z, yawDeg) => {
  const yaw = yawDeg * Math.PI / 180, sin = Math.sin(yaw), cos = Math.cos(yaw);
  return {
    name,
    player: { x, y, z, yaw },
    eye: [x + sin * 6.5, y + 3.4, z + cos * 6.5],
    look: [x - sin * 4, y + 1.1, z - cos * 4],
  };
};

export const SHOTS = [
  shot('rajt', 0, 0, 0, -15),
  shot('dzsungel', 8, 0, -37, 4),
  shot('sziklaparkany', -4.6, 6.4, -150, 4),
  shot('indahid', -90, 20.3, -174, 90),
  shot('hegyteto', -138, 24.5, -177, 38),
  shot('cel', 5, 29.5, -259, -45),
];
export const SHOT_TIME = 20000; // ms: ennél a pillanatnál áll a víz és a szél
