# The live campus

Visitors to `/ssn` see each other, talk, share a jukebox, and play small games. This worker is optional: without it, or whenever it is unreachable, the page is a one-player game.

| Object | How many | Job |
| --- | --- | --- |
| `SsnCampus` | one per campus of up to 32 people | who is where, the queue of songs, open games and the shared boards |
| `SsnLobby` | one | suggests the fullest campus with space, up to 28, leaving room for friends |
| `SsnBoards` | one | today's top ten on each board, a day being a day in Chennai |
| `SsnConfessions` | one | the confession board: the newest 60 slips for 30 days |
| `SsnVoiceMeter` | one | how many gigabytes of talking the month has used |

The logic is in `lib/ssn-live` (`room.ts`, `lobby.ts`, `boards.ts`, and for the social side `chat.ts`, `manners.ts`, `jukebox.ts` and `games.ts`) and is the same code `npm run dev:ssn` runs. The lobby is only a hint. If it takes over two seconds, or four campuses in a row turn out to be full, the page picks one of a few well-known campuses, and doubles the choice each time one is full. It names the campuses that have just said no when it asks again, and when told that too many are arriving from its address it waits half a minute to a minute and a half.

## Deploy

1. `npm run ssn:worker:check` builds it without deploying.
2. Put every origin that serves the page in `ALLOWED_ORIGINS` in `wrangler.jsonc`: exact, comma separated, no trailing slash.
3. Choose what people may say with `SSN_CHAT` in the same file: `phrases` allows only the ready-made lines, `on` allows free text through the filter, `off` allows nothing. Unset means `phrases`.
4. Choose what may be pinned to the confession board with `SSN_CONFESS`: `on` allows free text through the filter, `phrases` only two ready-made halves, `off` leaves the board to be read. Unset means `on`. `on` only counts once both secrets below are set. Until then the board works as `phrases`, and the log says once which one is missing. It has nothing to do with `SSN_CHAT`.
5. For free text on the board, set both secrets, each to its own long random text (`openssl rand -hex 32`), and keep the first where you can find it in a hurry:
   - `npx wrangler secret put SSN_CONFESS_KEY --config workers/ssn/wrangler.jsonc`, 16 characters or more. Without it nobody, you included, can take a confession down or put one back.
   - `npx wrangler secret put ADDRESS_SALT --config workers/ssn/wrangler.jsonc`. It is mixed into every address hash, the campuses' as well. Without it anyone who gets hold of a hash can work out the address.
6. For voice, make a TURN key in Cloudflare's dashboard (Realtime, TURN Server) and set both halves of it. Until then nobody is offered voice.
   - `npx wrangler secret put TURN_KEY_ID --config workers/ssn/wrangler.jsonc`
   - `npx wrangler secret put TURN_KEY_API_TOKEN --config workers/ssn/wrangler.jsonc`
7. `npm run ssn:worker:deploy`, and note the address it prints.
8. The site's own address for it is in `app/ssn/page.tsx`. To use another, set `SSN_LIVE_URL` to it, with `https://`, where the site is hosted. Set to nothing it turns the shared campus off.

Deploying drops every connection. Pages come back by themselves within a few seconds, to the same campus and name.

Deploy the worker together with the site. The site and the worker must share the lists in `protocol.ts`, `avatar.ts` and `setlist.ts`: an older worker refuses clothes, emotes and rides it hasn't heard of. If the bytes in `wire.ts` change, or anything leaves or moves within a list, raise `VERSION` in `protocol.ts`. Old tabs are then turned away and play alone until reloaded.

### Taking a change live, in order

1. Merge nothing yet. Check out the exact commit that will be merged, with no local changes, and run the tests, `npm run ssn:worker:check` and the type check.
2. Set any new secrets (steps 5 and 6). Keep your own copy of each somewhere safe, such as the login keychain: Cloudflare never shows a secret again. They never belong in this repository, in `wrangler.jsonc` or on the site's host.
3. `npm run ssn:worker:deploy`. The worker goes first so that a new page never meets an old worker.
4. `npx wrangler secret list --config workers/ssn/wrangler.jsonc` should name all four: `SSN_CONFESS_KEY`, `ADDRESS_SALT`, `TURN_KEY_ID` and `TURN_KEY_API_TOKEN`.
5. Open the live page, still the old one, and see that it connects.
6. Merge. The site deploys itself from `main`.
7. Open the new page in two browsers with the same private code, `/ssn?with=` and nine letters. See each other, chat, then join the call from both, hold U in one and listen in the other. Try two phones on different networks as well.
8. `npx wrangler tail sanjai-ssn` for a minute. `canceled` is only somebody closing the page; look for exceptions.

