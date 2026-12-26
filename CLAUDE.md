# Akadálypálya – szabályok és felépítés

Telefonon, egy ujjal játszható 3D akadálypálya-játék böngészőbe. A felhasználó nem hivatásos
fejlesztő: magyarul válaszolj, az új fogalmakat egy mondatban magyarázd el.

## Állapot
- [x] 1. lépés: szürke tesztpálya, teljes irányítás
- [ ] 2. lépés: irányítás hangolása telefonos visszajelzés alapján (még nem tesztelte a felhasználó,
  addig az irányításon ne változtass)
- [x] 3a. Tepui őserdő (`js/worlds/tepui.js`), telefonos visszajelzésre vár
- Tepui grafikai fázisok (csak a látvány változhat, irányítás, fizika, útvonal és ütközés nem):
  - [x] 1. sziklák, talaj, teljesítménytartalék, telefonos visszajelzésre vár
  - [ ] később, külön kérésre: hydraulic erosion, új ég, image based lighting, víz, fénysugarak; ezek mindhárom világra
    egyszerre készülnek, a `js/gfx/` közös moduljaiban
- [x] 3b. Lofoten-szigetek (`js/worlds/lofoten.js`), telefonos visszajelzésre vár
- [x] 3c. Óriás játszóház (`js/worlds/jatszohaz.js`), telefonos visszajelzésre vár
- [ ] 4. lépés: világválasztó, legjobb idők, memória-ellenőrzés

Külön fázisban jön, addig ne kerüljön bele: hydraulic erosion, Rayleigh scattering, image based
lighting és más haladó technika. A Netlifyt a felhasználó most nem használja: ne kösd össze, ne kérj
deploy preview-t.

## Kötelező szabályok
- Plain HTML/CSS/vanilla JS, ES modules. Nincs framework, npm, build step vagy CDN.
- Three.js 0.188.0 a `vendor/three/` mappában, importmappel. A `three.module.js` betölti a
  `three.core.js`-t, ezért mindig együtt kell frissíteni őket.
- Minden hangolható érték a `js/config.js`-ben van.
- A UI magyar, a gombok legalább 48 px-esek, a safe area figyelembevételével.
- Saját, eredeti karakter és látvány.
- Cél 60 fps, minimum 30. Pixel ratio max. 2, ismétlődő elem InstancedMesh. Világonként
  legfeljebb 300 ezer háromszög és 110 draw call az egész útvonalon, a legjobb minőségen.
- Minden útvonal relatív (`import.meta.url`), mert a játék GitHub Pagesen a `/jatek/` almappából fut.
- Az `assets/` textúrái együtt legfeljebb 4 MB (most 3,7 MB).
- Csak azt mondd késznek, amit böngészőben, telefonméretben kipróbáltál.

## Irányítás
| Gesztus | Hatás |
|---|---|
| Húzás oldalra | 15° fordulás 20 px után, majd 40 px-enként újabb 15° |
| Koppintás | ugrás felengedéskor vagy 120 ms után, amelyik előbb jön |
| Nyomva tartás | 350 ms-nál az ugrás repülésbe megy át, felengedésig vagy az energia végéig |

- Egy gesztus egy műveletet vált ki. Swipe-ból nem lehet ugrás vagy repülés, felengedéskor nincs
  második ugrás. Egyetlen kivétel: repülés közben ugyanaz az ujj fordíthat.
- Billentyűk: A/D fordulás, Space ugrás, Shift repülés, Esc vagy P szünet.

## Játékszabályok
- Teli sáv 5 mp repülés. Rajtnál 40%, egy tárgy +20%.
- Újrainduláskor az energia a checkpointnál mért érték, de legalább 40%. A checkpoint után
  felszedett tárgyak visszakerülnek. Az óra megy tovább.
- Minden kötelező repülős szakasz teljesíthető legyen 40%-ból és az odáig kötelezően útba eső
  tárgyakból. Mérve sík talajon: 40% kb. 36 m, 100% kb. 66 m, sima ugrás 5,6 m.
- A checkpointok kötelezőek és sorrendben számítanak, átrepülve is. Rövidítés csak közöttük lehet.
- Eséstől az újraindulásig legfeljebb 1 mp.

