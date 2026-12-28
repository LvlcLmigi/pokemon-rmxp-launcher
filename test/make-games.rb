# Builds small stand-in games (no real game content) in the folder given.
# Saves are written by real Ruby, in both of the layouts Essentials has used.
require 'fileutils'; require 'zlib'
ROOT = ARGV[0]
def png(w, h)
  # A block that returns nil leaves that pixel see-through.
  raw = (0...h).map { |y| "\0" + (0...w).map { |x| (c = yield(x, y)) ? (c + [255]).pack('C4') : "\0\0\0\0" }.join }.join
  ch = ->(t, d) { [d.bytesize].pack('N') + t + d + [Zlib.crc32(t + d)].pack('N') }
  "\x89PNG\r\n\x1a\n".b + ch.('IHDR', [w, h, 8, 6, 0, 0, 0].pack('NNCCCCC')) + ch.('IDAT', Zlib.deflate(raw)) + ch.('IEND', ''.b)
end
def put(p, d) FileUtils.mkdir_p(File.dirname(p)); File.binwrite(p, d) end
def scene(sky, low, sun)
  hills = ->(x) { 250 + 38 * Math.sin(x / 61.0) + 17 * Math.sin(x / 23.0) }
  png(512, 384) do |x, y|
    if (x - 380)**2 + (y - 110)**2 < 2900 then sun
    elsif y > hills.(x) + 60 then low.map { |c| (c * 0.55).to_i }
    elsif y > hills.(x) then low
    else sky.map { |c| [c + y / 5, 255].min } end
  end
end
class Player; class Pokedex; def initialize(s, o); @seen=s.to_h { |k| [k, true] }; @owned=o.to_h { |k| [k, true] }; end; end; def initialize(n, m, p, seen=[], owned=[]); @pokedex=Pokedex.new(seen, owned); @name=n; @money=m; @coins=40; @battle_points=3; @badges=[true,true,true,false,false,false,false,false]; @party=p; end; end
class Pokemon; def initialize(s, n, l); @species=s; @name=n; @level=l; @form=0; @happiness=120; @iv={HP: 31, ATTACK: 4}; @item=nil; @shiny=(s==:EEVEE); @steps_to_hatch=0; @ratio=0.5; @pid=4294967290; end; end
module GameData; class Species; def initialize(id, n, name, form=0); @id=id; @species=id.to_s.split('_')[0].to_sym; @id_number=n; @real_name=name; @form=form; end; end; end
class GameStats; def initialize; @play_time=45296.5; end; end
class Game_Map; def initialize; @map_id=2; end; end
class PokemonMapFactory; def initialize; @maps=[Game_Map.new]; @mapIndex=0; end; end
module RPG; class MapInfo; def initialize(n); @name=n; end; end; end
class PokeBattle_Trainer; def initialize(p); @seen=[nil]*30; @owned=[nil]*30; @seen[1]=@seen[25]=true; @owned[25]=true; @name="Red"; @money=3000; @badges=[true]+[false]*7; @party=p; end; end
class PokeBattle_Pokemon; def initialize; @species=25; @name="Sparky"; @happiness=70; @eggsteps=0; end; end
class Tone; def initialize(a); @a=a; end; def _dump(d) [@a].pack('d') end; def self._load(s) new(s.unpack1('d')) end; end

def icon(c) png(32, 16) { |x, y| ((x % 16) - 8)**2 + (y - 8)**2 < 40 ? c : [250, 250, 250] } end