### When something has to change

| To | Do |
| --- | --- |
| turn voice off | set `SSN_VOICE` to `off` in `wrangler.jsonc` and deploy the worker; the rest of the campus carries on |
| replace the voice key | make a new TURN key, set both secrets as in step 6, join a call to check, and delete the old key in the dashboard two hours later, when the last way through it has run out. Nobody can join between setting the first half and the second |
| turn the shared campus off | set `SSN_LIVE_URL` to nothing where the site is hosted, and redeploy the site |
| see how near the free plan's limits are | Cloudflare's dashboard: Workers for requests, Realtime for the voice traffic |

## Chat

- Nothing said is stored or logged. A line is passed on and forgotten; the campus keeps only which visitor said each of the last 200 lines, for reports.
- 140 characters, one line, one message every second and a half, twelve a minute, no repeats. No links, handles, addresses or phone numbers.
- The word filter covers English, Tamil and Hindi and the usual disguises. Its list is scrambled in `manners.ts`; edit it with `scripts/ssn/hide-words.ts`. No filter catches everything, which is why `phrases` is the default.
- Reports from three addresses, each by someone who has been on that campus for a minute and is still there, leave someone with only the ready-made lines for five minutes. So does arriving from their address in that time, for which the address's hash is kept until the five minutes are over. Reports more than 15 minutes apart don't add up. Several tabs, or a whole hostel behind one address, count as one report; anyone can still mute, and a mute follows the person through a change of name. A line counts towards this once.
- A campus code of nine letters is a private one for friends (`/ssn?with=code`). The lobby never hears of it. Anyone with the link can come in.
- The boards, songs and games are kept until a minute after the last person leaves.

## Voice

- `SSN_VOICE` set to `on`, and the two TURN secrets, turn it on for every campus, public ones too. Anything else turns it off at the next deploy.
- Nobody is in the call until they join it, and they join with the mic off. The browser is only asked for the microphone when they first talk: by holding U, or by turning the mic on. Then it stays on until it is turned off, the tab is hidden or they change campus.
- On a public campus people hear whoever is within 100 metres, louder as they come closer. On a private one everybody is always on the line, faintly from afar. In your own room you hear no strangers and none hear you.
- The pages talk to each other, encrypted from end to end and only ever through Cloudflare's relay, so nobody learns anybody's address. The campus passes on how to reach each other and never hears a word. Nothing is recorded. **Nobody checks what is said, and no filter can.**
- While somebody is heard talking, you included, the music drops to a fifth and the campus's own sounds go down with it. They come back about a second after the last word (`lib/ssn-world/chatter.ts`).
- An iPhone is told that a call is a call. Otherwise its silent switch mutes it, and people are only heard while a song plays.
- Muting somebody hangs up on them. Three reports, counted as for chat, put somebody out of the call for five minutes.
- 16 people to a call. Each page sends its voice to everybody it is on the line to.
- A way through the relay lasts two hours and is torn up when its owner leaves. The page gets another by itself.
- One voice is about 29 kbit a second on the way to one listener, packets and all, and half that with ordinary pauses (`voice-slim.ts`): 20 kbit of sound, 60 milliseconds to a packet, and next to nothing while nobody speaks. Nothing is sent with the mic off, or to somebody too far away to hear it.
- Cloudflare counts what the relay sends out to each listener. The meter counts 48 kbit a second for every listener in reach of a mic that is on, speaking or not, and a little for every line that is only open, so it should read higher than Cloudflare's bill. A page that never says whether its mic is on counts as talking. At `VOICE_GB` in a calendar month (800 unless set) everybody is told and voice is closed until the next. Cloudflare gives away 1,000 GB a month and then asks $0.05 for each. If the meter can't be reached nobody new gets in.
- With `npm run dev:ssn` there is no relay and the pages find each other directly. Browsers only give out a microphone on `localhost` or over https.

