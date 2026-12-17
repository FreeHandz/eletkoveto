# Életkövető – webapp (PWA)

Saját használatra készült, offline életkövető: esti check-in, szokások, edzéskövető, projektek és teendők, érzetnapló, dohányzás és alkohol követése (Mentes), figyelt tünetek és események (pl. köhögés, reflux, sóvárgás) okainak keresése, valamint statisztikák az összefüggésekkel.

A natív iOS-app helyett **webappként** épült: a Safariból a kezdőképernyőre tehető, és ott önálló appként, teljes képernyőn fut. Nem kell hozzá Mac, Xcode vagy Apple fejlesztői fiók.

## Telepítés iPhone-ra

A webappot egyszer HTTPS-en kell elérhetővé tenni; utána a telefon gyorsítótárazza, és internet nélkül is működik.

1. Tedd fel a mappa tartalmát egy statikus tárhelyre HTTPS-sel (pl. GitHub Pages, Netlify vagy Cloudflare Pages). A `tests/` és `tools/` mappára ott nincs szükség.
2. Nyisd meg a címet az iPhone **Safari** böngészőjében.
3. Koppints a Megosztás gombra, majd a **Főképernyőhöz adás** pontra.
4. Indítsd az appot a kezdőképernyő ikonjáról. Az első indítás után offline is működik.

Az adatok a telefonon, a webapp saját tárhelyén (IndexedDB) vannak. A tárhelyen futó oldal csak a program fájljait szolgálja ki, adatot nem kap és nem küld.

**Fontos:** a kezdőképernyőre tett webapp és a Safari-lap külön tárhelyet használ. Mindig a kezdőképernyő ikonjáról indítsd, és a Beállításokban készíts rendszeresen exportot.

## Fejlesztés

Külső csomag nincs, csak Node.js kell (a teszthez és a helyi szerverhez).

```powershell
npm run serve     # http://localhost:5173
npm test          # unit tesztek (node:test)
node tools/make-icons.mjs   # ikonok újragenerálása
```

### Szerkezet

| Hely | Tartalom |
| --- | --- |
| `js/calc.js` | Tiszta számítási logika: sorozatok, teljesítési arány, PR (Epley-féle 1RM), Pearson-féle r, felismert összefüggések, mentes időszakok. Unit tesztekkel lefedve. |
| `js/store.js` | Állapot, IndexedDB-mentés minden módosítás után, alapadatok, saját média külön kulcson |
| `js/data.js` | Lekérdezések és műveletek, a statisztika napi változói |
| `js/ui.js`, `js/charts.js`, `js/musclemap.js` | Felületi elemek, SVG-grafikonok, izomtérkép |
| `js/views/` | Képernyők modulonként |
| `js/sample.js` | 60 napnyi mintaadat (Beállítások › Fejlesztői) |
| `tests/` | Unit tesztek |
| `sw.js`, `manifest.webmanifest` | Offline működés és telepíthetőség |

## Eltérések a natív specifikációtól

A webes platform miatt ezek a pontok másképp működnek, mint a SPEC-ben:

| Specifikáció | Webappban |
| --- | --- |
| Apple Egészség (Garmin) alvásadat előtöltése | Nem elérhető: a webapp nem fér hozzá a HealthKithez. A check-inben az alvás, a lefekvés és az ébredés kézzel adható meg; a lefekvésből és az ébredésből az alvásidő magától kiszámolódik. |
| Esti és szokás-emlékeztető helyi értesítéssel | iOS-en a webapp szerver nélkül nem tud időzített értesítést küldeni. Helyette az időpont után a Ma képernyő kiemeli a kitöltetlen check-int és a még nem teljesített szokást. |
| Pihenőidő lejárta: rezgés és háttér-értesítés | Az iPhone Safari nem támogatja a rezgést webappban. Lejáratkor hangjelzés és felirat jelzi; a képernyő az edzés alatt ébren marad (Wake Lock). |
| Haptikus visszajelzés pipáláskor | Androidon működik, iPhone-on a böngésző nem engedi. |
| SF Symbols ikonok | Emoji ikonok. |
| String Catalog | A szövegek magyarul, közvetlenül a kódban. |
| Húzásos átrendezés (szokások) | ▲/▼ gombokkal a „Sorrend” módban. A teendők a specifikáció szerint prioritás és határidő szerint rendeződnek. |
| Beépített mozdulatábra-képkészlet | Nincs beépítve, mert a licencet előbb ellenőrizni kell. Saját kép vagy videó tölthető fel gyakorlatonként; az izomtérképet az app rajzolja. |

Minden más a specifikáció szerint működik: egy naphoz egy check-in, napszakos szokáslista, „sosem kétszer egymás után” jelzés, automatikus Edzés és Rendszeres alvás szokás kézi felülírással, félbehagyott edzés folytatása újraindítás után, PR-jelzés, futás tempóval, testmérés, projektek és teendők nézetekkel, ismétlődés, alfeladatok és húzásos műveletek, érzetnapló szűréssel, Mentes számlálók mérföldkövekkel, statisztika azonos és következő napi összefüggésekkel (legalább 14 közös nap, |r| ≥ 0,3), JSON- és CSV-export, valamint visszaállítás.
