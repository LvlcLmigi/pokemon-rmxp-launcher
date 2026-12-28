// Reads and changes the saves of Pokemon ROMs, through PKHeX.Core.
// Copyright (C) 2026 the launcher's authors. GPL-3.0-or-later, see LICENSE.
using System.Buffers.Binary;
using System.Numerics;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using PKHeX.Core;

Console.OutputEncoding = new UTF8Encoding(false);
using var input = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
JsonObject answer;
try { answer = Work.Do(JsonNode.Parse(input.ReadToEnd())!.AsObject()); }
catch (Refusal e) { answer = new JsonObject { ["error"] = e.Message }; }
catch (Exception e) { answer = new JsonObject { ["error"] = "This save could not be worked with", ["detail"] = e.ToString() }; }
using var stdout = Console.OpenStandardOutput();
using (var w = new Utf8JsonWriter(stdout, new JsonWriterOptions { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping })) answer.WriteTo(w);

sealed class Refusal(string message) : Exception(message);

static class Work
{
    static readonly GameStrings En = GameInfo.GetStrings("en");
    static readonly string[] Stats = ["HP", "ATTACK", "DEFENSE", "SPECIAL_ATTACK", "SPECIAL_DEFENSE", "SPEED"];
    static readonly string[] Growth = ["Medium", "Erratic", "Fluctuating", "Parabolic", "Fast", "Slow"];
    // Names that Pokemon Essentials spells the way older games did
    static readonly Dictionary<string, string> Old = new() { ["FAINTATTACK"] = "FEINTATTACK", ["VICEGRIP"] = "VISEGRIP", ["HIJUMPKICK"] = "HIGHJUMPKICK", ["SMELLINGSALT"] = "SMELLINGSALTS", ["LIGHTNINGROD"] = "LIGHTNINGROD", ["PARLYZHEAL"] = "PARALYZEHEAL", ["XSPECIAL"] = "XSPATK", ["NEVERMELTICE"] = "NEVERMELTICE" };

    public static JsonObject Do(JsonObject q)
    {
        var what = (string?)q["do"];
        if (what == "blank") return Blank(q);
        var sav = Open(Convert.FromBase64String((string)q["save"]!));
        if (what == "view") return View(sav);
        int box = (int)q["box"]!, slot = (int)q["slot"]!;
        var here = At(sav, box, slot);
        return what switch
        {
            "describe" => Describe(sav, here),
            "judge" => Judge(sav, box, slot, q["wire"]!.AsObject()),
            "receive" => Receive(sav, box, slot, here, q["wire"]!.AsObject()),
            _ => throw new Refusal("Unknown request"),
        };
    }

    static SaveFile Open(byte[] data)
    {
        if (data.Length == 0 || data.AsSpan().IndexOfAnyExcept((byte)0xFF) < 0 || data.AsSpan().IndexOfAnyExcept((byte)0) < 0) throw new Refusal("This game has no save yet. Save once in the game first");
        var copy = data.ToArray();
        if (!SaveUtil.TryGetSaveFile(copy, out var sav) || !sav.HasParty || sav.Generation > 7) throw new Refusal("This save isn't laid out like an official Pokémon game's. ROM hacks often change that, and those can't be read");
        if (!sav.ChecksumsValid) throw new Refusal("This save has parts that don't add up, which is usual for ROM hacks, so it is left alone");
        return sav;
    }

    static PKM At(SaveFile s, int box, int slot)
    {
        var ok = box < 0 ? slot >= 0 && slot < s.PartyCount : box < s.BoxCount && slot >= 0 && slot < s.BoxSlotCount;
        var pk = ok ? box < 0 ? s.GetPartySlotAtIndex(slot) : s.GetBoxSlotAtIndex(box, slot) : null;
        return pk is { Species: > 0 } ? pk : throw new Refusal("That Pokémon is no longer there");
    }