## Felépítés
- `js/main.js` játékciklus és állapotok (menu, loading, playing, respawning, paused, finished)
- `js/input.js` érintés és billentyűk → műveletek (`turn`, `jump`, `flyStart`, `flyEnd`)
- `js/player.js` mozgás, energia
- `js/figure.js` Csíri, a magmanó figura és animációi (csak látvány, az ütközési méret a configban van)
- `js/physics.js` 60 Hz-es ütközéskezelés: `box`, `ramp`, `cyl` testek és a terep
- `js/camera.js` követő kamera, falkerülés
- `js/world.js` pályalista (`WORLDS`), kapuk, tárgyak, mentés checkpointnál, felszabadítás
- `js/obstacles.js` akadályépítő: `box`, `ramp`, `cylinder`, `mover`, `spinner`, `deco`
- `js/quality.js` automatikus minőség: ha az fps 3 mp átlagában 40 alatti, egy szinttel lejjebb lép
- `js/gfx/` közös grafika, minden világ ezt használja, csak a beállításai térnek el. Új effekt ide kerüljön:
  - `light.js` (`Atmosphere`: nap, környezeti fény, köd, árnyék), `sky.js` ég
  - `materials.js` szikla, talaj, ösvény, hó; `surfaces.js` fa, festék, műanyag és más épített anyagok
    egyetlen rétegzett textúrából; `kit.js` tárgyépítő ehhez
  - `water.js` vízesés és tenger, `splash.js` csobbanás, `terrain.js` domborzat, `rock.js` sziklák
  - `plants.js`, `impostor.js` növények és LOD, `path.js` ösvény és jelzőfény, `gate.js` kapu
  - `geo.js`, `noise.js`, `textures.js` segédeszközök
- `js/ui.js`, `js/storage.js` magyar felület, legjobb idő
- `js/reach.js` ugrás, repülés és trambulin mérete a config értékeiből; az új pályák rései ebből jönnek
- `js/course.js` útvonalépítő: sorról sorra leírt darabok, ebből lesz az ütközés, a látvány és a `ROUTE`
- `js/worlds/*.js` egy fájl = egy pálya
- `js/worlds/tepui/` a tepuis pálya részei: `layout.js` (alaprajz, útvonal, akadályok helye, látvány
  nélkül), `look.js` (beállítások a közös grafikához), `props.js` (hidak, törzsek, fényvirágok, kapuk),
  `shots.js` (rögzített kameraállások)
- `js/worlds/lofoten/` ugyanígy, külön `settings.js` (színek, fény, tenger) és `look.js` (hegyek)
- `js/worlds/jatszohaz/` ugyanígy: `settings.js` (színek, ablakok, a napfény ablakmaszkja), `props.js`
  (játékok, bútorok, vonat, szoba)
- `assets/kozos/` több világ textúrái, `assets/<világ>/` a sajátjai. A `tools/texturak.py` készíti őket
  (numpy és pillow kell hozzá, csak a minták módosításakor kell futtatni)
- `tools/kepek.cjs` képek, teljesítmény és letöltés mérése, `tools/robot.cjs` végigjátszó robot,
  `docs/kepek/` a képek fázisonként és világonként

Irány: `yaw = 0` a -Z felé néz, a pozitív yaw balra fordít. Mértékegység: méter.

### Új pálya
Új fájl a `js/worlds/` mappában, `createWorld()` exporttal, és egy sor a `WORLDS` listában. A
`createWorld()` ezt adja vissza:
- `init({ root, obstacles, physics, renderer })` felépíti a pályát, és visszaadja a `start`, `checkpoints`,
  `goal`, `pickups`, `killY`, `colors` adatokat
- `update(dt)` saját mozgó látvány
- elhagyható: `preload()` letöltések a felépítés előtt (async)
- `dispose()` csak az, ami nincs a `root` alatt; a többit a `world.js` szabadítja fel
- `getHeightAt(x, z)` a terep magassága, vagy `-Infinity`, ahol nincs terep
- elhagyható: `render(view, camera, now)` képkockánkénti látvány, `setQuality(level)` a
  `CONFIG.quality.levels` egy eleme szerint

Az `init` további, elhagyható mezői: `fallDepth` (ennyivel a legutóbbi talaj alatt is esésnek
számít, a `killY` mellett vagy helyette), `toneMapping`, `exposure`, `shadows`, `cameraFar`, `ownLights`, `createGate`,
`pickup`, `vista` (ebbe az irányba fordul a kamera célba érés után), `vistaLift` (ennyivel néz feljebb).

### Tepui: mért értékek
- Robottal végigjátszva kb. 71 mp. A kötelező repülős rés 20 m, 40% energiából megvan.
- Az útvonalon legfeljebb 196 ezer háromszög és 100 draw call a legjobb minőségen, 167 ezer és 82 a
  leggyengébben (`node tools/kepek.cjs tepui meres`). Új elemnél mérd újra.
