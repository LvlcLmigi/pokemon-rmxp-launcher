# romsaves

A small command line program that reads and changes the saves of Pokémon ROMs, using [PKHeX.Core](https://github.com/kwsch/PKHeX) by Kaphotics and contributors.

It takes one JSON request on standard input and answers with one JSON object on standard output. It opens no files and no connections: saves go in and come out as base64.

PKHeX is licensed under the GNU General Public License, version 3 or later, and so is everything in this folder. See `LICENSE`.

| `do` | Needs | Answers |
| --- | --- | --- |
| `view` | `save` | trainer, party, boxes, Pokédex |
| `describe` | `save`, `box`, `slot` | the Pokémon in plain terms, and its own bytes |
| `judge` | `save`, `box`, `slot`, `wire` | whether what is offered can live in this game |
| `receive` | `save`, `box`, `slot`, `wire` | the changed save |
| `blank` | `game` | an empty save for the tests |

`dotnet publish -c Release -r win-x64 -o out` builds it (.NET 10).
