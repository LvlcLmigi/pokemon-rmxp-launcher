# Three small stand-in games for trading tests: a newer one, an older one that
# uses numbers, and a fusion one. No real game content.
require 'fileutils'; require 'zlib'
ROOT = ARGV[0]
def put(p, d) FileUtils.mkdir_p(File.dirname(p)); File.binwrite(p, d) end
def obj(c, h) o = c.allocate; h.each { |k, v| o.instance_variable_set("@#{k}", v) }; o end
module GameData; class Species; end; class Item; end; class Move; end; class Ability; end; class Ribbon; end; end
class Pokemon; class Move; end; class Owner; end; end
class Player; class Pokedex; end; end
class PokemonStorage; end; class PokemonBox; end
class PokeBattle_Trainer; end; class PokeBattle_Pokemon; end; class PBMove; end
NEW = %i[HP ATTACK DEFENSE SPECIAL_ATTACK SPECIAL_DEFENSE SPEED]
OLD = %i[HP ATTACK DEFENSE SPEED SPECIAL_ATTACK SPECIAL_DEFENSE]
# id, name, base stats in NEW order, growth, gender, evolutions
MONS = [
  [:SPROUTLE, 'Sproutle', [45, 49, 49, 65, 65, 45], :Parabolic, :FemaleOneEighth, []],
  [:SPOONCAT, 'Spooncat', [40, 35, 30, 120, 70, 105], :Parabolic, :Female25Percent, [[:FORKCAT, :Trade, nil, false]]],
  [:FORKCAT, 'Forkcat', [55, 50, 45, 135, 95, 120], :Parabolic, :Female25Percent, [[:SPOONCAT, :Trade, nil, true]]],
  [:PEBBLON, 'Pebblon', [35, 45, 160, 30, 45, 70], :Medium, :Female50Percent, [[:IRONLON, :TradeItem, :IRONCOAT, false]]],
  [:IRONLON, 'Ironlon', [75, 85, 200, 55, 65, 30], :Medium, :Female50Percent, []],
  [:HUSKLET, 'Husklet', [1, 90, 45, 30, 30, 40], :Erratic, :Genderless, []]
]
ITEMS = %i[POKEBALL GREATBALL IRONCOAT EVERSTONE ORANBERRY]; MOVES = %i[TACKLE GROWL SPARK VINE STONEFALL]
def data(dir, mons, items, moves)
  sp = {}
  mons.each_with_index { |(id, name, b, g, x, ev), i| sp[id] = sp[i + 1] = obj(GameData::Species, id: id, id_number: i + 1, species: id, form: 0, real_name: name, types: [:NORMAL], base_stats: NEW.zip(b).to_h, growth_rate: g, gender_ratio: x, happiness: 70, abilities: [:PLUCK, :GRIT], hidden_abilities: [:GLOW], moves: [[1, :TACKLE], [5, :GROWL]], evolutions: ev) }
  put "#{dir}/Data/species.dat", Marshal.dump(sp)
  put "#{dir}/Data/items.dat", Marshal.dump(items.to_h { |i| [i, obj(GameData::Item, id: i, real_name: i.to_s.capitalize)] })
  put "#{dir}/Data/moves.dat", Marshal.dump(moves.to_h { |i| [i, obj(GameData::Move, id: i, real_name: i.to_s.capitalize, total_pp: 20)] })
  put "#{dir}/Data/abilities.dat", Marshal.dump(%i[PLUCK GRIT GLOW].to_h { |i| [i, obj(GameData::Ability, id: i, real_name: i.to_s)] })
end
def mon(species, level, exp, item: nil, name: nil, extra: {})
  obj(Pokemon, { species: species, form: 0, forced_form: nil, exp: exp, level: level, steps_to_hatch: 0, status: :NONE, statusCount: 0, gender: nil, shiny: nil, ability_index: 1, ability: :GRIT, nature: :ADAMANT, nature_for_stats: nil, item: item, mail: nil,
    moves: [obj(Pokemon::Move, id: :TACKLE, ppup: 1, pp: 3), obj(Pokemon::Move, id: :SPARK, ppup: 0, pp: 7)], first_moves: %i[TACKLE SPARK], ribbons: [], cool: 7, pokerus: 0, name: name, happiness: 200, poke_ball: :GREATBALL, markings: [0, 1],
    iv: NEW.zip([31, 30, 29, 28, 27, 26]).to_h, ivMaxed: { SPEED: true }, ev: NEW.zip([4, 252, 0, 0, 0, 252]).to_h, owner: obj(Pokemon::Owner, id: 3_000_000_123, name: 'Marína', gender: 1, language: 2), obtain_method: 0, obtain_map: 12, obtain_text: nil, obtain_level: 5, hatched_map: 0, timeReceived: 1_600_000_000, timeEggHatched: nil,
    fused: nil, personalID: 4_000_000_001, hp: 9, totalhp: 50, attack: 1, defense: 1, spatk: 1, spdef: 1, speed: 1 }.merge(extra))
end
def boxes(list) obj(PokemonStorage, boxes: [obj(PokemonBox, pokemon: list + [nil] * (30 - list.size), name: 'Box 1', background: 0), obj(PokemonBox, pokemon: [nil] * 30, name: 'Nook', background: 1)], currentBox: 0) end

