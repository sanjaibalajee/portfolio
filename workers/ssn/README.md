# The live campus

Visitors to `/ssn` see each other, talk, share a jukebox, and play small games. This worker is optional: without it, or whenever it is unreachable, the page is a one-player game.

| Object | How many | Job |
| --- | --- | --- |
| `SsnCampus` | one per campus of up to 32 people | who is where, the queue of songs, open games and the shared boards |
| `SsnLobby` | one | suggests the fullest campus with space, up to 28, leaving room for friends |
| `SsnBoards` | one | today's top ten on each board, a day being a day in Chennai |
| `SsnConfessions` | one | the confession board: the newest 60 slips for 30 days |

The logic is in `lib/ssn-live` (`room.ts`, `lobby.ts`, `boards.ts`, and for the social side `chat.ts`, `manners.ts`, `jukebox.ts` and `games.ts`) and is the same code `npm run dev:ssn` runs. The lobby is only a hint. If it takes over two seconds, or four campuses in a row turn out to be full, the page picks one of a few well-known campuses, and doubles the choice each time one is full. It names the campuses that have just said no when it asks again, and when told that too many are arriving from its address it waits half a minute to a minute and a half.

## Deploy

1. `npm run ssn:worker:check` builds it without deploying.
2. Put every origin that serves the page in `ALLOWED_ORIGINS` in `wrangler.jsonc`: exact, comma separated, no trailing slash.
3. Choose what people may say with `SSN_CHAT` in the same file: `phrases` allows only the ready-made lines, `on` allows free text through the filter, `off` allows nothing. Unset means `phrases`.
4. Choose what may be pinned to the confession board with `SSN_CONFESS`: `on` allows free text through the filter, `phrases` only two ready-made halves, `off` leaves the board to be read. Unset means `on`. It has nothing to do with `SSN_CHAT`.
5. Before the board goes public, set both secrets, each to its own long random text (`openssl rand -hex 32`), and keep the first where you can find it in a hurry:
   - `npx wrangler secret put SSN_CONFESS_KEY --config workers/ssn/wrangler.jsonc`. Without it nobody, you included, can take a confession down.
   - `npx wrangler secret put ADDRESS_SALT --config workers/ssn/wrangler.jsonc`. It is mixed into address hashes. Without it anyone who gets hold of a hash can work out the address.
6. `npm run ssn:worker:deploy`, and note the address it prints.
7. Set `SSN_LIVE_URL` to that address, with `https://`, where the site is hosted.

Deploying drops every connection. Pages come back by themselves within a few seconds, to the same campus and name.

Deploy the worker together with the site. The site and the worker must share the lists in `protocol.ts`, `avatar.ts` and `setlist.ts`: an older worker refuses clothes, emotes and rides it hasn't heard of. If the bytes in `wire.ts` change, or anything leaves or moves within a list, raise `VERSION` in `protocol.ts`. Old tabs are then turned away and play alone until reloaded.

## Chat

- Nothing said is stored or logged. A line is passed on and forgotten; the campus keeps only which visitor said each of the last 200 lines, for reports.
- 140 characters, one line, one message every second and a half, twelve a minute, no repeats. No links, handles, addresses or phone numbers.
- The word filter covers English, Tamil and Hindi and the usual disguises. Its list is scrambled in `manners.ts`; edit it with `scripts/ssn/hide-words.ts`. No filter catches everything, which is why `phrases` is the default.
- Reports from three addresses, each by someone who has been on that campus for a minute and is still there, leave someone with only the ready-made lines for five minutes. So does arriving from their address in that time, for which the address's hash is kept until the five minutes are over. Reports more than 15 minutes apart don't add up. Several tabs, or a whole hostel behind one address, count as one report; anyone can still mute, and a mute follows the person through a change of name. A line counts towards this once.
- A campus code of nine letters is a private one for friends (`/ssn?with=code`). The lobby never hears of it. Anyone with the link can come in.
- The boards, songs and games are kept until a minute after the last person leaves.

## Confessions

- `SSN_CONFESS` decides, not `SSN_CHAT`. `on` takes 120 characters through the chat's filter and a few checks more: roll numbers, number plates, handles, and any alphabet but English, Tamil and Hindi, which are all the filter can read. It can't recognise a name, a true story about somebody, or an insult it hasn't met, so look at the board now and then.
- The board starts empty. With `phrases`, or when somebody is stuck, there are ready-made halves in `confession-words.ts`.
- No name, id or address is kept with a slip. Limits use an address's daily hash, dropped after a day: one confession every three minutes and 40 a day. A report keeps four letters of a hash made for that slip alone. Three from different addresses and it is gone.
- To take one down yourself you need `SSN_CONFESS_KEY`. The two commands are in the comment by the route, in `lib/ssn-live/confessions.ts`.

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
- One person, together: two songs waiting, five game messages a second, six board changes a second, and a new name three times and then every 20 seconds.
- Names and looks come from fixed lists. Chat is the only text accepted, and pages must draw it as text. Board and game bytes don't go through the word filter, so pages must never show them as words. Addresses are hashed, change hash daily, and the hash is kept only while the connection is open, or for the five minutes of a silence. Everyone also has a number that stays the same through a change of name; it is different on every campus and says nothing about their key.
- The chess, carrom and table tennis boards are only taken from the people sitting there, and a chess or carrom move only from the side whose turn it is. The server doesn't know the rules of either; the other player's page checks the move, and may put back the board from just before it. A page that has missed something is told what is really on the table and takes that.
- Scores are reported by the page, so a determined cheat can post a believable one. It appears under a made-up name and is gone by midnight.