- Teljes letöltés 4,1 MB, ebből a Three.js 2,2 MB, a textúrák 1,7 MB (tömörítés nélkül számolva).
- A shaderek képpontonként drágábbak a korábbinál: valódi telefonon még nem mértük.

### Tepui: grafikai megoldások
- Sziklán és talajon a `color` attribútum maszk, nem szín. Szikla: R fény-árnyék, G moha, B nedvesség,
  `aWind` a homokos járófelület. Talaj: R sár, G kő, B moha, a maradék avar.
- A járható hegyek fala az út mellett legfeljebb 30 cm-rel lóghat ki az ütközési felületből (`rim`).
- `detail` (0..2) a `CONFIG.quality.levels`-ben: 2 minden részlet, 1 szemcse nélkül, 0 csak
  színtextúra egy vetítéssel.
- LOD: a `plants.js` `LOD` táblája adja a távolságokat. A növényeket darabonként válogatja a kamera
  helye szerint, a két alak pontonként tűnik át egymásba.
- A falaknak csak a kamera felőli íve rajzolódik ki (`cullWall`), az óriáshegyeknek nincs teteje.
- A `plant()` függvény véletlen sorozatát ne változtasd: a fatörzsek ütköző testei is ebből jönnek.
- Rajzolási sorrend: növény és figura, talaj, szikla, ég. Így a takart, drága részek kimaradnak.
- Az útvonalat a `layout.js` `ROUTE` pontjai adják: ehhez igazodik az ösvény és a növényzet is.

### Lofoten: mért értékek
- Robottal 67,5 mp, a rövidítéssel 64,1 mp. A fjord 22,4 m (`FLIGHT_GAP`), 40% energiából megvan.
- Legfeljebb 227 ezer háromszög és 85 draw call a legjobb minőségen, 164 ezer és 75 a leggyengébben.
- Teljes letöltés 4,4 MB, ebből a textúrák 2,0 MB.
- Rejtett rövidítés: a nyitott csónakházon át (`BOATHOUSE`), a kerülő móló helyett.
- A tenger y = 0. A csónakok teste csak le-föl mozog, a dülöngélésük látvány.
- A hegyek (`landHeight`) nem ütköznek, csak a szigetek teteje és az épített elemek.

### Játszóház: mért értékek
- Robottal 66,4 mp, a rövidítéssel 62,6 mp. A két polc közti rés 22,4 m (`FLIGHT_GAP`), 40%-ból megvan.
- Legfeljebb 270 ezer háromszög és 66 draw call a legjobb minőségen, 179 ezer és 52 a leggyengébben.
- Teljes letöltés 2,9 MB, ebből a textúrák 0,6 MB.
- Rejtett rövidítés: a könyvhíd kanyarja helyett le a lent lévő dobra, az átdob a túloldalra (`DRUM`).
- A padló (y = 0) „láva”: nincs ütköző teste, aki leesik, újraindul. A trambulinok ereje és a rések a
  `reach.js` `bounceFor` és `bounceLength` függvényeiből jönnek.
- A napfény csak az ablakokon át süt be: ezt nem árnyék, hanem a `sunMask` számolja.
- A labdamedence labdái csak látványok, a karakter elől kitérnek. A vonat kocsijai egy InstancedMesh.
- A játékok saját tervek: ne kerüljön bele létező márkára emlékeztető elem (például bütykös kocka).

## Futtatás
- `python3 -m http.server 8000` (Windowson `py -m http.server 8000`), majd http://localhost:8000.
  Fájlból megnyitva nem megy, mert az ES module-okhoz webszerver kell.
- Telefonon, azonos wifin: `http://A-GÉP-IP-CÍME:8000`.
- `?world=test` a szürke tesztpálya (a menüben csak így látszik).
- `?debug=1` fps, draw call, háromszögek, minőségi szint, utolsó gesztus, energiatöltő gomb, és a
  konzolból elérhető `window.game` (`game.step(n)` n fizikai lépést futtat kirajzolás nélkül).
- `?quality=0`..`3` rögzített minőség (0 a legszebb), ilyenkor nincs automatikus váltás.
- `?world=NEV&shot=1..6` rögzített kameraállás kijelzők nélkül, minden világhoz (`shots.js`).
  Minden grafikai fázis előtt és után készíts róluk képet. A számaikat ne változtasd.

## Ismert hiba
- Véletlenszerű vezetésnél a kamera a képkockák kb. 0,1%-ában falba kerül az 1. checkpointnál és a
  hegyoldal végén. Régebbi hiba, a grafikai fázisok nem érintették.