    // "Farfetch'd" is FARFETCHD in Pokemon Essentials, and Nidoran carry their gender
    static string Id(string name)
    {
        var b = new StringBuilder();
        foreach (var c in name)
        {
            if (c == '♀') b.Append("fE");
            else if (c == '♂') b.Append("mA");
            else if (c is 'é' or 'É') b.Append('E');
            else if (char.IsAsciiLetterOrDigit(c)) b.Append(char.ToUpperInvariant(c));
        }
        return b.ToString();
    }
    static string Now(string id) => Old.GetValueOrDefault(id, id);
    static int Find(IReadOnlyList<string> names, string? id, int max)
    {
        if (string.IsNullOrEmpty(id)) return 0;
        var want = Now(id);
        for (int i = 1; i < names.Count && i <= max; i++) if (Now(Id(names[i])) == want) return i;
        return 0;
    }
    static string[] Items(SaveFile s) => En.GetItemStrings(s.Context, s.Version);
    static string BallId(byte b) { var n = ((Ball)b).ToString(); return b == 0 || n.StartsWith("LA") ? "POKEBALL" : n.ToUpperInvariant() + "BALL"; }
    static byte BallOf(string? id, int max) { for (byte b = 1; b <= max && b < 26; b++) if (BallId(b) == id) return b; return 4; }

    static JsonObject View(SaveFile s)
    {
        var items = Items(s);
        JsonObject One(PKM p, int slot) => new()
        {
            ["slot"] = slot, ["num"] = p.Species, ["species"] = Id(En.Species[p.Species]), ["form"] = p.Form, ["name"] = p.IsEgg ? "Egg" : En.Species[p.Species],
            ["nickname"] = !p.IsEgg && p.IsNicknamed ? p.Nickname : null, ["level"] = p.CurrentLevel, ["shiny"] = p.IsShiny, ["gender"] = p.Gender, ["egg"] = p.IsEgg,
            ["item"] = p.HeldItem > 0 && p.HeldItem < items.Length ? items[p.HeldItem] : null, ["known"] = true,
        };
        var party = new JsonArray();
        for (int i = 0; i < s.PartyCount; i++) if (s.GetPartySlotAtIndex(i) is { Species: > 0 } p) party.Add((JsonNode)One(p, i));
        var boxes = new JsonArray();
        for (int b = 0; b < s.BoxCount; b++)
        {
            var mons = new JsonArray();
            for (int i = 0; i < s.BoxSlotCount; i++) if (s.GetBoxSlotAtIndex(b, i) is { Species: > 0 } p && p.Species <= s.MaxSpeciesID) mons.Add((JsonNode)One(p, i));
            var name = s is IBoxDetailNameRead n ? n.GetBoxName(b).Trim() : "";
            boxes.Add((JsonNode)new JsonObject { ["index"] = b, ["name"] = name.Length > 0 ? name : $"Box {b + 1}", ["mons"] = mons });
        }
        var entries = new JsonArray(); var seen = new JsonArray(); var owned = new JsonArray();
        for (ushort n = 1; n <= s.MaxSpeciesID; n++)
        {
            if (!s.Personal.IsSpeciesInGame(n)) continue;
            entries.Add((JsonNode)new JsonObject { ["num"] = n, ["key"] = Id(En.Species[n]), ["name"] = En.Species[n] });
            if (s.GetCaught(n)) owned.Add((JsonNode)JsonValue.Create(Id(En.Species[n])));
            if (s.GetSeen(n) || s.GetCaught(n)) seen.Add((JsonNode)JsonValue.Create(Id(En.Species[n])));
        }
        var walkers = Enumerable.Range(0, s.PartyCount).Select(s.GetPartySlotAtIndex).Where(p => p.Species > 0 && !p.IsEgg).ToArray();
        return new JsonObject
        {
            ["generation"] = s.Generation, ["version"] = Which(s).ToString(), ["trainer"] = s.OT, ["party"] = party, ["boxes"] = boxes, ["entries"] = entries, ["seen"] = seen, ["owned"] = owned,
            ["facts"] = new JsonObject
            {
                ["badges"] = BitOperations.PopCount((uint)Badges(s)), ["slots"] = s is SAV2 or SAV4HGSS ? 16 : s is SAV7 ? 0 : 8, ["seconds"] = s.PlayedHours * 3600 + s.PlayedMinutes * 60 + s.PlayedSeconds, ["money"] = s.Money,
                ["party"] = walkers.Length, ["level"] = walkers.Length == 0 ? 0 : walkers.Max(p => p.CurrentLevel), ["shiny"] = walkers.Any(p => p.IsShiny),
            },
        };
    }
    static int Badges(SaveFile s) => s switch { SAV1 a => a.Badges, SAV2 a => a.Badges, SAV3 a => a.Badges, SAV4HGSS a => a.Badges | a.Badges16 << 8, SAV4 a => a.Badges, SAV5 a => a.Misc.Badges, SAV6XY a => a.Badges, SAV6AO a => a.Badges, _ => 0 };

