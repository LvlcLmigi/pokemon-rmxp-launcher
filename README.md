# Pokemon Essentials Launcher

A 3D game room and launcher for RPG Maker XP games made with Pokémon Essentials, and for Pokémon ROMs you already have. Windows, 64-bit.

## What it does

- **Shelf:** a bookcase in a room. It holds up to 72 games: boxes start large, and shrink as the shelves fill up. Every game gets a wide cartridge box made from its own title picture. Pick one up, turn it around, read the back.
- **Play:** the box opens, the cartridge goes into a handheld, and the real game runs in the handheld's screen.
- **ROMs:** add your own ROM files and play them on the handheld. Each system has its own cartridge or disc, and saves, backups, quick saves, speed-up and your own key setup work for all of the built-in ones.
- **Your handheld:** seven shapes, ready-made skins, colors, patterns, finishes, your own picture, and a name or logo. The controls are built from parts: one to six buttons with their own colors and labels, D-pads and sticks in the style of different consoles, and where they sit. Sticks and extra buttons on the model are for looks; the keyboard plays the game.
- **Your trainer:** click Sol’s portrait beside the title or open Room → Customize trainer. Pick from eight outfits, from the trail jacket to a hoodie, a knit sweater or pajamas; each one remembers its own colors. Set hair length, expression and accessories too. The look is saved locally and survives a room reset. You can hide the portrait and reopen the editor through Room. [Model credits](src/room/SOL.md)
- **Your room:** wallpaper, colors, rug, string lights, the view outside the window, and a day and night that follow your clock, run at their own speed, or stay put.
- **Badge box:** every game has its own set of badges, earned from what its save says: gym badges, places reached, Pokémon caught and more. ROMs whose saves can be read have them too, the rest have badges for time played.
- **Full screen:** the game fills the screen, and the buttons fade away until you point at them. F11 or Escape goes back.
- **Add games:** drop a `.zip`, `.rar` or `.7z` on the window and it is unpacked into your library folder. Folders you already have can be moved in or left where they are.
- **Pokédex:** silhouettes for unseen Pokémon, sprites and names for seen ones, a ball for caught ones, and a spoiler mode. Sprites are replaced here, and originals are kept. EBDX sprite folders are read too, sprites are found under other folder and file names, and long sheets of frames are played as animations.
- **Fusion lab:** for Pokémon Infinite Fusion, pick a head and a body to see the fusion with its drawings, types, stats and abilities, and add a drawing of your own.
- **Trading:** swap Pokémon between the saves of two games, if both games have the species. Trade evolutions happen, and both saves are backed up first.
- **Online trading:** open a trade room and send its code, or add friends by code. Each player picks a game, a save and a Pokémon, both games are checked, and both agree before anything is written.
- **Saves:** view, back up, restore, import, export, and edit names, money and happiness. A backup is made before each session and each edit.
- **Game list:** new games are matched against a list of known games, by title, folder and file names. If there is doubt you are asked "Is this your game?", and then a synopsis and pictures come from that game's own page. For anything not on the list, open any page and take them from there.
- **Settings:** fonts (bundled, your own files, or installed ones), graphics quality, where games play, library folder.

## Systems

