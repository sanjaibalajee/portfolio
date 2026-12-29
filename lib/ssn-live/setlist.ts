/**
 * What the open-air theatre plays when nobody has asked for anything: Apple track ids, in running order.
 * Every one was looked up on the iTunes Search API (country IN) on 28 December 2026: a song, not explicit, with a preview.
 * Sai Abhyankkar opens and comes round again at least every fourth song. Titles, pictures and previews are fetched by the page.
 */
export const SETLIST: readonly number[] = [
  1725350747, // Katchi Sera · Sai Abhyankkar
  1622420273, // Arabic Kuthu · Anirudh Ravichander, Jonita Gandhi
  943946671, // Uptown Funk · Mark Ronson, Bruno Mars
  1193701392, // Shape of You · Ed Sheeran
  1751426200, // Aasa Kooda · Sai Abhyankkar, Sai Smriti
  349285476, // Hosanna · A. R. Rahman, Vijay Prakash
  1762656732, // Die With A Smile · Lady Gaga, Bruno Mars
  1648663570, // Kesariya · Pritam, Arijit Singh
  1825113661, // Vizhi Veekura · Sai Abhyankkar, Sai Smriti
  1502968258, // Vaathi Coming · Anirudh Ravichander
  1499386265, // Blinding Lights · The Weeknd
  1702730486, // Rowdy Baby · Yuvan Shankar Raja's, sung by Dhanush and Dhee
  1848715394, // Oorum Blood · Sai Abhyankkar, Paal Dabba
  1805180359, // Golden Sparrow · G. V. Prakash Kumar
  1773452221, // APT. · ROSÉ, Bruno Mars
  1793609662, // Sithira Puthiri · Sai Abhyankkar
  599324865, // Munbe Vaa · A. R. Rahman's, sung by Naresh Iyer and Shreya Ghoshal
  1193701400, // Perfect · Ed Sheeran
  1073359419, // Tum Hi Ho · Arijit Singh
  1881837853, // Pavazha Malli · Sai Abhyankkar, Shruti Haasan
  1564309757, // Vaseegara · Harris Jayaraj's, sung by Bombay Jayashri
  1122782283, // Yellow · Coldplay
  1706427354, // Maruvaarthai · Sid Sriram, Darbuka Siva
  1842572749, // Jaalakaari · Sai Abhyankkar, Sublahshini
  1699735327, // Hukum · Anirudh Ravichander
  1468058171, // Cruel Summer · Taylor Swift
  1809501774, // Kanimaa · Santhosh Narayanan
  6804643315, // Radhimaa · Sai Abhyankkar, Sai Smriti
  980176951, // Mental Manadhil · A. R. Rahman, Jonita Gandhi
  578054244, // Just the Way You Are · Bruno Mars
  1070912815, // Ilahi · Pritam, Arijit Singh
  1848715399, // Singari · Sai Abhyankkar, Sai Smriti
  520549421, // Why This Kolaveri Di · Anirudh Ravichander, Dhanush
  829910927, // A Sky Full of Stars · Coldplay
  1848715400, // Nallaru Po · Sai Abhyankkar, Tippu
  1702691746, // Thalli Pogathey · A. R. Rahman, Sid Sriram
  1552791427, // Love Story (Taylor's Version) · Taylor Swift
  1169015785, // Channa Mereya · Pritam, Arijit Singh
  6824473553, // Veezha Veera · Sai Abhyankkar, Tippu
  1705952066, // Chaleya · Anirudh Ravichander, Arijit Singh
  293940095, // Nenjukkul Peidhidum · Harris Jayaraj, Hariharan
  1772263408, // Hey Minnale · G. V. Prakash Kumar
]

/** Sai Abhyankkar's own songs in the setlist, in the order they come up. */
export const LEAD: readonly number[] = [
  1725350747, 1751426200, 1825113661, 1848715394, 1793609662, 1881837853, 1842572749, 6804643315, 1848715399, 1848715400, 6824473553,
]

/** Quick picks for the panel. One with `picks` shows those songs as they are; the rest are searched for by name. */
export type Chip = { name: string; query: string; picks?: readonly number[] }
export const CHIPS: readonly Chip[] = [
  { name: 'sai abhyankkar', query: 'sai abhyankkar', picks: LEAD },
  { name: 'anirudh', query: 'anirudh ravichander' },
  { name: 'a. r. rahman', query: 'a.r. rahman' },
  { name: 'yuvan', query: 'yuvan shankar raja' },
  { name: 'harris jayaraj', query: 'harris jayaraj' },
  { name: 'sid sriram', query: 'sid sriram' },
  { name: 'arijit singh', query: 'arijit singh' },
  { name: 'pritam', query: 'pritam' },
  { name: 'bruno mars', query: 'bruno mars' },
  { name: 'ed sheeran', query: 'ed sheeran' },
  { name: 'the weeknd', query: 'the weeknd' },
  { name: 'coldplay', query: 'coldplay' },
  { name: 'taylor swift', query: 'taylor swift' },
]

/** Milliseconds a song holds the stage (Apple's previews run thirty seconds) and the pause before the next. */
export const SONG_MS = 30000
export const GAP_MS = 1500
/** How many songs may wait in the queue. */
export const QUEUE_MOST = 20

/**
 * The setlist song for a moment on the shared clock, for when nobody has picked anything:
 * everyone who asks at the same time gets the same song at the same second, with no state kept anywhere.
 */
export function ambientAt(now: number): { track: number; by: string; startedAt: number } {
  const slot = SONG_MS + GAP_MS
  const turn = Math.floor(now / slot)
  return { track: SETLIST[((turn % SETLIST.length) + SETLIST.length) % SETLIST.length], by: '', startedAt: turn * slot }
}