    // ---- leaving -----------------------------------------------------------------

    static JsonObject Describe(SaveFile s, PKM p)
    {
        if (!p.IsEgg && p.CurrentLevel is < 1 or > 100) throw new Refusal("That Pokémon's level can't be carried over");
        var old = p.Format <= 2;
        int[] iv = [p.IV_HP, p.IV_ATK, p.IV_DEF, p.IV_SPA, p.IV_SPD, p.IV_SPE], ev = [p.EV_HP, p.EV_ATK, p.EV_DEF, p.EV_SPA, p.EV_SPD, p.EV_SPE];
        if (old)
        {   // Game Boy games count these on other scales
            for (int i = 0; i < 6; i++) { iv[i] = iv[i] * 2 + (iv[i] > 7 ? 1 : 0); ev[i] = Math.Min(252, (int)Math.Sqrt(ev[i])); }
            var sum = ev.Sum(); if (sum > 510) for (int i = 0; i < 6; i++) ev[i] = ev[i] * 510 / sum;
        }
        var moves = new JsonArray();
        for (int i = 0; i < 4; i++)
        {
            var m = p.GetMove(i); if (m == 0 || m >= En.Move.Count) continue;
            var (pp, up) = i switch { 0 => (p.Move1_PP, p.Move1_PPUps), 1 => (p.Move2_PP, p.Move2_PPUps), 2 => (p.Move3_PP, p.Move3_PPUps), _ => (p.Move4_PP, p.Move4_PPUps) };
            moves.Add((JsonNode)new JsonObject { ["id"] = Id(En.Move[m]), ["name"] = En.Move[m], ["pp"] = pp, ["up"] = up });
        }
        var items = Items(s); var item = p.Format > 1 && p.HeldItem > 0 && p.HeldItem < items.Length ? items[p.HeldItem] : null;
        var nature = old ? (int)(p.EXP % 25) : (int)p.Nature;
        var bytes = new byte[p.SIZE_PARTY]; p.WriteDecryptedDataParty(bytes);
        static JsonObject Six(int[] v) { var o = new JsonObject(); for (int i = 0; i < 6; i++) o[Stats[i]] = v[i]; return o; }
        return new JsonObject
        {
            ["id"] = Id(En.Species[p.Species]), ["num"] = p.Species, ["name"] = En.Species[p.Species], ["kind"] = "new", ["form"] = p.Form, ["ownForm"] = p.Form > 0 && p.PersonalInfo.FormCount > p.Form,
            ["level"] = p.CurrentLevel, ["exp"] = p.EXP, ["growth"] = Growth[p.PersonalInfo.EXPGrowth], ["pid"] = old ? (uint)Random.Shared.Next() : p.PID, ["gender"] = p.Gender, ["shiny"] = p.IsShiny,
            ["egg"] = p.IsEgg, ["steps"] = p.IsEgg ? Math.Max(1, p.CurrentFriendship * 256) : 0,
            ["ot"] = new JsonObject { ["id"] = p.ID32, ["name"] = p.OriginalTrainerName, ["gender"] = p.OriginalTrainerGender, ["language"] = p.Language > 0 ? p.Language : 2 },
            ["nature"] = En.Natures[Math.Clamp(nature, 0, 24)].ToUpperInvariant(), ["natureForStats"] = null,
            ["ability"] = p.Format < 3 ? (int)(p.EXP & 1) : p.Format < 6 ? p is PK5 { HiddenAbility: true } ? 2 : (int)(p.PID >> (p.Format == 5 ? 16 : 0) & 1) : p.AbilityNumber >> 1, ["abilityId"] = p.Ability > 0 && p.Ability < En.Ability.Count ? Id(En.Ability[p.Ability]) : null,
            ["nickname"] = !p.IsEgg && p.IsNicknamed ? p.Nickname : null, ["item"] = item == null ? null : Id(item), ["itemName"] = item, ["ball"] = BallId(p.Format < 3 ? (byte)4 : p.Ball),
            ["moves"] = moves, ["iv"] = Six(iv), ["ev"] = Six(ev), ["maxed"] = new JsonArray(), ["happiness"] = p.IsEgg ? 70 : p.CurrentFriendship, ["fused"] = false, ["shadow"] = false, ["mail"] = false, ["halves"] = null,
            ["raw"] = new JsonObject { ["context"] = (int)p.Context, ["japanese"] = p.Japanese, ["data"] = Convert.ToBase64String(bytes) },
        };
    }

