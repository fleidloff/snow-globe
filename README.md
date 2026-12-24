# Snow globe of your street

Type an address. The real buildings of that street rise in a snow globe on Christmas Eve.
Shake it, go inside, and send it to your family with a greeting on the brass plate.

## Run it on your computer

The site is plain files. There is no build step. ES modules need a web server:

    python3 -m http.server 8000

Then open http://localhost:8000/

Run the tests with `npm test` (Node 22 or later, nothing to install).

## Publish it

The workflow `.github/workflows/pages.yml` publishes the site to GitHub Pages at `/snow-globe/`.
It runs on each push to `main`. You can also start it by hand on the Actions page.
In the repository settings, Pages must use the source "GitHub Actions".
Only `index.html`, `style.css`, `icon.svg`, `preview.jpg`, `src`, `places` and `vendor` go online.
All paths are relative, except the link preview tags in `index.html`.

## The film for a shared link

A friend who opens a shared link sees a short film, about half a minute long:

1. A candle lights up, and the greeting is engraved on the brass plate.
2. The camera rises over the globe and goes in through the glass. North is at the top. The lights spread from the street of the visitor outward.
3. Up to five names appear one after the other: the own street, the best known landmark, a main road, a water.
4. The camera follows the own street. Over a lane that is too narrow it stays above the roofs.
5. It stops at the red door with the house number.
6. The last picture shows the house, and behind it the first of these that can be seen from there: a named landmark, water, a railway, a bend or crossing of a main road, a wood or park, the highest building, the street. The sleigh crosses the sky, or flies over the roofs where there is no free sky.

Without a street in the map, with a very short one, or in a lane so narrow that roofs hide it, the camera glides straight to the door. An invented cabin has no number and no street name.
Any touch ends the film at once. Above the town the visitor then sees the still globe, and later the tour, which goes to the door. Nearer to the ground the camera goes to the last picture. Reduced motion shows the plate and then the still globe with its names.
The whole way is planned before the film starts (`src/journey.js`), so the camera does not go through a house or a tree.
If the map does not answer, the plate stays and the page tries again after 9 seconds, and then less and less often, up to every two minutes. A hidden tab does not ask. It never shows another street instead.
The controls fade after five seconds without input. The map credits stay visible.

`preview.jpg` is the picture for link previews. It is the same for every address, because a server never sees the address.
The preview tags in `index.html` need full addresses. Change them if you publish the site somewhere else.

## Controls

| Action | Mouse or touch | Key |
| --- | --- | --- |
| Turn | drag | arrow left, arrow right |
| Look from above or below | drag up or down | arrow up, arrow down |
| Go inside | scroll, pinch, house button | `+`, `-`, Enter |
| Shake | fast drag left and right, shake button, shake the phone | `S` or space |
| Sound | speaker button | `M` |

If nobody touches it for nine seconds, the camera starts a tour. The sleigh comes back about every 35 seconds, on a way through the picture that the visitor sees. If the camera shows only a wall, it waits for the next view. Reduced motion turns the tour, the sleigh, the train, the walkers and the strong swirl off.

## The map

There is one winter map with two ways in.

- The map button in the address field opens a wide map. You can go anywhere on earth.
- The house button "Choose the house" opens the map close to the globe of now. Use it if the globe shows the wrong house.

Far out, a tap goes closer. Close up, a tap on a house chooses it, and a tap on free ground chooses that point.
"Show this house" builds the globe. Cancel and Escape change nothing.
With the keyboard, the arrows move the map below a cross (Shift moves faster), `+` and `-` zoom, and Enter chooses and confirms.
The address search stays usable. A found address moves the map there.

The address field also takes coordinates, for example `52.51628, 13.37770`, `52.51628° N, 13.37770° E` or `N 52° 30.976 E 13° 22.662`.
It also reads a position out of a map link or out of a text with other words.
The app recognises these forms and does not send them to the search service:

- two numbers with at least two decimals, with a dot or a comma, whatever stands between them
- one number with a dot and at least three decimals
- degrees, or degrees with minutes and seconds, with a compass letter or word
- links, `geo:` addresses and plus codes

If it cannot read a position from such a text, for example from a short link, it asks for both numbers.
While you type, a text that can still become a position gets no suggestions. Enter then searches for it if it is an address, such as `Hauptstr. 12,10115 Berlin`.
Other ways to write a position can exist that the app does not recognise.

A place without houses gets one invented cabin, on a clearing or on a small island. The page says so.
If the download fails, the page says that the map does not answer. It does not invent a cabin then.

## The brass plate

The word before the year follows the country of the place, not the language of the browser: `Weihnachten` in Germany, Austria and Liechtenstein, `Noël` in France, and so on (`src/country.js`). Every other country has `Christmas Eve`.
The country comes from the address search and is in the link. For a point on the map, or a link without a country, the page finds it with the borders in `places/countries.json`.
The street, the town and the greeting can be any text, or empty. The year is in the link, so an old link keeps its year.
"Choose the house" moves the globe to the right house, and all text stays.
A point from the wide map and a new address bring their own street and town. The greeting stays. Text that you wrote yourself stays too, if you come from the map.
The link remembers which lines you wrote.
The text never changes the building.

## Scale

The globe shows 220 m around the address, and 300 m where there are fewer than 25 houses or fewer than two named streets.
Up to 45 m the scale is true. Then it falls, and after 105 m it stays the same up to the edge (`src/warp.js`).
Houses far from the door have walls, a roof and lit windows. A globe has at most 450 houses, and the smallest far ones go first.
Streets glow by their class. Paths, driveways and rails do not glow.

## Names, landmarks and the train

Signs inside the globe name streets, waters and landmarks. Outside, up to three labels stand over the still globe: the own street, the best known landmark, and a main road or a water.
If no known landmark is inside the globe, a signpost shows one outside it, up to 1.5 km away, with its distance and direction.
All names come from the map. Ferry lines, cable cars and tunnels are not streets, so they have no sign.
Churches, mosques, synagogues, temples, schools, town halls, stations and some other landmarks have their own form. A church tower stands only on a house that the map calls a church.
The number at the door is the one that you searched for. Without one it comes from the map.
A train runs only where the map has a railway.

## Data

- Address search: [Photon](https://photon.komoot.io). Only the text you type is sent.
- Buildings, roads, water and trees: [OpenFreeMap](https://openfreemap.org) tiles in the [OpenMapTiles](https://www.openmaptiles.org) schema.
- Borders of the countries: OpenStreetMap, made smaller to about 60 m at the German border, 600 m in the rest of Europe and 6 km overseas. `node tools/make-countries.mjs` loads them again.
- All map data: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, ODbL.

Neither service gives a guarantee. Six ready-made places in `places/` work without both.
`node tools/make-places.mjs` loads them again from the live data. The list is in `src/places.js`.

What the map does not know is invented, but always the same for the same address: roofs, colours, windows, small trees, cars and people.
The tile schema writes a height of 5 m when it knows none, so 5 m counts as unknown and the height comes from the footprint.

## Privacy

The address and the greeting are in the part of the link after `#`. A browser does not send this part to a server.
The address search sends the typed text to Photon. Each opened globe loads the map tiles that cover the 320 m around the address from OpenFreeMap. The ready-made places need no tiles.
If the address has no town name, for example a point from the map, the page also loads the tiles for 5 km around it, to find the name of the town.
The map loads the tiles you look at. OpenFreeMap can see from the tiles which area you look at, but not the address itself.

## Third-party code

In `vendor/`, each with its licence: three.js (MIT), pbf and @mapbox/vector-tile (BSD-3-Clause), @mapbox/point-geometry (ISC), EB Garamond (OFL 1.1).
Two import lines are changed to relative paths, in `vendor/three/BufferGeometryUtils.js` and `vendor/vector-tile/index.js`.

The carols in the music box are old and in the public domain. The sound is made in the browser. There are no audio files.
