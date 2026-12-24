# Is Ryujin Radar's Track Record Real? A Full Breakdown of How We Measure It and Why It's Transparent

**The figures in this article are a record of the old "Standard" model from December 4 to 18, 2025 (1,899 races).** It is a mid-month tally (only some races on the 18th), not a full month. 49.5% is the place hit rate, and 134.3% is the Trifecta figure. The three models (Standard, Favorite-focused, Longshot) were withdrawn from the site in August 2026. For current information, see [how our AI prediction works and how it performs](/ai-prediction) and the [Lane-1 upset caution record](/accuracy). (These pages are in Japanese.)

"49.5% hit rate." "134.3% return rate."

At the time, these numbers were displayed on Ryujin Radar's homepage. Many of you probably wondered, **can I actually trust these?**

Let's be honest: **being skeptical is the right call.**

The internet is full of sketchy prediction sites claiming "90% hit rate!" or "guaranteed ¥1,000,000 a month!" Plenty of them charge steep membership fees while showing you numbers with no real basis behind them.

That's exactly why Ryujin Radar **published its track record data** at the time.

This article explains how that track record was measured at the time, and why it was published.

---

## Why we published our track record

### Ryujin Radar was built to make the numbers readable

I'm the developer of Ryujin Radar, and I've been following boat racing for five years. I lost ¥500,000 in my first year.

Looking at rows of numbers on the official site, I couldn't tell where to look, and predicting wasn't fun. I'm an engineer by trade, so I built something that shows the data in a way I can understand. That's Ryujin Radar.

The AI prediction is offered as one piece of material for your own thinking. How it works and how it performs, misses included, is published on [the AI prediction page](/ai-prediction) (in Japanese). Below is how the hit rate and return rate were measured when this article was published.

### We don't cherry-pick favorable numbers

The track record at the time counted missed races as well as hits.

---

## How the track record was measured at the time

### 1. Which races count

Races for which Ryujin Radar published a prediction were counted.

- We did not selectively measure only certain races
- We did not filter down to "only high-confidence races"

### 2. How a "hit" is defined

#### Place hit rate
It was counted as a hit if the AI's top pick finished **2nd or better**.

```
Place hit rate = (races where the favorite finished top 2) ÷ (total races) × 100
```

#### Trio hit rate
It was a hit if the three boats the AI picked matched **the actual top-3 boats, in any order**.

```
Trio hit rate = (races where the Trio bet hit) ÷ (total races) × 100
```

#### Trifecta hit rate
It was a hit if the order of the AI's three boats matched **the actual 1st-2nd-3rd finish**.

```
Trifecta hit rate = (races where the Trifecta bet hit) ÷ (total races) × 100
```

### 3. How return rate is calculated

Return rate measures "how much came back relative to what was wagered."

```
Return rate = (total payout) ÷ (total amount wagered) × 100
```

#### A concrete example

| Race | Wagered | Result | Payout |
|--------|--------|------|--------|
| Race 1 | ¥1,000 | Hit | ¥3,500 |
| Race 2 | ¥1,000 | Miss | ¥0 |
| Race 3 | ¥1,000 | Miss | ¥0 |
| Race 4 | ¥1,000 | Hit | ¥2,200 |
| Race 5 | ¥1,000 | Miss | ¥0 |
| **Total** | **¥5,000** | - | **¥5,700** |

Return rate in this case:
```
¥5,700 ÷ ¥5,000 × 100 = 114%
```

**A return rate above 100%** means more came back than was wagered — i.e., a net-positive result.

![How return rate is calculated. ¥1,000 wagered on each of 5 races, 2 hits and 3 misses, ¥5,000 wagered vs. ¥5,700 returned, for a 114% return rate](/images/blog/return-rate-ledger-en.jpg)

### 4. The assumption behind the wager amount

The return rate at the time was calculated as if **one combination (¥100)** had been bought for each bet type.

- Amount wagered: ¥100 × the number of races counted
- Payout: the total payouts of the races that hit

---

## What each metric means, and what to expect

### Which matters more — hit rate or return rate?

**Conclusion: return rate matters more.**

A high hit rate is meaningless if the return rate is low.

| Pattern | Hit rate | Return rate | Result |
|----------|--------|--------|------|
| A | 50% | 80% | Net loss |
| B | 30% | 120% | **Net gain** |
| C | 10% | 150% | **Net gain** |

Pattern A hits half the time, but the odds are so low the return rate is only 80% — meaning ¥10,000 wagered only comes back as ¥8,000.

Pattern C, meanwhile, hits only 10% of the time, but the return rate is 150% — ¥10,000 wagered becomes ¥15,000.

### Targets and results at the time (December 4–18, 2025)

| Metric | Target at the time | Result at the time |
|------|------|-----------|
| Place hit rate | 45%+ | 49.5% |
| Place return rate | 80%+ | 85.3% |
| Trio hit rate | 10%+ | 12.8% |
| Trifecta return rate | 100%+ | 134.3% |

---

## How the numbers were produced at the time

- Predictions were published before the race started
- When results came in, the system automatically judged hits and tallied them
- Payouts came from the official results

What you can see on the site today:

- [How the AI prediction works and performs](/ai-prediction), misses included (in Japanese)
- [Lane-1 upset caution record](/accuracy) (in Japanese)
- [Monthly archive](/accuracy/history): the old models' recent months only, not the period in this article (in Japanese)

---

## FAQ

### Q. Are the figures in this article the current performance?

**A. No.** They are a record of the old "Standard" model from December 2025. The return from following the current AI prediction has not been measured.

### Q. Can I see the old models' past records?

**A.** The records for the period in this article (December 2025) cannot be viewed on the site today. The [monthly archive](/accuracy/history) (in Japanese) shows only recent months.

### Q. Can I check the current prediction myself?

**A.** How it works and how it performs, misses included, is published on [the AI prediction page](/ai-prediction) (in Japanese). Compare it with the race results.

---

## Summary

The track record at the time was measured and published under these principles:

1. **Races with a published prediction counted**: no cherry-picking
2. **Hits and misses both tallied**
3. **The measurement method disclosed**: how the numbers were produced
4. **Automated tallying**

Past records do not guarantee future results. Only people aged 20 or over who live in Japan can bet on boat races.

---

**Tags:** #RyujinRadar #TrackRecord #Transparency #HitRate #ReturnRate #DataDisclosure #Verification