    // ---- arriving ----------------------------------------------------------------

    static JsonObject No(string why) => new() { ["ok"] = false, ["reason"] = why };
    static string Text(JsonNode? n) => n is JsonValue v && v.TryGetValue(out string? s) ? s : "";
    static int Num(JsonNode? n, int or = 0) => n is JsonValue v && v.TryGetValue(out double d) && d >= int.MinValue && d <= int.MaxValue ? (int)d : or;
    static uint UNum(JsonNode? n) => n is JsonValue v && v.TryGetValue(out double d) && d >= 0 && d <= uint.MaxValue ? (uint)d : 0;
    static bool Yes(JsonNode? n) => n is JsonValue v && v.TryGetValue(out bool b) && b;
    static IEnumerable<JsonObject> Moves(JsonObject w) => (w["moves"] as JsonArray ?? []).OfType<JsonObject>().Take(4);

    static JsonObject Judge(SaveFile s, int box, int slot, JsonObject w)
    {
        At(s, box, slot);
        var what = Text(w["name"]) is { Length: > 0 } n ? n : "This Pokémon";
        var species = (ushort)Find(En.Species, Text(w["id"]), s.MaxSpeciesID); var form = (byte)Math.Clamp(Num(w["form"]), 0, 255);
        if (species == 0 || !s.Personal.IsSpeciesInGame(species)) return No($"{what} doesn't exist in this game");
        if (form > 0 && !(s.Generation > 2 && s.Personal.IsPresentInGame(species, form)) && !(s.Generation <= 2 && species == 201 && s.Generation == 2)) return No($"This form of {what} doesn't exist in this game");
        var egg = Yes(w["egg"]); var level = Num(w["level"]);
        if (egg && s.Generation < 2) return No("Eggs don't exist in this game");
        if (level is < 1 or > 100) return No($"{what}'s level can't be carried over");
        if (box >= 0 && s.IsBoxSlotLocked(box, slot)) return No("That place in the box is locked by the game");
        if (egg && box < 0 && !Enumerable.Range(0, s.PartyCount).Any(i => i != slot && s.GetPartySlotAtIndex(i) is { Species: > 0, IsEgg: false })) return No("The party would be left with only an Egg");
        var notes = new JsonArray();
        if (Text(w["item"]) is { Length: > 0 } item && ItemFor(s, item) == 0) notes.Add((JsonNode)JsonValue.Create($"{(Text(w["itemName"]) is { Length: > 0 } t ? t : item)} can't be held there, so {what} arrives without it. Take it off in the game first if you want to keep it"));
        if (Yes(w["mail"])) notes.Add((JsonNode)JsonValue.Create("Its mail is lost"));
        var gone = Moves(w).Where(m => MoveFor(s, Text(m["id"])) == 0).Select(m => Text(m["name"]) is { Length: > 0 } t ? t : Text(m["id"])).ToArray();
        if (gone.Length > 0) notes.Add((JsonNode)JsonValue.Create($"{string.Join(", ", gone)} {(gone.Length > 1 ? "don't" : "doesn't")} exist there and will be forgotten"));
        if (Yes(w["shiny"]) && s.Generation < 2) notes.Add((JsonNode)JsonValue.Create("Its shiny color can't be seen in this game"));
        return new JsonObject { ["ok"] = true, ["id"] = Id(En.Species[species]), ["notes"] = notes };
    }
    static ushort MoveFor(SaveFile s, string id) => (ushort)Find(En.Move, id, s.MaxMoveID);
    static int ItemFor(SaveFile s, string id)
    {
        if (s.Generation < 2) return 0;
        var i = Find(Items(s), id, s.MaxItemID);
        return i > 0 && s.HeldItems.Contains((ushort)i) ? i : 0;
    }

