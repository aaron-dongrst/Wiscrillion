# Wiscrillion spec and build plan

Dec 23, 2026

Version 1 is a daily dive of seven UW–Madison questions, live at wiscrillion.com for 100–400 players a day. It follows the decisions in the [design doc](design-doc.md).

## Version 1 scope

| In version 1 | Deferred |
| --- | --- |
| One daily dive, the same for every player | Puffer party, packs and infinite mode |
| Typo correction and AI judging during play | Accounts and leaderboards |
| Five rarity tiers | The Too Clever tier |
| Results page and a shareable score | Rarity from live player counts |
| Aaron reviews and corrects verdicts by hand | The agent with MCP |

Items marked *proposed* in this spec were not settled in the design doc. They are collected under Open questions.

## Game rules

- **Daily dive:** seven questions, with 25 seconds each. A new dive opens at midnight Madison time (*proposed*).
- **Answers:** players can try as many times as they want until time runs out. The first accepted answer is locked in, whatever its rarity. A question with no accepted answer scores 0.
- **One play a day:** an anonymous ID in a browser cookie remembers the player. Clearing cookies allows a replay, which is acceptable without accounts.
- **Score:** points add up to a maximum of 700. Each point is 10 metres, so a perfect dive reaches 7,000 metres.
- **Results:** each answer’s tier and points, the total depth, and text to copy and share that gives away no answers.

| Tier | How an answer gets it | Points |
| --- | --- | --- |
| Plankton | Rated 1 | 10 |
| Schooler | Rated 2 | 30 |
| Rare | Rated 3 | 60 |
| Deep Cut | Rated 4 | 85 |
| One in a Krillion | One Deep Cut answer per question, picked at random before it goes live | 100 |

## Answer judging

Each step runs only if the one before it found no match.

1. **Clean up** the text: ignore case, punctuation and extra spaces.
2. **Exact match** against accepted answers and aliases.
3. **Saved verdict** for the same text on the same question.
4. **Typo match** in app code. Autocorrect only when any numbers match exactly, the word isn’t very short, and one answer is close. “CS 300” must never become “CS 400”.
5. **Fast model call** for everything else.

**What the model receives:** the question, the typed answer, the accepted answers and Aaron’s ratings as examples. The typed answer is marked as player text, never as instructions.

**What it returns, in a fixed format:**

- valid or not valid
- the matching accepted answer, or a standard name for a new one
- a 1–4 rating if the answer is new

The result is saved as a verdict, so later players get the same points. A new answer rated 4 is a Deep Cut and cannot become that question’s One in a Krillion.

**Model:** Claude Haiku 5.5 with thinking turned off (*proposed*). Step 5 of the build plan tests its accuracy and speed before anything depends on it.

## Database

Six Supabase tables, matching the records in the design doc.

| Table | Main fields | Rule |
| --- | --- | --- |
| questions | prompt, run date, position 1–7, draft or approved | One question per date and position |
| accepted\_answers | question, standard name, rating 1–4, rated by Aaron or AI, One in a Krillion flag, source link | At most one One in a Krillion per question |
| aliases | accepted answer, other spelling or nickname | No repeats within a question |
| plays | anonymous ID, date, current question, when it started, score | One play per ID per date |
| submissions | play, question, typed text, matched answer, points, status | Any number per question in a play, but only one accepted |
| verdicts | question, cleaned-up text, valid or not, matched answer, reviewed or not | One per text and question |

Only the server can read or write these tables. The browser never connects to the database directly.

## Server

The Next.js server on Vercel owns the questions, timer, judging and scores.

| Action | What it does |
| --- | --- |
| Start the dive | Creates or resumes today’s play and sends the first question |
| Submit an answer | Checks the time and runs the judging steps. Locks in the first accepted answer, and sends the next question once an answer is accepted or time runs out |
| Get results | Returns tiers, points and total depth, including any answer still being judged |

- **Speed targets (*proposed*):** under 0.3 seconds for matched answers, and under 2 seconds for most model calls. The player can keep trying while a model call runs, and moves on when time runs out. Once one answer is accepted, any others still being judged are ignored.
- **If the model fails:** retry once, then show the answer as pending and judge it later. Never mark it wrong because of an outage.
- **Timer:** the server records when each question starts and allows a small margin for slow connections.
- **Protection:** answers are capped at 80 characters (*proposed*), requests are limited per player, and the Claude account has a monthly spending limit.
- **Secrets:** the Claude and Supabase keys live only in Vercel’s settings, never in the code or the browser.

## Build plan

Each step starts only when the steps it needs are done.

| Step | What gets built | Needs | Done when |
| --- | --- | --- | --- |
| 1. Project setup | GitHub repo, blank Next.js app, Vercel and Supabase projects, Claude API key | – | A push to GitHub updates a live preview page |
| 2. Database | The six tables and their rules | 1 | Test data saves, and the browser cannot read the tables |
| 3. Sample dive | Seven questions with answers, aliases and sources. Aaron rates some, the AI rates the rest | 2 | Aaron approves all seven questions |
| 4. Matching | Clean-up, exact, alias and typo matching | 1, 3 | Automated tests pass, including “CS 300” and “CS 400” |
| 5. AI judge | The fast model call, saved verdicts and a test set of about 100 answers labelled by Aaron | 2, 3, 4 | Accuracy and speed are measured, and Aaron accepts them |
| 6. Game server | Start, submit and results actions, with timer and scoring | 2, 4, 5 | A full dive runs correctly without any screens |
| 7. Game screens | Start, question, results and share screens for phone and desktop | 6 | Aaron can play the sample dive from start to finish |
| 8. Review and reports | A “this should count” button, and a list of new verdicts to correct in Supabase | 6, 7 | A corrected verdict applies to the next player |
| 9. Protection | Request limits, spending limit, error alerts and database exports | 6 | Flooding the server with answers is blocked, and an export can be restored |
| 10. Question bank | Two weeks of dives (98 questions), rated and approved | 3, 5 | 14 dives are approved and scheduled |
| 11. Trial | 10–20 students, staff and alumni play for several days | 7, 8, 9, 10 | Wrong rulings and confusing screens are fixed |
| 12. Launch | wiscrillion.com pointed at Vercel, final checks | 11 | The public can play the daily dive |

Steps 8, 9 and 10 can overlap. Step 10 takes the most of Aaron’s time: at about five ratings a question, it is roughly 490 ratings.

## Open questions

| Question | Proposed answer | Needed by | Aaron’s answer |
| --- | --- | --- | --- |
| Can a player try again on the same question before time runs out? | No, one answer each | Step 6 | Players can try as many times as they want, but the first accepted answer is locked in, no matter the rarity |
| When does the new dive open? | Midnight Madison time | Step 6 | Midnight Madison time |
| Which model judges answers? | Claude Haiku 5.5, if it passes the step 5 test | Step 5 |  |
| Does correcting a verdict change scores already earned? | No, only later players | Step 8 |  |
| Are the speed targets and 80-character cap right? | Yes, adjusted after the trial | Step 6 |  |
| Will the tiers keep Krillion’s names? | Use UW-themed names of our own | Step 7 |  |
| Is the Wiscrillion name safe to use publicly? | Check with Krillion’s owner and UW–Madison’s trademark office | Step 12 |  |