| ROMs | Plays | File types |
| --- | --- | --- |
| Game Boy, Game Boy Color | built in (Gambatte) | `.gb` `.gbc` |
| Game Boy Advance | built in (mGBA) | `.gba` |
| Nintendo DS | built in (melonDS), both screens, touch with the mouse | `.nds` |
| Nintendo 64 | built in (Mupen64Plus-Next, or ParaLLEl N64 for games that look wrong) | `.n64` `.z64` `.v64` |
| Nintendo 3DS | in [Azahar](https://azahar-emu.org/), installed by you | `.3ds` `.cci` `.cxi` `.3dsx` |
| GameCube, Wii | in [Dolphin](https://dolphin-emu.org/), installed by you | `.iso` `.gcm` `.rvz` `.gcz` `.ciso` `.wbfs` |

No ROMs are included, and the launcher does not download any. Save editing is for RPG Maker games only.

### Pokédex and trading for ROMs

The official Game Boy, Game Boy Color, Game Boy Advance, DS and 3DS games have a Pokédex, badges and trading, from Red up to Ultra Moon. They trade with each other and with RPG Maker games, on the link cable or online.

- The game needs a save made inside the game, not only a quick save. 3DS saves are the ones Azahar keeps.
- A Pokémon only goes where it exists. Moves and items the other game doesn't have stay behind, and you are told before you trade.
- Trading works on the save itself, after a backup of it. A quick save from before the trade is set aside, because loading it would undo half of the trade.
- ROM hacks are left alone: they store their Pokémon in ways of their own. Nintendo 64, GameCube and Wii saves are not read.
- Pokémon pictures come from the [PokeAPI sprites](https://github.com/PokeAPI/sprites) the first time you see them, and are then kept on your computer. This needs the online lookup setting.

## The game list

`catalogue/` holds names and web addresses, nothing else. `known.json` is written by hand, and `expo.json` is read from Eevee Expo's lists once a week by a job on GitHub. The launcher fetches the newest list from this repository about once a week, so it grows without a new version. To add a game, add a line to `known.json`: `t` is its title, `a` its other names, and `u` its page. With "Look up new games online" turned off in Settings, nothing is fetched.

## Add it to Steam

Install it, then in Steam choose *Games > Add a Non-Steam Game to My Library* and tick Pokemon Essentials Launcher. Settings shows the exact file if it is not listed.

## Online trading and privacy

There is no server of our own. Players find each other through free public meeting points (Nostr relays, using [Trystero](https://github.com/dmotz/trystero)), then their computers talk directly.

- The relays and the address-lookup (STUN) servers of Google and Cloudflare can see your IP address. The relays carry only encrypted introductions, not your trades.
- The other player's computer sees your IP address, the name you chose, your friend code, the title of the game you picked and the Pokémon you offer. Nothing else from your save is sent.
- The launcher connects only while the online screen is open, unless you turn on "Let friends reach me while the launcher is open".
- Some strict networks and VPNs block direct connections. There is no relay for that case yet.
- What arrives is checked and rebuilt by your own launcher. It can't tell whether the other player edited their Pokémon.
- If the line drops at the last moment, one side waits. Meet the same player again and the trade finishes, or is called off, on both sides.

## Limits

- RPG Maker games with one fixed window size stay that size in full screen too. Many can grow by pressing Alt+Enter in the game.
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
node test/online.js   # two running copies trade with each other
```

Every push builds the installer and runs both sets of checks on Windows. The installer is attached to the run under *Actions*.

`src/lib` reads and changes game files, `src/main.js` is the only place that touches the system, `src/room` is the 3D room and `src/net` finds other players (both bundled into `src/ui` by `npm run build`), and `src/ui` is the window. Personal data (library, backups, original sprites) lives in `%APPDATA%\Pokemon Essentials Launcher` (or `%APPDATA%\Fangame Shelf`, if you had the launcher under its first name), outside the repository.

The room is drawn with [three.js](https://threejs.org) and Windows calls go through [Koffi](https://koffi.dev) (both MIT). Online trading uses Trystero (MIT). ROMs run in [EmulatorJS](https://github.com/EmulatorJS/EmulatorJS) (GPL-3.0) with cores from [Gambatte](https://github.com/libretro/gambatte-libretro) (GPL-2.0), [mGBA](https://github.com/libretro/mgba) (MPL-2.0), [melonDS](https://github.com/libretro/melonDS) (GPL-3.0) and [Mupen64Plus-Next](https://github.com/libretro/mupen64plus-libretro-nx) (GPL-2.0), and [ParaLLEl N64](https://github.com/libretro/parallel-n64) (GPL-2.0). They are separate programs in their own files, unchanged, and each core carries its licence. Unpacking uses [7-Zip](https://www.7-zip.org) (LGPL, with the unRAR restriction). Bundled fonts are under the SIL Open Font License. No game files are included. Pokémon belongs to its owners, and this project is not affiliated with them.

ROM saves are read by `romsaves/`, a small separate program built on [PKHeX](https://github.com/kwsch/PKHeX) (GPL-3.0-or-later). That folder is under the same license, and the launcher runs it as a program of its own. Build it with `npm run romsaves` (.NET 10) before `npm run dist`. Pokémon pictures are © The Pokémon Company.