    static JsonObject Receive(SaveFile s, int box, int slot, PKM leaving, JsonObject w)
    {
        var v = Judge(s, box, slot, w);
        if (!Yes(v["ok"])) throw new Refusal(Text(v["reason"]));
        var size = s.Write().Length;
        var pk = Carry(s, w) ?? Build(s, w);
        var egg = pk.IsEgg; string? from = null; ushort first = pk.Species;
        if (Evolve(s, pk, leaving)) from = En.Species[first];
        pk.Heal(); pk.ResetPartyStats(); pk.RefreshChecksum();
        if (box < 0) s.SetPartySlotAtIndex(pk, slot, EntityImportSettings.All); else s.SetBoxSlotAtIndex(pk, box, slot, EntityImportSettings.All);
        if (!egg && s.HasPokeDex) foreach (var n in new[] { first, pk.Species }) { s.SetSeen(n, true); s.SetCaught(n, true); }
        var data = s.Write().ToArray();
        var again = At(Open(data), box, slot); // what was written has to read back as the same Pokemon
        if (data.Length != size || again.Species != pk.Species || again.CurrentLevel != pk.CurrentLevel || again.IsEgg != egg) throw new Refusal("The trade could not be written safely, so nothing was changed");
        return new JsonObject { ["save"] = Convert.ToBase64String(data), ["name"] = egg ? "Egg" : En.Species[pk.Species], ["species"] = Id(En.Species[pk.Species]), ["evolvedFrom"] = egg ? null : from };
    }

    // Between two ROMs the Pokemon itself goes over, the way the games' own transfers do it.
    static PKM? Carry(SaveFile s, JsonObject w)
    {
        if (w["raw"] is not JsonObject r) return null;
        try
        {
            var context = (EntityContext)Num(r["context"]);
            if (EntityFormat.GetFromBytes(Convert.FromBase64String(Text(r["data"])), context) is not { Species: > 0 } src || src.Context != context) return null;
            if (src.GetType() != s.PKMType && (src.Format > s.Generation && s.Generation > 2 || src.Format <= 2 && s.Generation > 2 || src.IsEgg)) return null;
            if (s.Generation <= 2 && (src.Japanese != s.BlankPKM.Japanese || src.Korean != s.BlankPKM.Korean)) return null; // letters are stored differently
            var pk = src.GetType() == s.PKMType ? src.Clone() : EntityConverter.ConvertToType(src, s.PKMType, out _);
            if (pk == null || pk.GetType() != s.PKMType || pk.Species != src.Species || pk.Species > s.MaxSpeciesID) return null;
            if (pk.HeldItem > 0 && ItemFor(s, Text(w["item"])) is var item && item != pk.HeldItem) pk.HeldItem = item;
            for (int i = 0; i < 4; i++) if (pk.GetMove(i) > s.MaxMoveID) pk.SetMove(i, 0);
            pk.FixMoves(); if (pk.MoveCount == 0) return null;
            if (pk.Ball > s.MaxBallID) pk.Ball = 4;
            return pk;
        }
        catch (Exception e) when (e is FormatException or ArgumentException or IndexOutOfRangeException) { return null; }
    }

