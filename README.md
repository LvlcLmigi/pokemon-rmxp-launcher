# Fangame Shelf

A 3D display shelf and launcher for RPG Maker XP games made with Pokémon Essentials. Windows, 64-bit.

## What it does

- **Shelf:** every game gets a box made from its own title picture. Pick one up, turn it around, read the back.
- **Add games:** drop a `.zip`, `.rar` or `.7z` on the window and it is unpacked into your library folder. Folders you already have can be moved in or left where they are.
- **Pokédex:** silhouettes for unseen Pokémon, sprites and names for seen ones, a ball for caught ones, and a spoiler mode. Sprites are replaced here, and originals are kept.
- **Saves:** view, back up, restore, import, export, and edit names, money and happiness. A backup is made before each session and each edit.
- **Info lookup:** matches titles on Eevee Expo for a synopsis and pictures, or lets you open any page and take them from there.
- **Settings:** fonts (bundled, your own files, or installed ones), wall, box shape, library folder.

## Add it to Steam

Install it, then in Steam choose *Games > Add a Non-Steam Game to My Library* and tick Fangame Shelf. Settings shows the exact file if it is not listed.

## Limits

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

`src/lib` reads and changes game files, `src/main.js` is the only place that touches the system, and `src/ui` is the window. Personal data (library, backups, original sprites) lives in `%APPDATA%\Fangame Shelf`, outside the repository.

Unpacking uses [7-Zip](https://www.7-zip.org) (LGPL, with the unRAR restriction). Bundled fonts are under the SIL Open Font License. No game files are included. Pokémon belongs to its owners, and this project is not affiliated with them.
