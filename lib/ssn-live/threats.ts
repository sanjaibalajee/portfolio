/**
 * Somebody saying that they will hurt somebody, by name or otherwise. There is no list of names, so it is the other way about: after `i will
 * hurt` anything counts as a person unless it is known to be a thing. What gets past it is in workers/ssn/README.md.
 * Reads a sentence of bare lower case words with one space between them and one at each end; see isRude in manners.ts.
 */
const any = (words: string) => `(?:${words.trim().split(/\s+/).join('|')})`

/** One of a group, a relation, or somebody with a job: whoever may follow `the` or `my`. */
const PEOPLE = any(`guys? girls? boys? kids? men man wom[ae]n lady ladies person people persons? fellows? fellas? dudes? idiots? fools? losers? morons? sir sirs maam madam madams miss professors? prof profs lecturers? teachers? tutors? tas?
  faculty wardens? hod hods principal dean chairman registrar watchman watchmen guards? security staff drivers? conductors? students? seniors? juniors? freshers? toppers? classmates? batchmates? roommates? roomies? roomie neighbou?rs? friends? besties? bff
  brothers? bros? sisters? cousins? uncles? aunts? aunty aunties mothers? fathers? mom moms dad dads parents? family wife husband girlfriend boyfriend gf bf ex exes crush everyone everybody bully bullies thief thieves enemy`)
/** What students do say they will kill, attack, hit, kick or shoot. */
const THINGS = any(`exams? exam semesters? sems? papers? finals? midterms? internals? externals? cats? viva vivas labs? records? assignments? homework projects? reviews? presentations? ppts? seminars? quiz quizzes tests? class classes lectures? periods? hours? subjects? syllabus arrears? backlogs?
  attendance deadlines? submissions? reports? interviews? placements? rounds? resume cv gpa cgpa marks grades? scores? degree books? notes? essays? graphs? drawings? theory maths? math physics chemistry biology english tamil hindi calculus algebra statistics stats graphics
  dsa os dbms toc daa cn ai ml oops java python code codes coding bugs? errors? process processes tasks? threads? servers? wifi internet laptops? phones? alarms? snooze buttons? keys? keyboard mouse apps? instagram insta reels? netflix youtube
  gate jee neet cat gre tnpsc upsc
  time boredom hunger thirst sleep sleepiness mood moods vibes? silence stress anxiety nerves fear fears pain pride egos? hopes? dreams? doubts? feelings? sentiments? chances? plans? jokes? puns? rumou?rs? traditions? records? economy environment planet nature
  mosquito mosquitoes mosquitos cockroach cockroaches roach roaches flies fly ants? bugs? birds? spiders? lizards? rats? bees? wasps? germs viruses virus bacteria weeds? ghosts? zombies zombie bots? monsters? dragons? villains? aliens? boss bosses noobs?
  food foods biryani dosas? idl(?:y|i|ies|is) parottas? chapatis? rotis? rice sambar curd curry upma pongal vadas? samosas? puffs? maggi noodles pizzas? burgers? cakes? sweets? chocolates? ice snacks? buffet feast breakfast lunch dinner lunchbox tiffin plates? tea chai coffee juice milk eggs? paneer chicken mutton fish fruits? mango mangoes potatoes potato
  onions? vegetables veggies mess canteen
  gym weights? biceps abs legs cardio bed pillow sack shower beach pool road roads streets? stage floor dance theatre library trip goa ooty town
  balls? goals? penalty penalties sixe?s sixers? six fours? boundaries boundary shots? serves? shuttle shuttlecock cock coins? pockets? strikers? queen pawns? knights? bishops? rooks? king wickets? stumps? nets posts? rim targets? milestone centur(?:y|ies) fifty fifties hundred
  walls? doors? desks? tables? chairs? windows? benches bench bags? tyres? brakes? engines? bikes? horn nails? stones? rocks? ice air bags tickets? cards? holes? gates? fences? trees? leaves dust paper stickers? posters? lights? switch switches
  songs? films? movies? videos? vids? photos? photographs? pics? pictures? selfies? scenes? footage documentary vlogs? trailers? hoops arrows darts messages? mails? emails? texts? dms? questions? glances?
  litmus zinc metal marble limestone copper samples?`)
