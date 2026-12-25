# Wiscrillion design doc

Dec 23, 2026 · @Yue Dong

Wiscrillion is a University of Wisconsin–Madison version of Krillion, the daily trivia game that rewards rare correct answers. Goals, scope and technical choices are open until Aaron fills them in.

## Goals and scope

These answers drive every technical choice below.

| Question | Aaron’s answer |
| --- | --- |
| Who is it for: friends, students, alumni, or anyone? | Students, Staff, and Alumni |
| What would success look like? | Live and in prod |
| How many daily players should the design handle? | 100 - 400 |
| Are all questions about UW–Madison, or is general trivia mixed in? | All questions are about UW - Madison. Can range from questions about classes to campus to sports |
| What must the first version include? | Playable daily dive |
| What is out of scope? | Puffer party, packs, infinite mode. |
| Is there a deadline or a monthly budget? | No |

## Reference: how Krillion plays

Every player gets the same seven open-ended questions each day, with 25 seconds per question ([Euronews](https://www.euronews.com/2026/12/05/krillion-whos-playing-the-online-trivia-game-thats-blowing-up-the-internet)).

- **Scoring:** rarer correct answers earn more, and the total sets how deep the player dives, up to 7,000 metres.
- **Results:** players see how their answers compare with others’ and can share their score ([MobileSyrup](https://mobilesyrup.com/2026/11/30/trivia-game-krillion-dive-deep-rare-answers)).
- **Extras:** friends leaderboards, themed 30-question packs and a multiplayer mode.

Neither article explains how Krillion judges answers or calculates rarity. The rest of this document describes ways to build a similar game, not how Krillion is built.

## Answer evaluation

One possible approach runs the cheap checks first and calls an LLM only when they all fail. Each step stops the process if it finds a match.

1. **Clean up:** ignore case, punctuation and extra spaces.
2. **Exact match:** look for the text in the accepted answers and their aliases, such as “the Terrace” for “Memorial Union Terrace”.
3. **Typo match:** accept a small spelling difference. Autocorrect if the answer is a simple spelling error
4. **LLM check:** send the question and the typed answer, and get back valid or invalid plus the standard name.
5. **Save the verdict:** store it so the same text never needs a second LLM call, and so a person can correct it.

A valid answer is then scored by its rarity. For now, rarity is an AI estimate guided by Aaron’s ratings:

1. For each set of questions, the AI asks Aaron to rate the rarity of some answers from 1 (most common) to 4 (rarest).
2. The AI uses those ratings as examples to estimate the rarity of similar answers.

There are five tiers. Four come from the 1–4 ratings, and one is a special pick for each question. Points are Krillion’s, as listed by [Beebom](https://beebom.com/puzzle/krillion/).

| Tier | How an answer gets it | Points |
| --- | --- | --- |
| Plankton | Rated 1 | 10 |
| Schooler | Rated 2 | 30 |
| Rare | Rated 3 | 60 |
| Deep Cut | Rated 4 | 85 |
| One in a Krillion | One Deep Cut answer per question, picked at random before it goes live and the same for every player | 100 |

If a player gives a correct answer that isn’t on the list, the fast model call rates it 1–4 on the spot. The rating is saved, so later players get the same points, and Aaron can correct it afterward.

Krillion’s sixth tier, Too Clever (the most obvious answer, 15 points), is deferred.

## Data

The approach above needs six kinds of record.

| Record | What it holds |
| --- | --- |
| Question | Prompt, date it runs |
| Accepted answer | Standard name, question, starting rarity estimate |
| Alias | Other spellings and nicknames for an accepted answer |
| Play | Player or anonymous ID, date, score |
| Submission | Typed text, matched answer, points |
| LLM verdict | Typed text, question, result, whether a person has reviewed it |

## Technical decisions

The options come from general knowledge. Current prices and limits have not been checked.

| Part | Options | Main trade-off | Decision |
| --- | --- | --- | --- |
| App | Next.js, or a separate front end and API | One codebase is simpler; separate parts are easier to swap out | Next.js |
| Database | Hosted Postgres (such as Supabase), or Cloudflare D1 | Postgres has more features; D1 fits best if hosting is also Cloudflare | Supabase (Postgres) |
| Hosting | Vercel, or Cloudflare | Vercel is the easiest home for Next.js; Cloudflare keeps hosting, database and domain together | Vercel |
| Typo matching | In app code, or in the database | App code is easier to test; the database copes better with long answer lists | In app code. Autocorrect only when numbers match exactly, the word isn’t very short, and one answer is close |
| LLM check | During play, after play, or not at all | During play is fairest to players but adds delay and cost | During play, as one fast model call |
| Rarity | Live player counts, fixed estimates, or estimates that give way to counts | Live counts are more accurate but unreliable with few players | For now, AI estimates guided by Aaron’s own ratings |
| Accounts | None, optional, or required | Accounts allow leaderboards but add sign-up effort and personal data to protect | Out of scope for version 1. |
| Domain | Any registrar | The name should not suggest an official Krillion or UW–Madison product | wiscrillion.com (already bought) |

## Later: agent with MCP

An agent that works between games is planned for after the first version. It drafts and suggests only, and nothing goes live until a person approves it.

- **Possible jobs:** draft new UW–Madison questions with answers and sources, suggest corrections to disputed verdicts, and flag facts that have changed.
- **Access:** an MCP server gives it a few specific actions, such as searching past questions and saving a draft. None of them can change the live game.

## Risks

- **Wrong rulings:** rejecting a correct answer frustrates players, so there needs to be a way to report and fix one.
- **Cheating:** if the answer list or timer lives in the browser, players can read or change it. Keeping both on the server prevents that.
- **LLM misuse and cost:** players can type instructions meant to fool the judge, or flood it with requests. Length limits and per-player limits reduce both.
- **Names and trademarks:** “Wiscrillion” is close to Krillion’s name, and UW–Madison names and logos may need permission. Neither has been checked.
