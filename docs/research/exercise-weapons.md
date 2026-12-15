# Exercise weapons: facts for a training calculator

Researched 2026-12-15 from TibiaWiki (tibia.fandom.com). I read every page as wikitext through the MediaWiki API. Page titles appear in [brackets]. The wiki's own calculator code is `MediaWiki:Calculators/Skills.js` (last edited 2025-05-12), and it runs on the [Skills Calculator] page.

## 1. Weapons

Each tier comes in eight kinds: **Sword, Axe, Club, Wraps (fist, for Monk), Bow, Shield, Rod, Wand** [Training Weapons], [Exercise Wraps]. Rod and Wand are both magic level and behave the same [Exercise Weapons], [Exercise Rod].

| Tier | Charges | NPC price (gold) | Store (TC) | Time to use up |
|---|---|---|---|---|
| Training (daily reward only, cannot be bought) | 50 | — | — | 1 min 40 s |
| Exercise | 500 | 434,028 | 25 | 16 min 40 s |
| Durable | 1,800 | 1,562,500 | 90 | 1 h |
| Lasting | 14,400 | 12,500,000 | 720 | 8 h |

- **One charge every 2 seconds** [Exercise Weapons]. The wiki calculator also uses `seconds = charges * 2`.
- Charges and prices come from each item's infobox. All 24 Exercise, Durable and Lasting items (Sword, Axe, Club, Wraps, Bow, Shield, Rod, Wand) have the same numbers per tier [Exercise Sword], [Durable Exercise Sword], [Lasting Exercise Sword], [Exercise Wraps], [Durable Exercise Wraps], [Lasting Exercise Wraps], [Exercise Bow], [Exercise Shield], [Exercise Rod], [Exercise Wand], [Exercise Axe], [Exercise Club], and the Durable and Lasting Axe, Club, Bow, Shield, Rod and Wand pages.
- Price history: the NPC prices went up on **October 1, 2026**. The old prices were 347,222 / 1,250,000 / 10,000,000, set in the Summer Update 2024 [Exercise Sword], [Durable Exercise Sword], [Lasting Exercise Sword]. The **[Exercise Weapons] table and the wiki calculator still show the old prices**. Use the infobox values above.
- Store-bought weapons cannot be traded [Exercise Sword].
- Monk's weapons are the Wraps, which train Fist Fighting. They were added in 15.00 [Exercise Wraps], [Training Weapons].

## 2. Skill points per charge

The wiki says one charge of a melee weapon (Sword, Axe, Club or Wraps) "equals 7.2 hits in regular training", one Bow charge equals "2.16 blood hits or 4.32 miss hits", and one Wand or Rod charge "equals 600 burned mana" [Exercise Weapons]. The 500-charge rows of its table give 3,600 melee hits, 2,160 bow hits, 7,200 shield blocks and 300,000 mana. "One Exercise Weapon is equivalent to spending the mana contained in 600 Ultimate Mana Potions" [Offline Training], [Exercise Rod].

| Weapon | Skill | Points per charge |
|---|---|---|
| Sword / Axe / Club | that melee skill | 7.2 |
| Wraps | Fist Fighting | 7.2 |
| Bow | Distance | 4.32 (see the conflict below) |
| Shield | Shielding | 14.4 (7,200 / 500) |
| Rod / Wand | Magic level | 600 mana |

These numbers fit the wiki's rule that on a dummy "all offensive skills have the same advance rate… Magic Level 100 to 101 should take the exact same time… as Distance 100 to 101 or Sword 100 to 101" [Offline Training]. With b = 1.1 that rule works out to `pointsPerCharge = 600 * A / (1600 * 1.1^10)`:

- Melee: 7.23
- Distance with A = 30: 4.34
- Shielding: 14.46

The rounded values above match these.

The wiki calculator does not store points per charge for each skill. It treats every "main" skill as Druid magic level: `points = 600 * charges` on the curve A = 1600, b = 1.1, c = 0, with skill N mapped to magic level N. For b = 1.1 skills this gives the same answer.

## 3. Advancement formulas

From [Formulae], section Skills (the wiki calculator implements the same thing):

```
c = 0 for magic level, 10 for every other skill        // skill offset = starting value
P(skill)  = A * b^(skill - c)                          // points to go from skill to skill+1
Tp(skill) = A * (b^(skill - c) - 1) / (b - 1)          // total points spent to reach skill
skill(Tp) = floor( log_b( Tp * (b - 1) / A + 1 ) ) + c
```

[Skills] also says that all skills except magic level start at 10.

**Skill constant A** (the same for every vocation) [Formulae]:

| Magic | Melee (axe/club/sword/fist) | Distance | Shielding | Fishing |
|---|---|---|---|---|
| 1600 | 50 | 30 | 100 | 20 |

**Vocation constant b** [Formulae]. The wiki calculator uses the same values.

| Vocation | Magic | Axe/Club/Sword | Fist | Distance | Shielding |
|---|---|---|---|---|---|
| Knight | 3.0 | 1.1 | 1.1 | 1.4 | 1.1 |
| Paladin | 1.4 | 1.2 | 1.2 | 1.1 | 1.1 |
| Sorcerer | 1.1 | 2.0 | 1.5 | 2.0 | 1.5 |
| Druid | 1.1 | 1.8 | 1.5 | 1.8 | 1.5 |
| Monk | 1.25 | 1.4 | 1.1 | 1.5 | 1.15 |
| None | 3.0 (the calculator says 4) | 2.0 | 1.5 | 2.0 | 1.5 |