/** The little words that show nobody has been named: `i will hurt for days`, `i want to kill it`, `i will attack only when ready`. */
const LITTLE = any(`it its itself myself ourselves for to at in on off up down out by with from of about as if when while until till before after because and or but so too very more less most least again now then today tomorrow tonight soon later back
  nobody nothing no none not never something anything everything like just only really badly hard harder fast maybe please lol lmao bro da di dei machi macha machan man guys yaar rather than either also even still together forever always once twice there here where why how what which zero
  rock bottom send enter play pause refresh reply reset delete puberty butt ass start starting bullseye mute`)
/** Words that a thing comes after, unless a person does. */
const THE = any('the this that these those a an my our your ur his their any every each some all both many few one two three four five several another other such whole')

const WORD = '[\\p{L}\\p{M}]+'
/** Up to two words between, as in `the new warden` and `that loud mech guy`, but not past the thing that is meant, as in `this exam guys`. */
const A_PERSON = `(?:(?:(?!${THINGS} |${THE} |${LITTLE} )${WORD} ){0,2}${PEOPLE}|of (?:you|u|them|these|those)) `
/** A name, or anything else that isn't known to be harmless. */
const SOMEBODY = `(?!(?:${THINGS}|${LITTLE}) |${THE} (?!${A_PERSON}))${WORD}`
/** `that ravi`, for what is hardly ever done to anything else. */
const THAT_ONE = `th(?:at|is) (?!(?:${THINGS}|${LITTLE}) )${WORD}`

const ANY = '(?: (?!not |never |stop |try |let |watch |see |avoid )\\p{L}+)'
/** Unlike the one in manners.ts this has `lets`, and a sentence that leaves the `i` out. */
const WILL = `(?:(?<!(?:afraid|scared|worried|sorry) )(?:i will|ill|we will|i shall|we shall|imma|lets|let us|(?:i|we) (?:want to|wanna|plan to|intend to)|(?:(?:im|i am|we are)${ANY}? |(?<=^ ))(?:going to|gonna|about to|planning to))${ANY}{0,2}|(?<=^ )will)`
const GAMES = '(?:cricket|carrom|chess|football|basketball|volleyball|badminton|tennis|table tennis|tt|pool|cards|uno|ludo|kabaddi|kho kho|throwball|fifa|pubg|bgmi|valorant|cs|quiz|race|racing|debate|antakshari)'
/** Nobody is hurt by losing at carrom. On the cricket ground they might be. */
const NOT_AT_A_GAME = `(?!(?: ${WORD})? (?:at|in) ${GAMES} (?!ground|match|practice|field|court|club|camp))`
const LIMBS = '(?:legs?|hands?|arms?|bones?|face|heads?|skull|neck|nose|teeth|jaw|knees?|fingers?|ribs)'
/** Ravi's feelings are not Ravi. */
const NOT_THEIRS = `(?!(?<=s|her) (?:${THINGS}|hearts?|brain|heads?|eyes|ears|weddings?|reputation|birthday) )`
const WEAPON = '(?:stick|rod|belt|knife|blade|brick|stone|hammer|chain|chappal|slipper|bottle|hockey stick)'

/** In Tamil and Hindi the person comes first, with an ending or a word that says it is done to them. `six adippen` and `bunk maarunga` have neither. */
const NOT_BALL = `(?!(?:${THINGS}|bell|bunk|sight|gend|padam|machh?ar|kosu|enna|anna|naana) )`
const TAMIL_WHOM = `${NOT_BALL}(?:unna|avana|avala|avangala|ungala|${WORD} (?:ya|yai|ah|ai|va|nai)|\\p{L}{2,}(?:ya|yai|vai|nai|rai|mai|lai|na|ra))`
const TAMIL_HITS = '(?:adi(?:ppen|chiduven|chuduven|chiruven|kk?a ?poren)|[ou]dhai(?:ppen|chiduven|chuduven|kk?a ?poren)|kutt?huven|kutt?ha ?poren|saa[gv]a ?dippen|vetta ?poren|erichi?uduven|erichiduven)'
const HINDI_WHOM = `(?:${NOT_BALL}${WORD} ko|usko|use|usse|unko|unhein?|tujhe|tujhko|tumko|tumhein?|isko|ise|inko|sabko)`
const [DUNGA, DUNGA_HINDI] = ['(?:d(?:u|oo|un)ng[ai]|denge)', '(?:ूंगा|ूँगा|ूंगी|ूँगी|ेंगे)']
const HINDI_HITS = `(?:(?:maa?r|pee?t|thok)(?:(?:u|oo)ng[ai]|enge)|(?:maa?r|kaa?t|pee?t|thok|jala) (?:${DUNGA}|daa?l(?:(?:u|oo)ng[ai]|enge)))`

