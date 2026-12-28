# Fangame Shelf

A 3D game room and launcher for RPG Maker XP games made with Pokémon Essentials. Windows, 64-bit.

## What it does

- **Shelf:** a room with bookcases. Every game gets a wide cartridge box made from its own title picture. Pick one up, turn it around, read the back.
- **Play:** the box opens, the cartridge goes into a handheld, and the real game runs in the handheld's screen.
- **Add games:** drop a `.zip`, `.rar` or `.7z` on the window and it is unpacked into your library folder. Folders you already have can be moved in or left where they are.
- **Pokédex:** silhouettes for unseen Pokémon, sprites and names for seen ones, a ball for caught ones, and a spoiler mode. Sprites are replaced here, and originals are kept. EBDX sprite folders are read too.
- **Fusion lab:** for Pokémon Infinite Fusion, pick a head and a body to see the fusion with its drawings, types, stats and abilities, and add a drawing of your own.
- **Trading:** swap Pokémon between the saves of two games, if both games have the species. Trade evolutions happen, and both saves are backed up first.
- **Saves:** view, back up, restore, import, export, and edit names, money and happiness. A backup is made before each session and each edit.
- **Info lookup:** matches titles on Eevee Expo for a synopsis and pictures, or lets you open any page and take them from there.
- **Settings:** fonts (bundled, your own files, or installed ones), room colours, graphics quality, where games play, library folder.

## Add it to Steam

Install it, then in Steam choose *Games > Add a Non-Steam Game to My Library* and tick Fangame Shelf. Settings shows the exact file if it is not listed.

## Limits

- A game that switches to full screen by itself plays there instead of in the handheld. A game with one fixed window size keeps it, and the handheld fits round it.
- Traded Pokémon lose moves and held items that the other game does not have. You are told before the trade.
- Shadow Pokémon, and forms the other game does not have, cannot be traded.
- Games packed into `Game.rgssad` can be viewed, but their sprites cannot be replaced.
- Games that changed how Essentials stores saves or species may show less, or nothing, in Saves and the Pokédex.

## Work on it

```
npm install
npm start        # run it
npm test         # needs Ruby: saves are checked against the real thing
npm run dist     # Windows installer in dist/
npm run smoke    # drives the built app on Windows
```

Every push builds the installer and runs both sets of checks on Windows. The installer is attached to the run under *Actions*.

`src/lib` reads and changes game files, `src/main.js` is the only place that touches the system, `src/room` is the 3D room (bundled into `src/ui/room.js` by `npm run build`), and `src/ui` is the window. Personal data (library, backups, original sprites) lives in `%APPDATA%\Fangame Shelf`, outside the repository.

The room is drawn with [three.js](https://threejs.org) and Windows calls go through [Koffi](https://koffi.dev) (both MIT). Unpacking uses [7-Zip](https://www.7-zip.org) (LGPL, with the unRAR restriction). Bundled fonts are under the SIL Open Font License. No game files are included. Pokémon belongs to its owners, and this project is not affiliated with them.