    static PKM Build(SaveFile s, JsonObject w)
    {
        var pk = s.BlankPKM; var gen = pk.Format; var rnd = Random.Shared;
        var species = (ushort)Find(En.Species, Text(w["id"]), s.MaxSpeciesID); var form = (byte)Math.Clamp(Num(w["form"]), 0, 255);
        var level = (byte)Math.Clamp(Num(w["level"]), 1, 100); var egg = Yes(w["egg"]); var shiny = Yes(w["shiny"]);
        var pi = s.Personal.GetFormEntry(species, form); int lang = s.Language > 0 ? s.Language : 2;
        pk.Species = species; if (gen > 2) pk.Form = form;
        pk.Language = lang; pk.Version = Which(s);
        var ot = w["ot"] as JsonObject ?? []; var owner = Text(ot["name"]); if (owner.Length == 0) owner = "Trainer";
        pk.ID32 = UNum(ot["id"]); if (gen <= 2) pk.SID16 = 0;
        pk.OriginalTrainerGender = (byte)(Num(ot["gender"]) == 1 ? 1 : 0);
        pk.OriginalTrainerName = Fit(owner, pk.MaxStringLengthTrainer);

        // Experience: the same share of the way to the next level
        uint floor = Experience.GetEXP(level, pi.EXPGrowth), next = level >= 100 ? floor : Experience.GetEXP((byte)(level + 1), pi.EXPGrowth), exp = floor; var g = Array.IndexOf(Growth, Text(w["growth"]));
        if (g >= 0 && level < 100) { uint a = Experience.GetEXP(level, (byte)g), b = Experience.GetEXP((byte)(level + 1), (byte)g), x = Math.Clamp(UNum(w["exp"]), a, b - 1); exp = Math.Min(next - 1, floor + (uint)((ulong)(x - a) * (next - floor) / (b - a))); }
        pk.EXP = exp;

        int Of(string set, int i, int max) => Math.Clamp(Num((w[set] as JsonObject)?[Stats[i]]), 0, max);
        var iv = Enumerable.Range(0, 6).Select(i => Of("iv", i, 31)).ToArray(); var ev = Enumerable.Range(0, 6).Select(i => Of("ev", i, 252)).ToArray();
        if (ev.Sum() > 510) Array.Clear(ev);
        byte ratio = pi.Gender; byte gender = pi.Genderless ? (byte)2 : pi.OnlyFemale ? (byte)1 : pi.OnlyMale ? (byte)0 : Num(w["gender"], -1) is var want && want is 0 or 1 ? (byte)want : (byte)rnd.Next(2);
        var nature = Array.FindIndex(En.natures, n => n.Equals(Text(w["nature"]), StringComparison.OrdinalIgnoreCase)); if (nature is < 0 or > 24) nature = 0;
        if (gen <= 2)
        {
            int atk = iv[1] / 2, def = iv[2] / 2, spc = (iv[3] + iv[4]) / 4, spe = iv[5] / 2, line = ratio >> 4;
            if (shiny) { def = spe = spc = 10; atk |= 2; }
            if (gen == 2 && gender < 2 && !pi.IsSingleGenderSafe() && (atk <= line ? 1 : 0) != gender) { var fits = Enumerable.Range(0, 16).Where(a => (a <= line ? 1 : 0) == gender && (!shiny || (a & 2) != 0)).ToArray(); if (fits.Length > 0) atk = fits.MinBy(a => Math.Abs(a - atk)); }
            pk.IV_ATK = atk; pk.IV_DEF = def; pk.IV_SPA = spc; pk.IV_SPE = spe;
            int Exp(int e) => Math.Min(65535, e >= 252 ? 65535 : e * e);
            pk.EV_HP = Exp(ev[0]); pk.EV_ATK = Exp(ev[1]); pk.EV_DEF = Exp(ev[2]); pk.EV_SPA = Exp(Math.Max(ev[3], ev[4])); pk.EV_SPE = Exp(ev[5]);
        }
        else
        {
            pk.PID = Personality(UNum(w["pid"]), pk, species, form, gender, ratio, nature, shiny, gen); pk.EncryptionConstant = gen >= 6 ? (uint)rnd.NextInt64(1, uint.MaxValue) : pk.PID;
            pk.Gender = gender; if (gen >= 5) { pk.Nature = (Nature)nature; pk.StatAlignment = (Nature)nature; }
            pk.IV_HP = iv[0]; pk.IV_ATK = iv[1]; pk.IV_DEF = iv[2]; pk.IV_SPA = iv[3]; pk.IV_SPD = iv[4]; pk.IV_SPE = iv[5];
            pk.EV_HP = ev[0]; pk.EV_ATK = ev[1]; pk.EV_DEF = ev[2]; pk.EV_SPA = ev[3]; pk.EV_SPD = ev[4]; pk.EV_SPE = ev[5];
            var ability = pi.GetIndexOfAbility(Find(En.Ability, Text(w["abilityId"]), s.MaxAbilityID)); if (ability < 0 || ability >= pi.AbilityCount) ability = Math.Clamp(Num(w["ability"]), 0, 2);
            if (ability == 2 && gen < 5 || ability >= pi.AbilityCount) ability = 0;
            pk.RefreshAbility(ability);
            pk.Ball = BallOf(Text(w["ball"]), s.MaxBallID);
            pk.MetLevel = egg ? (byte)0 : level;
            pk.MetLocation = egg ? (ushort)0 : gen switch { 3 => (ushort)255, 4 => Locations.LinkTrade4, 5 => Locations.LinkTrade5, _ => Locations.LinkTrade6 };
            if (gen >= 4) { if (egg) pk.EggMetDate = DateOnly.FromDateTime(DateTime.Now); else pk.MetDate = DateOnly.FromDateTime(DateTime.Now); }
        }

        var i4 = 0;
        foreach (var m in Moves(w)) if (MoveFor(s, Text(m["id"])) is > 0 and var id && !pk.HasMove(id)) { pk.SetMove(i4, id); var up = Math.Clamp(Num(m["up"]), 0, 3); switch (i4++) { case 0: pk.Move1_PPUps = up; break; case 1: pk.Move2_PPUps = up; break; case 2: pk.Move3_PPUps = up; break; default: pk.Move4_PPUps = up; break; } }
        if (i4 == 0) { Span<ushort> own = stackalloc ushort[4]; Learned(s, species, form, level, own); if (own[0] == 0) own[0] = (ushort)Move.Tackle; pk.SetMoves(own); }
        pk.HealPP();
        if (gen > 1) pk.HeldItem = ItemFor(s, Text(w["item"]));
        pk.CurrentFriendship = egg ? (byte)Math.Clamp(Num(w["steps"]) / 256, 1, Math.Max(1, (int)pi.HatchCycles)) : pi.BaseFriendship;
        if (egg) { pk.IsEgg = true; pk.Nickname = SpeciesName.GetEggName(lang, gen); if (gen > 3) pk.IsNicknamed = true; }
        else
        {
            var own = SpeciesName.GetSpeciesNameGeneration(species, lang, gen); var nick = Fit(Text(w["nickname"]), pk.MaxStringLengthNickname);
            pk.Nickname = nick.Length > 0 ? nick : own; pk.IsNicknamed = nick.Length > 0 && nick != own;
            if (pk.Nickname.Trim().Length == 0) { pk.Nickname = own; pk.IsNicknamed = false; } // written in letters this game doesn't have
        }
        if (pk.OriginalTrainerName.Trim().Length == 0) pk.OriginalTrainerName = "Trainer"[..Math.Min(7, pk.MaxStringLengthTrainer)];
        return pk;
    }
    // A save often only says which pair of games it belongs to
    static GameVersion Which(SaveFile s) => s.Version switch
    {
        GameVersion.RB or GameVersion.RBY => GameVersion.RD, GameVersion.GS or GameVersion.GSC => GameVersion.GD, GameVersion.RS => GameVersion.R, GameVersion.FRLG => GameVersion.FR, GameVersion.DP => GameVersion.D, GameVersion.HGSS => GameVersion.HG,
        GameVersion.Any => s switch { SAV4HGSS => GameVersion.HG, SAV4Pt => GameVersion.Pt, SAV4 => GameVersion.D, SAV3E => GameVersion.E, SAV3FRLG => GameVersion.FR, SAV3 => GameVersion.R, _ => s.Version },
        var v => v,
    };
    static bool IsSingleGenderSafe(this PersonalInfo p) => p.Genderless || p.OnlyFemale || p.OnlyMale;
    static string Fit(string t, int max) { t = t.Trim(); return t.Length > max ? t[..max].Trim() : t; }
    static void Learned(SaveFile s, ushort species, byte form, byte level, Span<ushort> into) => GameData.GetLearnSource(Which(s)).GetLearnset(species, form).SetEncounterMoves(level, into);

