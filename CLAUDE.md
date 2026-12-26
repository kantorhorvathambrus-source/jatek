# Akadálypálya – szabályok és felépítés

Telefonon, egy ujjal játszható 3D akadálypálya-játék böngészőbe. A felhasználó nem hivatásos
fejlesztő: magyarul válaszolj, az új fogalmakat egy mondatban magyarázd el.

## Állapot
- [x] 1. lépés: szürke tesztpálya, teljes irányítás
- [ ] 2. lépés: irányítás hangolása telefonos visszajelzés alapján (még nem tesztelte a felhasználó,
  addig az irányításon ne változtass)
- [x] 3a. Tepui őserdő (`js/worlds/tepui.js`), telefonos visszajelzésre vár
- [ ] 3b. Lofoten-szerű szigetek, 3c. óriás játszóház: csak külön kérésre szabad elkezdeni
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
- Cél 60 fps, minimum 30. Pixel ratio max. 2, 150 draw call alatt, ismétlődő elem InstancedMesh.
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
- `js/gfx/` közös grafikai eszközök: zaj, geometria-összevonás, kódból generált textúrák
- `js/ui.js`, `js/storage.js` magyar felület, legjobb idő
- `js/worlds/*.js` egy fájl = egy pálya
- `js/worlds/tepui/` a tepuis pálya részei: `layout.js` (alaprajz, útvonal, akadályok helye, látvány
  nélkül), `rock.js` (falak, tetők, sziklalapok), `plants.js` (növényfajok), `water.js` (vízesés,
  köd, pára), `sky.js` (ég, napirány), `props.js` (hidak, törzsek, ösvény, fényvirágok, kapuk)

Irány: `yaw = 0` a -Z felé néz, a pozitív yaw balra fordít. Mértékegység: méter.

### Új pálya
Új fájl a `js/worlds/` mappában, `createWorld()` exporttal, és egy sor a `WORLDS` listában. A
`createWorld()` ezt adja vissza:
- `init({ root, obstacles, physics })` felépíti a pályát, és visszaadja a `start`, `checkpoints`,
  `goal`, `pickups`, `killY`, `colors` adatokat
- `update(dt)` saját mozgó látvány
- `dispose()` csak az, ami nincs a `root` alatt; a többit a `world.js` szabadítja fel
- `getHeightAt(x, z)` a terep magassága, vagy `-Infinity`, ahol nincs terep
- elhagyható: `render(view, camera, now)` képkockánkénti látvány, `setQuality(level)` a
  `CONFIG.quality.levels` egy eleme szerint

Az `init` további, elhagyható mezői: `fallDepth` (a `killY` helyett: ennyivel a legutóbbi talaj alatt
számít esésnek), `toneMapping`, `exposure`, `shadows`, `cameraFar`, `ownLights`, `createGate`,
`pickup`, `vista` (ebbe az irányba fordul a kamera célba érés után).

### Tepui: mért értékek
- Robottal végigjátszva kb. 71 mp. A kötelező repülős rés 20 m, 40% energiából megvan.
- A teljes útvonalon legfeljebb 140 draw call és kb. 515 ezer háromszög a legjobb minőségen,
  kb. 250 ezer a leggyengébben. Új elemnél ezt mérd újra, a keret 150 draw call.
- Az útvonalat a `layout.js` `ROUTE` pontjai adják: ehhez igazodik az ösvény és a növényzet is.

## Futtatás
- `python3 -m http.server 8000` (Windowson `py -m http.server 8000`), majd http://localhost:8000.
  Fájlból megnyitva nem megy, mert az ES module-okhoz webszerver kell.
- Telefonon, azonos wifin: `http://A-GÉP-IP-CÍME:8000`.
- `?world=test` a szürke tesztpálya (a menüben csak így látszik).
- `?debug=1` fps, draw call, háromszögek, minőségi szint, utolsó gesztus, energiatöltő gomb, és a
  konzolból elérhető `window.game` (`game.step(n)` n fizikai lépést futtat kirajzolás nélkül).
- `?quality=0`..`3` rögzített minőség (0 a legszebb), ilyenkor nincs automatikus váltás.
