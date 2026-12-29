# Help build the campus

[sanjaibalajee.com/ssn](https://www.sanjaibalajee.com/ssn) is SSN College of Engineering, rebuilt to walk around in by [Sanjai Balajee](https://github.com/sanjaibalajee). It was made from maps, photos and one person's memory, so parts of it are wrong. If you studied, taught or ate there, you know something it doesn't.

It is unofficial and has nothing to do with the college.

## Without code

[Open an issue](https://github.com/sanjaibalajee/portfolio/issues/new?template=campus.yml) and say what is wrong or missing, and where. "The xerox shop is on the other side of the road" is a perfectly good issue.

Things we would like to know:

- Where the xerox shop really is. The one in the game is a guess.
- What the library entrance and issue desk look like. The reading room is modelled on photos, the way into it isn't.
- Which half of the shared block is EEE and which is Civil.
- Which months the exams fall in.
- What Rishabs, Snow Cube and Vishwas sell that isn't on their menus yet.
- Clubs, fests and habits that belong here.

Photos help. Please send only ones you took yourself, with nobody recognisable in them.

## With code

You need Node.js 22. No database and no keys.

```bash
git clone https://github.com/sanjaibalajee/portfolio.git
cd portfolio
npm ci
npm run dev                       # then open http://localhost:3000/ssn
```

If it stops with a notice about the version of Next.js, run it again.

That is the one-player game. For company, run these in two terminals:

```bash
npm run dev:ssn -- --bots 5
SSN_LIVE_URL=local npm run dev
```

Where things are:

| To change | Look in |
| --- | --- |
| what the shops sell | `lib/ssn-world/shops.ts` |
| where a building stands, and its shape | `scripts/ssn/traced/*.json`, then the steps at the top of `scripts/ssn/build-campus.mjs` |
| hidden coffees | `lib/ssn-world/coffee-spots.ts` |
| anything else in 3D | `lib/ssn-world` |
| menus, buttons and the opening screen | `app/ssn` |
| rules shared by the page and the server | `lib/ssn-live` |
| the multiplayer server | `workers/ssn` |

Good first jobs: a new dish, a new coffee spot, a building that is off by a few metres, a line of text that could be funnier. For anything big, open an issue first so that two people don't build the same hostel.

## Before you send it

```bash
npm run lint
npm run typecheck
npm run test:ssn
```

Then open a pull request saying what changed, with a before and after picture if it can be seen.

- **It has to run on a cheap phone.** Reuse the materials and shapes that are there. Don't add lights while the world is running: every shader is rebuilt and the page freezes.
- **Words are lower case, short and dry.** No emoji.
- **No real people, no religious wear, no real logos.** Nothing that makes fun of somebody who could be named.
- **Only bring in what you made or may share.** Tracing from Google Maps isn't allowed. OpenStreetMap and Esri World Imagery are what we use, and their credits stay on screen.
- **Changed what the page and server say to each other?** Raise `VERSION` in `lib/ssn-live/protocol.ts`. That includes the order of the ready-made chat lines, clothes and emotes.