    // A personality number that gives the same gender, colour and, in older games, nature.
    static uint Personality(uint pid, PKM pk, ushort species, byte form, byte gender, byte ratio, int nature, bool shiny, int gen)
    {
        uint id = (uint)(pk.TID16 ^ pk.SID16); var line = gen >= 6 ? 16 : 8;
        bool Right(uint p)
        {
            if (((p >> 16 ^ p & 0xFFFF ^ id) < line) != shiny) return false;
            if (gen >= 6) return true;
            if (gender < 2 && ratio is > 0 and < 254 && ((p & 0xFF) < ratio ? 1 : 0) != gender) return false;
            if (gen == 5) return true;
            if (p % 25 != nature) return false;
            return gen != 3 || species != (ushort)Species.Unown || EntityPID.GetUnownForm3(p) == form;
        }
        if (pid != 0 && Right(pid)) return pid;
        for (int i = 0; i < 5_000_000; i++)
        {
            uint p = (uint)Random.Shared.NextInt64(1, uint.MaxValue);
            if (shiny) p = ((p & 0xFFFF ^ id ^ (uint)Random.Shared.Next(8)) & 0xFFFF) << 16 | p & 0xFFFF;
            if (Right(p)) return p;
        }
        throw new Refusal("This Pokémon could not be made to fit that game");
    }