a = "#{ROOT}/games/Harbor Light"
put "#{a}/Game.exe", "#!/bin/sh\nsleep 2\n"; File.chmod(0755, "#{a}/Game.exe")
put "#{a}/Game.ini", "[Game]\r\nLibrary=RGSS104E.dll\r\nScripts=Data\\Scripts.rxdata\r\nTitle=Pokemon Harbor Light\r\n"
put "#{a}/mkxp.json", %({\n  // "dataPathApp": "nope",\n  "windowTitle": "Pokémon Harbor Light",\n}\n)
put "#{a}/Data/MapInfos.rxdata", Marshal.dump({2 => RPG::MapInfo.new("Gull Point")})
put "#{a}/Graphics/Titles/splash1.png", png(64, 48) { [0, 0, 0] }
put "#{a}/Graphics/Titles/title.png", scene([40, 110, 190], [230, 150, 90], [255, 240, 200])
{ 'EEVEE' => [170, 110, 60], 'MUDKIP' => [80, 150, 220], 'TORCHIC' => [240, 130, 50] }.each do |s, c|
  put "#{a}/Graphics/Pokemon/Icons/#{s}.png", icon(c)
end
# Made-up names stand in for most of the list.
NAMES = %w[Mudkip Eevee Torchic Brindle Cavern Dapple Ember Fennel Gossam Harrow Ivory Jasper Kestrel Lumen Marrow Nettle Opal Pebble Quill Russet Sorrel Thistle Umber Velvet Willow Yarrow]
srand(4)
dex = {}
NAMES.each_with_index do |n, i|
  id = n.upcase.to_sym
  dex[id] = GameData::Species.new(id, i + 1, n); dex[i + 1] = dex[id]
  col = Array.new(3) { 60 + rand(170) }; e = 14 + rand(12); w = 1000 + rand(700)
  body = ->(sh) { png(96, 96) { |x, y|
    if (x - 48)**2 + (y - 58)**2 * 1.4 < w then ((x - 40)**2 + (y - 50)**2 < 14 || (x - 57)**2 + (y - 50)**2 < 14) ? [20, 20, 30] : (sh ? col.reverse : col).map { |c| y > 70 ? c * 3 / 4 : c }
    elsif (x - 30)**2 + (y - 30 - e / 3)**2 < e * 9 || (x - 66)**2 + (y - 30 - e / 3)**2 < e * 9 then col.map { |c| c * 4 / 5 } else nil end } }
  put "#{a}/Graphics/Pokemon/Front/#{id}.png", body.(false)
  put "#{a}/Graphics/Pokemon/Front shiny/#{id}.png", body.(true)
  put "#{a}/Graphics/Pokemon/Back/#{id}.png", body.(false)
end
dex[:EEVEE_1] = GameData::Species.new(:EEVEE_1, 2, "Eevee", 1)
put "#{a}/Graphics/Pokemon/Front/EEVEE_1.png", png(96, 96) { |x, y| x > y ? [200, 90, 90] : nil }
put "#{a}/Data/species.dat", Marshal.dump(dex)
put "#{a}/Graphics/Trainers/LASS.png", png(128, 128) { |x, y| (x - 64).abs < 26 && y > 30 ? [200, 90, 130] : nil }
shared = "MUDDY"
party = [Pokemon.new(:MUDKIP, shared, 18), Pokemon.new(:EEVEE, nil, 16), Pokemon.new(:TORCHIC, "Ember", 17)]
hash = { player: Player.new("Marina", 12450, party, NAMES.first(11).map { |n| n.upcase.to_sym }, %i[MUDKIP EEVEE TORCHIC EMBER FENNEL]), frame_count: 1000, tone: Tone.new(1.5), big: 2**70, again: shared, f: 1.25,
         sj: "caf\xe9".dup.force_encoding('ISO-8859-1'), stats: GameStats.new, map_factory: PokemonMapFactory.new, tail: [party[0], shared, :player] }
put "#{ROOT}/appdata/Pokémon Harbor Light/Game.rxdata", Marshal.dump(hash)
put "#{ROOT}/appdata/Pokémon Harbor Light/Game_2.rxdata", "\x04\x08{".b

b = "#{ROOT}/games/old/Cinder Peak v1.2"
put "#{b}/Game.exe", "#!/bin/sh\nsleep 1\n"; File.chmod(0755, "#{b}/Game.exe")
put "#{b}/Game.ini", "[Game]\r\nLibrary=RGSS104E.dll\r\nTitle=Pokemon Cinder Peak\r\n"
put "#{b}/PBS/pokemon.txt", "[25]\nName = Pikachu\nInternalName = PIKACHU\n"
put "#{b}/Data/x.rxdata", "x"
put "#{b}/Graphics/Icons/icon025.png", icon([240, 200, 40])
put "#{b}/Graphics/Titles/title.png", scene([120, 40, 60], [70, 30, 50], [250, 190, 80])
put "#{b}/Game.rxdata", [PokeBattle_Trainer.new([PokeBattle_Pokemon.new]), 40 * 3600, Object.new, nil, 7].map { |o| Marshal.dump(o) }.join

# A packed game: Game.rgssad with its title picture inside.
c = "#{ROOT}/games/Moss Hollow"
put "#{c}/Game.exe", "#!/bin/sh\nsleep 1\n"; File.chmod(0755, "#{c}/Game.exe")
put "#{c}/Game.ini", "[Game]\r\nLibrary=RGSS104E.dll\r\nTitle=Pokemon Moss Hollow\r\n"
key = 0xDEADCAFE; nx = ->(k) { (k * 7 + 3) & 0xFFFFFFFF }; out = "RGSSAD\0\1".b
{ 'Data\\species.dat' => Marshal.dump({MOSSY: GameData::Species.new(:MOSSY, 1, 'Mossy')}), 'Graphics\\Pokemon\\Front\\MOSSY.png' => png(64, 64) { |x, y| x > y ? [60, 140, 70] : nil }, 'Graphics\\Titles\\title.png' => scene([60, 120, 90], [40, 90, 50], [240, 250, 190]) }.each do |n, d|
  out << [n.bytesize ^ key].pack('V'); key = nx.(key)
  n.each_byte { |x| out << (x ^ (key & 255)).chr; key = nx.(key) }
  out << [d.bytesize ^ key].pack('V'); key = nx.(key)
  k = key; d.b.bytes.each_slice(4) { |s| s.each_with_index { |x, i| out << (x ^ ((k >> (8 * i)) & 255)).chr }; k = nx.(k) }
end
put "#{c}/Game.rgssad", out

# Plain RPG Maker XP, and an unrelated folder.
put "#{ROOT}/games/Not Essentials/Game.exe", "x"
put "#{ROOT}/games/Not Essentials/Game.ini", "[Game]\nLibrary=RGSS104E.dll\nTitle=Knight Tale\n"
put "#{ROOT}/games/Not Essentials/Data/Map001.rxdata", "x"
put "#{ROOT}/games/Other/setup.exe", "x"