The [Magic Level] page also says Monks and Paladins advance in magic level at a "moderate" rate.

### Calculator recipe

```
gain       = charges * pointsPerCharge * dummy * event   // the wiki calculator also multiplies by loyalty, see §4
Tp_new     = Tp(current) + progressIntoLevel + gain
chargesFor(N -> M) = ceil( (Tp(M) - Tp_current) / (pointsPerCharge * dummy * event) )
seconds    = charges * 2
```

The wiki calculator measures progress inside a level as "% left" in the client: `curr = Tp(L) + (100 - pctLeft)/100 * P(L)`.

## 4. Bonuses

- **House or expert dummy: ×1.1.** This covers the Demon, Ferumbras and Monk Exercise Dummy (900 TC each in the Store). They are "10% more efficient than regular Exercise Dummies" but only one player can use one at a time [Demon Exercise Dummy], [Monk Exercise Dummy], [Exercise Weapons], [Offline Training]. The wiki calculator uses `dummy = 1.1`.
- **Double skill event: ×2.** The event doubles "the skill progression rate. All skills but Fishing are affected" [Double Experience and Skills Events]. The wiki calculator uses `event = 2`. Recent events include 2026-11-20 to 11-23, and some events are skills only (2025-03, 2026-06) [same page].
- **Loyalty: a multiplier on skill points, not extra tries per hit.**
  - The bonus is +5% per 360 loyalty points, up to 50% at 3,600 points. "It modifies the underlying skill point value rather than the displayed skill level" [Loyalty System].
  - "Characters with a loyalty skill bonus will accrue skills as if they did not have the bonus". The skill window shows `skill(Tp_base * bonus)`, while the highscores show the base skill [Loyalty System].
  - The wiki calculator works from the displayed skill (base + loyalty). It computes `bonus = min(1.5, 1 + 0.05*floor(points/360))` and multiplies each weapon's points by that bonus. That is the same as scaling the base points, which keeps "displayed = base × bonus" true.
  - To compute on base skills instead, convert with `Tp_base = Tp_displayed / bonus` (the calculator's `skill_wo_loyalty`).
- **Prey: no skill bonus.** Prey only gives damage boost, damage reduction, bonus experience and improved loot [Prey System].
- **Charms:** the Charms page now redirects to [Cyclopedia], and I found nothing there about skill training. Nothing else that affects skill gain from exercise weapons is mentioned on any page I fetched.

## 5. Worked examples to test against

All of these come from [Exercise Weapons]: "one Lasting weapon":

| Case | Wiki says | Recomputed with the formulas above |
|---|---|---|
| Knight melee 15, 14,400 × 7.2 | ~66 | 66.05 ✔ |
| Druid or Sorcerer magic level 1, 14,400 × 600 | 66 | 66.03 ✔ |
| Paladin magic level 1 | ~22, 80% | 22.82 (about 82%) ✔ |
| Knight magic level 1 | ~8, 30% | 8 + 32% ✔ |
| Paladin distance 15 | **69** | **66.05** ✘ (see below) |

From [Offline Training]: a dummy takes the same time for magic level 100→101 (Druid), Distance 100→101 (Paladin) and Sword 100→101 (Knight). My own figures from the formulas, which the wiki does not state:

- Knight sword 100→101: P = 265,651, which is about 36,896 charges or 73.8 regular weapons.
- Druid magic level 100→101: P = 22,048,980, which is 36,748 charges or 73.5 weapons.
- Paladin distance 100→101 (A = 30, 4.32 per charge): also 36,896 charges.
- Knight shielding (14.4 per charge) and Monk fist: also 36,896 charges.

The wiki gives no example like "sword 100→101 takes X weapons" with an exact number.

## Not confirmed or conflicting

1. **Distance constant.** [Formulae] says A = 30, but the wiki calculator's `get_constants` uses 25. The bow's points per charge is either 4.32 (the table's "2,160 hits") or 3.6 (the intro text says "Efficiency of Bow is halved, so it's 3,6 hit per charge"). Both pairs (30 with 4.32, 25 with 3.6) give the same charges needed, so a calculator gets the same result as long as it keeps the pair consistent.
2. **Paladin distance 15 → "69"** on [Exercise Weapons] does not reproduce. Every consistent set of constants gives 66, the same as the knight melee example. It is probably a mistake on the wiki.
3. **Points per charge for skills a vocation is slow at.** The wiki only gives 7.2, 4.32, 14.4 and 600 per charge for every vocation. It never says outright whether a Monk training melee (b = 1.4), or a Knight training distance, gets the same tries per charge. The formulas suggest the per-charge points are fixed and only b changes. The wiki calculator only offers "Monk: Melee" and treats it on the b = 1.1 curve, which I think is a bug in the calculator.
4. **Shielding per charge.** 14.4 comes from the table's "7,200 blocks" per 500 charges. No page states a per-charge number for shielding directly.
5. **Exact rounding.** I could not confirm whether the game keeps fractional tries. The wiki calculator rounds `Tp` with `Math.round` and floors the level.
6. **How the bonuses combine.** The wiki calculator multiplies dummy × event × loyalty. No page confirms whether the server multiplies them or adds them. [Double Experience and Skills Events] only explains how bonuses add up for experience.
7. **Training weapons** (50 charges) come from [Exercise Weapons] and [Training Weapons]. The wiki calculator models them as 0.1 of an exercise weapon.
8. **Out-of-date sources.** The prices in the [Exercise Weapons] table and in the calculator (347,222 gold per 500 charges) are from before October 2026. Use the item infoboxes.