    static bool Evolve(SaveFile s, PKM pk, PKM leaving)
    {
        if (pk.IsEgg) return false;
        var items = Items(s); string held = pk.HeldItem > 0 && pk.HeldItem < items.Length ? Id(items[pk.HeldItem]) : "", theirs = leaving.HeldItem > 0 && leaving.HeldItem < items.Length ? Id(items[leaving.HeldItem]) : "";
        if (held == "EVERSTONE") return false;
        foreach (var m in EvolutionTree.GetEvolutionTree(s.Context).Forward.GetForward(pk.Species, pk.Form).Span)
        {
            var go = m.Method switch
            {
                EvolutionType.Trade => true,
                EvolutionType.TradeHeldItem => held.Length > 0 && Find(items, held, s.MaxItemID) is var h && (h == m.Argument || s.Generation == 3 && ItemConverter.GetItemFuture3((ushort)h) == m.Argument),
                EvolutionType.TradeShelmetKarrablast => leaving.Species == (pk.Species == 588 ? 616 : 588) && theirs != "EVERSTONE",
                _ => false,
            };
            var form = m.GetDestinationForm(pk.Form);
            if (!go || m.Species > s.MaxSpeciesID || !s.Personal.IsPresentInGame(m.Species, form)) continue;
            var ability = pk.Format < 3 ? 0 : Math.Max(0, pk.PersonalInfo.GetIndexOfAbility(pk.Ability));
            var share = pk.EXP; pk.Species = m.Species; pk.Form = form; pk.EXP = share;
            if (pk.Format >= 3) pk.RefreshAbility(ability < pk.PersonalInfo.AbilityCount ? ability : 0);
            if (m.Method == EvolutionType.TradeHeldItem) pk.HeldItem = 0;
            if (!pk.IsNicknamed) pk.Nickname = SpeciesName.GetSpeciesNameGeneration(m.Species, pk.Language > 0 ? pk.Language : 2, pk.Format);
            return true;
        }
        return false;
    }

    // ---- for the tests -----------------------------------------------------------

    static JsonObject Blank(JsonObject q)
    {
        SaveFile? s;
        if (Text(q["save"]) is { Length: > 0 } start) { if (!SaveUtil.TryGetSaveFile(Convert.FromBase64String(start), out s)) throw new Refusal("Not a save"); }
        else s = BlankSaveFile.Get(Enum.Parse<GameVersion>(Text(q["game"])), Text(q["trainer"]) is { Length: > 0 } t ? t : "Tester", LanguageID.English);
        if (s is SAV_BEEF) BinaryPrimitives.WriteUInt32LittleEndian(s.Data[^0x1F0..], 0x42454546);
        if (s.OT.Trim('\0', ' ').Length == 0) s.OT = "Tester";
        int i = 0;
        foreach (var w in (q["party"] as JsonArray ?? []).OfType<JsonObject>()) { var pk = Build(s, w); pk.Heal(); pk.ResetPartyStats(); pk.RefreshChecksum(); s.SetPartySlotAtIndex(pk, i++, EntityImportSettings.All); }
        i = 0;
        foreach (var w in (q["box"] as JsonArray ?? []).OfType<JsonObject>()) { var pk = Build(s, w); pk.RefreshChecksum(); s.SetBoxSlotAtIndex(pk, 0, i++, EntityImportSettings.All); }
        return new JsonObject { ["save"] = Convert.ToBase64String(s.Write().Span) };
    }
}