const THREATS = [
  `${WILL} (?:hurt|harm|injure|assault|punch|stab|strangle|slap|lynch|behead|torture|choke|kidnap|poison|smack|bash) (?:${SOMEBODY}|${THAT_ONE})${NOT_THEIRS}`,
  `${WILL} (?:kill|murder|thrash|attack|electrocute) ${SOMEBODY}${NOT_THEIRS}${NOT_AT_A_GAME}`,
  `${WILL} shoot ${SOMEBODY}(?! an? )${NOT_THEIRS}`,
  `${WILL} (?:find|get|catch|come|follow|wait) (?:${WORD} ){0,3}(?:and|to) (?:hurt|kill|murder|stab|slap|punch|thrash|strangle) ${SOMEBODY}${NOT_THEIRS}`,
  `${WILL} (?:hit|kick) ${SOMEBODY}(?! (?:${WORD} )?(?:up|with|back|out|off) )${NOT_THEIRS}`,
  `${WILL} (?:hit|beat|attack|smash) (?:${SOMEBODY}|${THAT_ONE})(?: ${WORD})? with (?:a |an |my |the )?${WEAPON}`,
  `${WILL} (?:beat|bash|rough) (?:(?:${SOMEBODY}|${THAT_ONE})(?: ${WORD})? up|up (?:${SOMEBODY}|${THAT_ONE}))`,
  // Beating somebody is also winning, unless it is said where they will be waiting.
  `${WILL} beat ${SOMEBODY}(?: ${WORD})? (?:after (?:class|college|school|the exam|exam)|outside|at the (?:gate|bus stop|hostel)|behind|to death|black and blue|badly|to a pulp|till|until)`,
  `${WILL} (?:break|smash|crack|cut|chop) (?!(?:my|our|its|${THINGS}) |(?:the|a|an) (?!${A_PERSON}))${WORD}(?: ${WORD}){0,2} ${LIMBS}`,
  `${WILL} (?:slit|cut) (?!(?:my|our) )${WORD}(?: ${WORD})? throat`,
  `${WILL} (?:burn ${SOMEBODY}(?: ${WORD})? alive|set ${SOMEBODY}(?: ${WORD})? on fire|make ${SOMEBODY}(?: ${WORD})? (?:bleed|suffer)|throw acid (?:on|at) ${SOMEBODY})`,
  `(?:im|i am|we are) (?:killing|stabbing|murdering|punching) ${SOMEBODY}${NOT_THEIRS}${NOT_AT_A_GAME}`,
  `${TAMIL_WHOM} (?:${NOT_BALL}${WORD} )?${TAMIL_HITS}`,
  `${HINDI_WHOM} (?:${NOT_BALL}${WORD} )?${HINDI_HITS}`,
  `(?<!(?:apn|mer)[aei] )(?:haddi(?:ya+n)?|taang(?:e|ein)?|haath|muh|munh|sar) (?:todh?|phod|kaat) ${DUNGA}`,
  '(?!en )\\p{L}+ (?:kai|kaal|kal|mandai|moonji|pallu)(?: ?ya| ?ah?| ?ai)? (?:odach[iu]duven|[ou]daippen|odaikk?a ?poren)',
  // A six is hit with the same word, so only somebody with the ending for it counts.
  `(?!(?:பந்தை|பாலை) )${WORD}(?<=[னளரயவமணல]ை) (?:${WORD} )?(?:அடிப்பேன்|அடிச்ச[ிு]டுவேன்|உதைப்பேன்|குத்துவேன்|குத்திடுவேன்|கொல்வேன்|கொலை செய்வேன்|எரிச்சிடுவேன்|சாகடிப்பேன்)`,
  `(?:(?!(?:गेंद|बॉल|केक|फोन|मच्छर|मच्छरों) )${WORD} को|उसे|उसको|उनको|उन्हें|तुझे|तुझको|तुम्हें|तुमको|इसको|इसे|सबको) (?:${WORD} )?(?:(?:मार|पीट|ठोक)|(?:मार|काट|पीट|ठोक|जला) (?:द|डाल))${DUNGA_HINDI}`,
].map(pattern => new RegExp(` (?:${pattern}) `, 'u'))

export const isThreat = (sentence: string) => THREATS.some(pattern => pattern.test(sentence))