data "#{ROOT}/new", MONS, ITEMS, MOVES
party = [mon(:SPOONCAT, 30, 21_000, name: 'Zed'), mon(:PEBBLON, 20, 8_500, item: :IRONCOAT), mon(:SPROUTLE, 5, 135, extra: { steps_to_hatch: 900 })]
dex = obj(Player::Pokedex, seen: { SPOONCAT: true }, owned: { SPOONCAT: true }, seen_forms: {})
put "#{ROOT}/new/Game.rxdata", Marshal.dump({ player: obj(Player, name: 'Marína', id: 3_000_000_123, party: party, pokedex: dex, money: 1, badges: []), storage_system: boxes([mon(:HUSKLET, 50, 125_000)]), follower: party[0] })

# The older one: numbers everywhere, and a different growth for Spooncat.
o = "#{ROOT}/old"
order = [:HUSKLET, :SPOONCAT, :FORKCAT, :PEBBLON, :IRONLON, :SPROUTLE]
list = ->(n, a) { [n.hash & 0xffff, n, Zlib::Deflate.deflate("class #{n}\r\n" + a.each_with_index.map { |x, i| "#{x}=#{i + 1}\r\n" }.join + "def #{n}.maxValue\r\nreturn #{a.size}\r\nend\r\nend\r\n")] }
omoves = %i[GROWL TACKLE VINE]; oitems = %i[IRONCOAT POKEBALL ORANBERRY]
put "#{o}/Data/Constants.rxdata", Marshal.dump([list.('PBSpecies', order), list.('PBMoves', omoves), list.('PBItems', oitems), list.('PBTypes', %i[NORMAL])])
put "#{o}/Data/messages.dat", Marshal.dump([[], ['', 'Husklet', 'Spooncat', 'Forkcat', 'Pebblon', 'Ironlon', 'Sproutle']])
rec = order.map do |id|
  m = MONS.find { |x| x[0] == id }; r = [0] * 76; s = NEW.zip(m[2]).to_h
  OLD.each_with_index { |k, i| r[10 + i] = s[k] }
  r[18] = { FemaleOneEighth: 31, Female25Percent: 63, Female50Percent: 127, Genderless: 255 }[m[4]]; r[19] = 90
  r[20] = id == :SPOONCAT ? 5 : { Medium: 0, Erratic: 1, Parabolic: 3 }[m[3]]
  r.pack('C*')
end
put "#{o}/Data/dexdata.dat", rec.join
evo = { SPOONCAT: [5, 0, 3], PEBBLON: [6, 1, 5] }; at = 48; idx = ''.b; body = ''.b
order.each { |id| e = evo[id]; idx << [at, e ? 5 : 0].pack('VV'); (body << [e[0], e[1], e[2]].pack('Cvv'); at += 5) if e }
put "#{o}/Data/evolutions.dat", idx + body
omon = ->(sp, exp, h = {}) { obj(PokeBattle_Pokemon, { species: sp, exp: exp, name: 'Pebblon', personalID: 77, trainerID: 500, ot: 'Red', otgender: 0, language: 2, item: 0, mail: nil, fused: nil, iv: [1, 2, 3, 4, 5, 6], ev: [0] * 6, moves: [obj(PBMove, id: 2, pp: 35, ppup: 0)] + Array.new(3) { obj(PBMove, id: 0, pp: 0, ppup: 0) }, happiness: 70, eggsteps: 0, status: 0, statusCount: 0, ballused: 3, obtainMap: 3, obtainMode: 0, obtainText: nil, obtainLevel: 4, hatchedMap: 0, ribbons: [], hp: 5, totalhp: 5, attack: 5, defense: 5, speed: 5, spatk: 5, spdef: 5 }.merge(h)) }
red = obj(PokeBattle_Trainer, name: 'Red', id: 500, party: [omon.(4, 9000), omon.(1, 125_000, name: 'Husklet')], seen: [nil] * 7, owned: [nil] * 7, money: 5, badges: [])
put "#{o}/Game.rxdata", [red, 40, Object.new, nil, 7, boxes([])].map { |x| Marshal.dump(x) }.join

# The fusion one.
f = "#{ROOT}/fusion"
data f, MONS.reverse, ITEMS, MOVES
FileUtils.mkdir_p "#{f}/Graphics/CustomBattlers"
put "#{f}/Data/Scripts.rxdata", Marshal.dump([[1, 'Settings', Zlib::Deflate.deflate("  NB_POKEMON = 6\n")], [2, 'SplitNames', Zlib::Deflate.deflate(%(module GameData\n  SPLIT_NAMES = [\n    ["", ""],\n    ["Hus", "klet"],\n    ["Iron", "lon"],\n    ["Pebbl", "lon"],\n    ["For", "kcat"],\n    ["Spoon", "ncat"],\n    ["Spr", "tle"],\n  ]\n\n  NAT_DEX_MAPPING = {\n  }\nend\n))]])
fd = obj(Player::Pokedex, seen_standard: [nil] * 7, owned_standard: [nil] * 7, seen_fusion: Array.new(7) { [nil] * 7 }, owned_fusion: Array.new(7) { [nil] * 7 }, seen_triple: {}, owned_triple: {}, seen: {}, owned: {})
put "#{f}/Game.rxdata", Marshal.dump({ player: obj(Player, name: 'Fuse', id: 9, party: [mon(:B3H5, 40, 64_000, extra: { markings: 0, species_data: obj(GameData::Species, id: :B3H5), hat: 4, sprite_scale: 1 }), mon(:SPROUTLE, 12, 1500, extra: { hat: nil, sprite_scale: 1 })], pokedex: fd, money: 1, badges: []), storage_system: boxes([]) })