| Everyone in reach, for an hour | One mic on at a time | Every mic left on |
| --- | --- | --- |
| 2 people | 0.02 GB | 0.04 GB |
| 4 people | 0.07 GB | 0.26 GB |
| 8 people | 0.18 GB | 1.2 GB |
| 16 people | 0.45 GB | 5.2 GB |

## Confessions

- `SSN_CONFESS` decides, not `SSN_CHAT`. `on` takes 120 characters through the chat's filter and a few checks more: roll numbers, number plates, handles, and any alphabet but English, Tamil and Hindi, which are all the filter can read. It can't recognise a true story about somebody, or an insult it hasn't met, so look at the board now and then.
- A threat in the first person is refused whoever it is against (`threats.ts`, and the chat has it too). After `i will hurt` anything counts as a person unless it is a known thing, so an odd harmless line is turned away now and then: add its word to the list there. What still gets through:
  - threats that aren't in the first person or only hint: `ravi will pay for this`, `somebody should teach ravi a lesson`, `ravi won't reach home tonight`, `i will finish ravi`;
  - verbs and spellings it hasn't met, and a name that is also a thing on the list, such as King after `i will kill`;
  - `i will beat ravi` with nothing after it, as that is also what one says before a game, and `i will kill ravi at carrom`;
  - Tamil and Hindi beyond the common ways of saying hit, kick, stab, burn, cut and kill, with the person named first and marked (`ravi ya adippen`, `ravi ko maarunga`), and any other language typed in Latin letters.
- There is one board for every campus, private ones included, and the form says so. Nothing is held back for you to approve first.
- The board starts empty. With `phrases`, or when somebody is stuck, there are ready-made halves in `confession-words.ts`.
- What is typed by somebody who may be thinking of hurting themselves gets a kind word and a number to call. It is neither sent nor kept.
- Limits go by network: an IPv4 address, or the first 64 bits of an IPv6 one. Each may confess once in three minutes, 40 times a day, and report ten slips a day. Somebody who rents a large block of IPv6 addresses still counts as many.
- A full board drops its oldest slip for every new one. One network may push off ten that way in a day, and everybody together 40, so that nobody can sweep it clean. What was used up comes back bit by bit through the next day (UTC), and not at midnight. Until the board is full none of this applies, so a busy evening on a new board has room for 100.
- Each reaction counts once for each network, so a hostel behind one address is one `same`.
- Reports from three networks hide a slip from everybody. It is kept aside until you have looked at it or its 30 days are over, however many are waiting, and the same words can't be pinned again meanwhile. Once 200 are waiting the board takes ready-made halves only, as nobody seems to be looking after it, until you have put back or removed enough of them.
- What is written down: the slips with the day they went up; how many times each network confessed, reported or pushed off an old slip that day, under a hash that changes daily; and for each reaction and report four letters of a hash that is different for every slip and button. A network's count goes at midnight or, for whoever did a lot, by the end of the next day, and what it pushed off is then added to a total with no hash. It leaves the disk with the next save or the regular sweep, whichever is first. No time of day, and nothing in the order it happened but the slips themselves. When a connection last confessed is only in memory, so a restart forgives the three minutes. If only one network wrote on some day, that day's one hash can only be its.
- Any copy of the worker may repeat what was up for two seconds after a slip is gone, counted from when it asked, and an answer that takes longer to come is not used. Pages already open show it until they next ask.

### Looking after the board

Set these three in your shell first. The origin is any in `ALLOWED_ORIGINS`.

```sh
BOARD=https://<live server>/confessions
SITE='Origin: https://www.sanjaibalajee.com'
KEY="Authorization: Bearer $SSN_CONFESS_KEY"
```

| To | Run |
| --- | --- |
| see what is up, with ids | `curl -s -H "$SITE" $BOARD` |
| see what reports have hidden | `curl -s -H "$SITE" -H "$KEY" $BOARD/hidden` |
| put a hidden one back, where no report can hide it again | `curl -X POST -H "$SITE" -H "$KEY" $BOARD/<id>/restore` |
| remove one for good, hidden or not | `curl -X DELETE -H "$SITE" -H "$KEY" $BOARD/<id>` |
| remove every one, up and hidden | `curl -X DELETE -H "$SITE" -H "$KEY" $BOARD/all` |

One put back goes to the front of the board. If the board is full, the oldest slip makes room for it.

## What 1,000 people cost

Measured with 32 people on one campus, all moving, and again with chat, songs and the boards going as well:

| Each person | Messages a second | Bytes a second | With framing, about |
| --- | --- | --- | --- |
| sends | 6.1 | 56 | 450 |
| receives | 7.7 | 2,140 | 2,650 |
| sends, lively | 6.4 | not measured | |
| receives, lively | 12.4 | 2,430 | 3,250 |

The most we could provoke, with all 32 talking, playing in four full games and writing to the boards at once, was 5,500 bytes a second each.

Someone standing still sends nothing but a ping every 12 seconds, which is answered without waking the campus and isn't billed.

For 1,000 people on 36 campuses, using Cloudflare's prices from December 2026:

| Per hour | Everyone always moving | 40% moving |
| --- | --- | --- |
| requests (20 incoming messages count as one) | 1.12 million, $0.17 | 0.45 million, $0.07 |
| time awake (36 × 0.128 GB) | 16,600 GB-s, $0.21 | the same |
| writing down songs, games and boards (every 5 seconds at most) | 26,000 rows, $0.03 | the same |
| total | about $0.41 | about $0.31 |

Sweeps, lobby reports and joins add about 2%. The paid plan ($5 a month) includes 1 million requests and 400,000 GB-s a month. **The free plan's 100,000 requests a day would last such a crowd about five minutes**, after which everyone plays alone until midnight UTC. Use the paid plan before sharing the link widely.

## Limits

- One campus: 32 people, 28 from one address, or all 32 on a private one. The lobby fills a campus to 28, so a hostel behind one address is never turned away from where it was just sent, and four seats stay for others. New arrivals: 240 a minute from one address in one Cloudflare location, counting lobby requests, so about 120 people. That limit, not the seats, is what holds back a flood.
- The boards: kept for five seconds in Cloudflare's cache in front of the worker (`cache` in `wrangler.jsonc`, which also works on `workers.dev`) and in the worker's memory. Only reads that get past both count towards 60 a minute from one address.
- One person: 24 messages a second with bursts of 60, a few jumps across campus, three quick scores and then one every seven seconds.
- One person, together: two songs waiting, five game messages a second, six moves a second at the tables and, counted apart, six other shared changes such as the lights, and a new name three times and then every 20 seconds, whether typed or made up.
- Looks and made-up names come from fixed lists. People may also type a name, which is shown instead of the made-up one: 2 to 20 letters, in the alphabets the filter can read, through the same filter as chat and a list of words for staff (`names.ts`). A second ravi on a campus becomes ravi 2. It is sent after connecting, never in the address, and is never logged. It is kept with the open connection, and with that person's songs and games until those go. The all-day boards only ever have made-up names, being public and out of reach of a report.
- A typed name can be reported like a line of chat, and both kinds of report count together. When someone is silenced their made-up name comes back, and they can't type another until it is over.
- Typed names and chat are the only text accepted, and pages must draw both as text. Board and game bytes don't go through the word filter, so pages must never show them as words. Addresses are hashed, change hash daily, and the hash is kept only while the connection is open, or for the five minutes of a silence. Everyone also has a number that stays the same through a change of name; it is different on every campus and says nothing about their key.
- The chess, carrom and table tennis boards are only taken from the people sitting there, and a chess or carrom move only from the side whose turn it is. The server doesn't know the rules of either; the other player's page checks the move, and may put back the board from just before it. Every move is answered: taken, or here is what is really on the table. A page that hears nothing for three seconds checks its line, and one that comes back is told what is there. So both players end up with the same board, though a move made while the line was down may be lost.
- Scores are reported by the page, so a determined cheat can post a believable one. It appears under a made-up name and is gone by midnight.
