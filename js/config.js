// Minden hangolható érték itt van. Távolság: méter, idő: másodperc,
// kivéve ahol a név végén Ms (ezredmásodperc) vagy Px (képpont) áll.
export const CONFIG = {
  input: {
    turnStepDeg: 15,        // ennyit fordul egy lépés
    swipeFirstPx: 20,       // az első fordulás ennyi vízszintes húzás után jön
    swipeStepPx: 40,        // minden további fordulás ennyi húzás után
    moveTolerancePx: 10,    // e fölötti elmozdulásnál az érintés már swipe
    jumpHoldMs: 120,        // ennyi mozdulatlan érintés után felengedés nélkül is ugrik
    flyHoldMs: 350,         // ennyi mozdulatlan érintés után az ugrás repülésbe vált
    keyTurnRepeatMs: 110,   // A/D nyomva tartásakor ilyen sűrűn fordul
  },

  player: {
    radius: 0.35,
    height: 1.5,
    runSpeed: 8,
    flySpeed: 10,
    turnRate: 14,           // fordulás simítása (nagyobb = azonnalibb)
    groundGrip: 16,         // milyen gyorsan veszi fel az új irányt a talajon
    airGrip: 9,             // ugyanez a levegőben
    slipperyGrip: 1.8,      // ugyanez csúszós felületen
    jumpSpeed: 10.5,        // kb. 2 m magas, 5,5 m hosszú ugrás
    coyoteTime: 0.1,        // a perem elhagyása után még ennyi ideig ugorhat
    jumpBuffer: 0.14,       // földet érés előtt ennyivel korábbi ugrás is számít
  },

  flight: {
    maxSeconds: 5,          // teli sávval ennyi ideig repül
    height: 4,              // ennyivel emelkedik a legutóbbi talaj fölé
    climbSpeed: 5,
    response: 8,            // a függőleges sebesség simítása
    glideFallSpeed: 3,      // ereszkedés sebessége repülés után
    glideMaxDrop: 1,        // ennyivel a legutóbbi talaj alatt véget ér a siklás
  },

  energy: {                 // 1 = teli sáv
    start: 0.4,
    respawnMin: 0.4,
    pickup: 0.2,
  },

  physics: {
    step: 1 / 60,
    maxFrameTime: 0.1,      // ennél hosszabb kihagyást nem pótol a szimuláció
    gravity: 28,
    fallGravityScale: 1.25, // esés közben erősebb gravitáció
    maxFallSpeed: 25,
    stepHeight: 0.35,       // ekkora peremre magától fellép
    snapDown: 0.3,          // lejtőn ennyire tapad a talajhoz
  },

  camera: {
    distance: 6.5,
    height: 3.4,
    lookAhead: 4,
    lookHeight: 1.1,
    yawRate: 6,             // milyen gyorsan követi a fordulást
    heightRate: 7,
    returnRate: 3,          // fal után ilyen gyorsan távolodik vissza
    wallMargin: 0.3,
    minDistance: 0.12,      // a teljes távolság aránya, ennél közelebb nem jön
    fov: 60,
    minHorizontalFov: 44,   // álló telefonon ehhez igazítja a látószöget
    maxFov: 78,
  },

  game: {
    respawnTime: 0.4,       // eséstől az újraindulásig
    pickupRadius: 1.3,
    maxPixelRatio: 2,
  },

  quality: {                // automatikus minőségcsökkentés
    minFps: 40,             // ez alatt lép egy szinttel lejjebb
    window: 3,              // ennyi másodperc átlagát nézi
    warmup: 1.5,            // indulás után ennyit nem mér
    levels: [               // density: növényzet aránya, shadowSize: 0 = nincs árnyék, detail: szikla és talaj részletessége (0..2)
      { density: 1, shadowSize: 1024, treeShadows: true, pixelRatio: 2, detail: 2 },
      { density: 0.65, shadowSize: 1024, treeShadows: false, pixelRatio: 1.5, detail: 1 },
      { density: 0.4, shadowSize: 512, treeShadows: false, pixelRatio: 1.2, detail: 0 },
      { density: 0.2, shadowSize: 0, treeShadows: false, pixelRatio: 0.9, detail: 0 },
    ],
  },
};
