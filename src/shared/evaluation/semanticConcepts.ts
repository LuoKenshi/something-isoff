import type { SemanticExtractionResult } from './naturalLanguageTypes.ts';
import {
  analyzeObservation,
  lexicalClauseVariants,
} from './structuredObservation.ts';
import {
  deriveObservationConcepts,
  deniesConcept,
} from './observationConcepts.ts';
import {
  normalizeReportText,
  resolveContextualPronouns,
} from './textNormalization.ts';

type ConceptPatternRule = {
  readonly concept: string;
  readonly patterns: readonly RegExp[];
  readonly negatable?: boolean;
};

const OBJECT_MENTION_PATTERNS: readonly (readonly [string, RegExp])[] = [
  ['mirror', /\bmirror\b|\breflection\b/],
  ['clock', /\bclock\b|\bwall clock\b|\bhands?\b|\btimepiece\b/],
  [
    'television',
    /\btelevision\b|\bchannel_zero\b|\bchannel\b|\bscreen\b|\bbroadcast\b/,
  ],
  ['lamp', /\blamp\b|\blight\b|\bbulb\b/],
  ['wardrobe', /\bwardrobe\b/],
  ['door', /\bdoor\b|\bdoorway\b|\bhallway\b|\bexit\b|\bthreshold\b/],
  ['window', /\bwindow\b|\bhills?\b|\brooftops?\b|\bsky\b/],
  ['bed', /\bbed\b|\bpillow\b/],
  ['desk', /\bdesk\b|\bmug\b|\bcup\b/],
  ['chair', /\bchair\b/],
  ['notebook', /\bnotebook\b|\blog\b|\bentries\b|\bentry\b/],
];

// Only explicit physical nouns can repair a selection. Relational objects and
// pronouns still use the player's selected context.
export function reportSubject(text: string, selected: string): string {
  const names = new Set<string>();
  for (const match of text
    .toLowerCase()
    .matchAll(
      /\b(mirror|clock|television|screen|tv|lamp|wardrobe|door|window|bed|pillow|desk|chair|notebook|book|mug)\b/g
    )) {
    const noun = match[0];
    names.add(
      ['notebook', 'book', 'mug'].includes(noun)
        ? selected === 'notebook'
          ? 'notebook'
          : 'desk'
        : noun === 'tv' || noun === 'screen'
          ? 'television'
          : noun === 'pillow'
            ? 'bed'
            : noun
    );
  }
  if (
    names.size !== 1 ||
    selected === 'room' ||
    /\b(?:shadow|reflection)\b/i.test(text)
  )
    return selected;
  return [...names][0] ?? selected;
}

const CONCEPT_RULES: readonly ConceptPatternRule[] = [
  // Subjects
  {
    concept: 'reflection_subject',
    patterns: [
      /\breflection\b/,
      /\bmirror\s+(?:image|person|man|guy|woman|girl|figure|self|me|double|clone|copy)\b/,
      /\b(?:guy|person|man|woman|figure|double|clone|someone)\s+in\s+(?:the\s+)?mirror\b/,
      /\bother\s+(?:me|you|self|guy|person)\b/,
      /\bmy\s+(?:image|double|copy)\b/,
    ],
  },
  {
    concept: 'mirror_frame_subject',
    patterns: [
      /\bmirror\s+frame\b/,
      /\bframe\s+of\s+(?:the\s+)?mirror\b/,
      /\bwhole\s+mirror\b/,
      /\bmirror\s+(?:slid|shifted|moved)\s+(?:across|along|on|off)\s+(?:the\s+)?wall\b/,
    ],
  },
  { concept: 'mirror_subject', patterns: [/\bmirror\b/] },
  {
    concept: 'clock_subject',
    patterns: [
      /\bclock\b/,
      /\btimepiece\b/,
      /\bdial\b/,
      /\bsecond\s+hand\b/,
      /\bminute\s+hand\b/,
      /\bhour\s+hand\b/,
      /\bhands\b/,
      /\btime\b/,
    ],
  },
  {
    concept: 'tv_subject',
    patterns: [
      /\btelevision\b/,
      /\bscreen\b/,
      /\bbroadcast\b/,
      /\bfeed\b/,
      /\bchannel\b/,
      /\bchannel_zero\b/,
    ],
  },
  {
    concept: 'lamp_subject',
    patterns: [/\blamp\b/, /\blight\s*source\b/, /\bbulb\b/],
  },
  {
    concept: 'shadow_subject',
    patterns: [/\bshadows?\b/, /\bdark\s+(?:outline|patch|silhouette|shape)\b/],
  },
  { concept: 'wardrobe_subject', patterns: [/\bwardrobe\b/] },
  {
    concept: 'door_subject',
    patterns: [
      /\bdoor\b/,
      /\bdoorway\b/,
      /\bhallway\b/,
      /\bthreshold\b/,
      /\bexit\b/,
    ],
  },
  {
    concept: 'window_subject',
    patterns: [
      /\bwindow\b/,
      /\bhills?\b/,
      /\brooftops?\b/,
      /\bsky\b/,
      /\boutside\b/,
      /\bworld\b/,
      /\blands?cape\b/,
      /\bbuildings?\b/,
      /\bground\b/,
    ],
  },
  {
    concept: 'pillow_subject',
    patterns: [
      /\bpillow\b/,
      /\bbed\b/,
      /\bunder\s+(?:the\s+)?pillow\b/,
      /\bunderneath\b/,
    ],
  },
  {
    concept: 'bed_subject',
    patterns: [
      /\bbed\b/,
      /\bpillow\b/,
      /\bblanket\b/,
      /\bsheet\b/,
      /\bmattress\b/,
      /\bduvet\b/,
      /\bcovers\b/,
    ],
  },
  {
    concept: 'desk_subject',
    patterns: [
      /\bdesk\b/,
      /\bnotebook\b/,
      /\bbook\b/,
      /\bmugs?\b/,
      /\bcups?\b/,
      /\bpages?\b/,
    ],
  },
  {
    concept: 'note_subject',
    patterns: [
      /\bnote\b/,
      /\bmessages?\b/,
      /\bpaper\b/,
      /\bslip\b/,
      /\bletter\b/,
      /\bwriting\b/,
      /\bwords\b/,
      /\btext\b/,
    ],
  },
  {
    concept: 'desk_items_subject',
    patterns: [
      /\b(?:notebook|book)\b/,
      /\bmugs?\b/,
      /\bcups?\b/,
      /\bdesk\s+(?:items|objects|things|stuff|notebook|mug|cup)\b/,
      /\b(?:items|objects|things|stuff)\s+(?:on|atop)\s+(?:the\s+|top\s+of\s+the\s+)?desk\b/,
      /\bnotebook\s+and\s+(?:mug|cup)\b|\b(?:mug|cup)\s+and\s+notebook\b/,
      /\bobjects?\s+rearrang(?:e|ed|es|ing)\b/,
      /\bitems?\s+swap(?:s|ped|ping)?\b/,
      /\bstuff\b.{0,20}\b(?:desk|switched|swapped|rearranged)\b/,
    ],
  },
  {
    concept: 'desk_whole_moved',
    patterns: [
      /^(?:(?:i (?:saw|noticed)|then) )?(?:the |my )?desk (?:itself )?moved\b/,
    ],
  },
  { concept: 'chair_subject', patterns: [/\bchair\b/] },
  {
    concept: 'notebook_subject',
    patterns: [
      /\bnotebook\b/,
      /\blog\b/,
      /\bentry\b/,
      /\bentries\b/,
      /\brecord\b/,
      /\bnote\b/,
    ],
  },

  // Relational & behavioral concepts
  {
    concept: 'not_copying',
    patterns: [
      /\b(?:reflection|image|double)\b.{0,16}\bnot mov(?:e|ing)\b.{0,18}\b(?:while|when|as) i (?:move|walk)/,
      /\bnot\s+(?:copy|copying|mimic|mimicking|mirroring|mirror|matching|following)\b/,
      /\bstopped\s+(?:copying|following|mirroring|mimicking)\b/,
      /\bdoes\s+not\s+(?:copy|follow|mimic|match|mirror)\b/,
      /\bdid\s+not\s+(?:copy|follow|mimic|match|mirror)\b/,
      /\brefused\s+to\s+(?:copy|follow|mimic|mirror)\b/,
      /\bbroke\s+synchronization\b|\bout\s+of\s+sync\b|\bnot\s+in\s+sync\b/,
      /\bdoing\s+(?:something\s+different|its\s+own\s+thing|his\s+own\s+thing)\b/,
      /\b(?:acted|acts|moved|moves)\s+differently\b|\bdifferently\s+from\b/,
      /\bopposite\s+of\s+(?:me|what\s+i)\b/,
      /\bmismatch\b/,
    ],
  },
  {
    concept: 'independent_action',
    patterns: [
      /\bindependent(?:ly)?\b/,
      /\bact(?:s|ed|ing)?\s+(?:independently|alone)\b/,
      /\bmoves?\s+(?:alone|independently)\b/,
      /\bmoved\s+(?:alone|independently)\b/,
      /\bkept\s+(?:moving|going)\b/,
      /\bstill\s+moving\b/,
      /\bwaving\b/,
      /\bwaved\b/,
      /\bwave\b/,
      /\braised\s+(?:(?:an?|its|his|her)\s+)?(?:arm|hand)\b/,
      /\blifted\s+(?:(?:an?|its|his|her)\s+)?(?:arm|hand)\b/,
      /\b(?:reflection|double|other\s+me|figure|mirror)\b.{0,22}\b(?:took\s+off|walk(?:ed|s|ing)?\s+(?:around|away|alone|independently))\b/,
      /\bmoved\s+(?:without\s+me|when\s+i\s+was\s+not|while\s+i\s+stood)\b/,
      /\bwithout\s+me\s+(?:moving|doing)\b/,
      /\btakes?\s+steps\b/,
    ],
    negatable: true,
  },
  {
    concept: 'player_still',
    patterns: [
      /\bi\s+stopped\b/,
      /\bwhen\s+i\s+(?:was\s+)?still\b/,
      /\bstanding\s+still\b/,
      /\bstood\s+still\b/,
      /\bstayed?\s+put\b/,
      /\bi\s+(?:was|am|did)\s+not\s+mov(?:e|ing)\b/,
      /\bi\s+(?:never|did\s+not)\s+(?:waved?|mov(?:e|ed))\b/,
      /\bwithout\s+me\s+moving\b/,
    ],
  },
  {
    concept: 'reflection_missing',
    patterns: [
      /\bno\s+reflection\b/,
      /\bdisappeared?\s+from\s+(?:the\s+)?mirror\b/,
      /\breflection\s+(?:has\s+)?(?:disappeared|vanished|gone)\b|\b(?:disappeared|vanished)\b/,
      /\bmissing\s+reflection\b/,
      /\binvisible\b/,
      /\bempty\s+mirror\b|\bmirror\s+(?:is\s+)?empty\b|\bempty\s+room\s+where\s+i\s+should\s+be\b/,
      /\bnot\s+(?:in|showing\s+in)\s+(?:the\s+)?mirror\b/,
      /\b(?:do|does|did)\s+not\s+(?:show|reflect)\s+(?:me|anyone|a\s+reflection|my\s+reflection|the\s+character)\b/,
      /\bno\s+(?:one|body|person|character)\s+in\s+(?:the\s+)?mirror\b/,
      /\bno\s+image\s+of\s+(?:me|myself)\b/,
      /\bcan\s+not\s+see\s+(?:myself|my\s+reflection)\b/,
      /\bno\s+character\b/,
    ],
  },
  {
    concept: 'delayed_reflection',
    patterns: [
      /\bdelay(?:ed|s|ing)?\b/,
      /\blag(?:s|ged|ging)?\b/,
      /\breplay(?:s|ed|ing)?\b/,
      /\bcopies\s+(?:me|my\s+movements?)\s+(?:late|later|after)\b/,
      /\brepeats?\s+(?:me|my\s+movements?|after)\b/,
      /\bafter\s+(?:a\s+while|a\s+few\s+seconds?|several\s+seconds?|a\s+moment)\b/,
      /\bafter\s+i\s+(?:did|moved|waved|stopped|finished)\b/,
      /\b(?:seconds?|beats?)\s+(?:late|later|behind|after)\b/,
      /\bcatches?\s+up\b/,
    ],
    negatable: true,
  },
  {
    concept: 'wrong_appearance',
    patterns: [
      /\bhat\b|\bcrest\b|\bcap\b|\bhood\b/,
      /\boutfit\b|\bclothes\b|\bclothing\b|\bjacket\b|\bappearance\b/,
      /\bdressed\s+differently\b/,
      /\bwearing\s+(?:something\s+else|different|a\s+hat|another|red|crimson)\b/,
      /\bwearing\s+(?:a\s+|an\s+)?(?:coat|jacket|hat|outfit|clothes)\s+i\s+(?:did|do)\s+not\s+put\s+on\b/,
      /\bdifferent\s+(?:outfit|clothes|clothing|appearance|head|shape|hat|silhouette|coat|look|color|person)\b/,
      /\bwrong\s+(?:outfit|clothes|appearance|hat|silhouette|coat)\b/,
      /\bhead\s+shape\b/,
    ],
    negatable: true,
  },
  {
    concept: 'figure_behind',
    patterns: [
      /\bbehind\s+(?:me|my\s+back|us|my\s+reflection|the\s+reflection)\b/,
      /\bstanding\s+behind\b/,
      /\bsomeone\s+(?:else\s+)?behind\b/,
      /\banother\s+(?:person|figure|silhouette)\s+(?:is\s+)?behind\b/,
      /\bsecond\s+(?:person|figure|silhouette)\s+(?:is\s+)?(?:behind|in\s+(?:the\s+)?mirror)\b/,
      /\bfigure\s+(?:standing\s+)?behind\b/,
    ],
    negatable: true,
  },
  {
    concept: 'time_backward',
    patterns: [
      /\bbackwards\b/,
      /\brevers(?:e|ed|es|ing)\b/,
      /\bcounting\s+down\b/,
      /\bgoing\s+back\b/,
      /\brunning\s+back\b/,
      /\bticking\s+back\b/,
      /\bturns?\s+left\b/,
      /\bgoing\s+left\b/,
      /\bearlier\s+and\s+earlier\b/,
      /\brewinding\b/,
    ],
    negatable: true,
  },
  {
    concept: 'time_forward',
    patterns: [/\bforwards?\b/, /\bnormal\s+direction\b/, /\bclockwise\b/],
  },
  {
    concept: 'time_frozen',
    patterns: [
      /\bfrozen\b/,
      /\bfreez(?:e|es|ing)\b/,
      /\bstuck\b/,
      /\b(?:stops?|quits?)\s+ticking\b/,
      /\bstopped(?:\s+ticking)?\b(?!\s+(?:copying|moving me|looking|watching|turning|working on))/,
      /\bnot\s+ticking\b/,
      /\bhands?\s+(?:are\s+)?(?:not\s+moving|stopped|still|frozen|paus(?:e|es|ed|ing))\b/,
    ],
  },
  {
    concept: 'time_fast_or_slow',
    patterns: [
      /\btoo\s+(?:fast|quick|quickly|slow|slowly)\b/,
      /\bspinning\s+fast\b/,
      /\bspeeding\s+up\b/,
      /\bslowing\s+down\b/,
      /\baccelerates?\b/,
      /\brace(?:s|d|ing)\b/,
    ],
  },
  {
    concept: 'channel_zero_ref',
    patterns: [
      /\bchannel_zero\b/,
      /\bunlisted\b/,
      /\bextra\s+feed\b/,
      /\bhidden\s+feed\b/,
      /\bcycled\b/,
    ],
  },
  {
    concept: 'shows_bedroom',
    patterns: [
      /\b(?:a|an|same|this|the|my|our|identical|exact|familiar)\s+(?:very\s+|exact\s+|own\s+|same\s+)?(?:bedroom|room|interior)\b/,
      /\bbedroom\s+itself\b/,
      /\blooks?\s+back\s+(?:in|into|at)\s+(?:the\s+)?(?:bedroom|room)\b/,
      /\binside\s+(?:a|this|the|my|our)\s+(?:very\s+)?room\b/,
      /\bcamera\s+(?:in|of|inside)\s+(?:the\s+)?(?:room|bedroom)\b/,
      /\bview\s+(?:of|back\s+into)\s+(?:the\s+|this\s+)?(?:bedroom|room)\b/,
      /\bshows?\s+(?:a\s+|an\s+|the\s+|this\s+|our\s+)?(?:very\s+|exact\s+)?(?:bedroom|room)\b/,
      /\bshowing\s+(?:a|the|this|my|our)\s+(?:bedroom|room)\b/,
    ],
  },
  {
    concept: 'second_figure',
    patterns: [
      /\bsecond\s+(?:figure|person|character|entity|human|being|man|woman|silhouette|one)\b/,
      /\banother\s+(?:person|figure|character|entity|human|being|creature|man|woman|silhouette|guy|one|version|body)\b/,
      /\bother\s+(?:person|figure|character|entity|guy)\b/,
      /\bsomeone\s+else\b/,
      /\bsomebody\s+else\b/,
      /\bdark\s+(?:figure|person|entity|silhouette)\b/,
      /\b(?:a|an|another|unexplained|unknown|strange)\s+silhouette\b/,
      /\bshadow\s+(?:person|figure|entity|man)\b/,
      /\bintruder\b/,
      /\bstranger\b/,
      /\bversion\s+of\s+me\b|\bduplicate\s+(?:player|person|character)\b/,
      /\btwo\s+(?:people|figures|persons|entities|characters|of\s+us)\b/,
      /\bextra\s+(?:person|figure|entity|human|character|one)\b/,
      /\bsomeone\s+(?:standing|watching|near)\b/,
    ],
  },
  {
    concept: 'tv_future_or_power',
    patterns: [
      /\bfuture\b/,
      /\btomorrow\b/,
      /\bturns?\s+(?:itself\s+)?on\b/,
      /\bwont\s+turn\s+off\b/,
      /\bcan\s+not\s+turn\s+off\b/,
      /\brefuses\s+to\s+turn\s+off\b/,
    ],
  },
  {
    concept: 'tv_frozen_room',
    patterns: [
      /\bfrozen\s+(?:room|image|picture|frame|feed|camera|snapshot|screen)\b/,
      /\b(?:picture|image|feed|screen|broadcast|room)\b.{0,22}\b(?:is\s+)?(?:frozen|stuck|paused|still)\b/,
      /\bdoes\s+not\s+update\b|\bnot\s+updating\b|\bnever\s+updates\b/,
      /\b(?:old|earlier|past|previous)\s+(?:moment|snapshot|picture|image|position|state|frame)\b/,
      /\bstopped\s+(?:updating|changing)\b/,
    ],
    negatable: true,
  },
  {
    concept: 'tv_missing_furniture',
    patterns: [
      /\bmissing\b/,
      /\b(?:empty\s+space\s+where\s+(?:it|the\s+\w+)\s+belongs)\b/,
      /\b(?:in|on)\s+(?:the\s+)?(?:television(?:\s+picture)?|screen|broadcast|feed)\b.{0,28}\b(?:gone|missing|absent)\b/,
      /\b(?:is|are|was)\s+not\s+(?:on|in)\s+(?:the\s+)?(?:screen|television|broadcast|feed)\b/,
      /\bnot\s+(?:visible|there|shown)\s+(?:on|in)\s+(?:the\s+)?(?:screen|television|broadcast)\b/,
      /\bgone\s+(?:from|on)\s+(?:the\s+)?(?:screen|television|broadcast)\b/,
      /\bno\s+(?:bed|wardrobe|desk|furniture)\s+(?:on|in)\s+(?:the\s+)?(?:screen|television|broadcast)\b/,
    ],
  },
  {
    concept: 'tv_still_on_when_off',
    patterns: [
      /\bstill\s+(?:showing|broadcasting|playing|displaying|on|lit|running|got\s+a\s+picture)\b/,
      /\bwhile\s+(?:it\s+is\s+)?(?:powered\s+)?off\b.{0,24}\b(?:picture|broadcast|showing|displaying|screen|on|lit)\b/,
      /\beven\s+(?:when|after|though)\s+(?:it\s+is\s+)?(?:turned\s+|switched\s+|powered\s+)?off\b.{0,24}\b(?:picture|broadcast|showing|displaying|screen|on|lit)\b/,
      /\bpower\s+(?:is\s+)?off\b.{0,24}\b(?:still|picture|image|screen|showing|broadcasting)\b/,
      /\b(?:off|unpowered)\b.{0,20}\bstill\s+(?:showing|broadcasting|lit|playing|on|visible|picture)\b/,
    ],
    negatable: true,
  },
  {
    concept: 'clock_skips_minutes',
    patterns: [
      /\bskip(?:s|ped|ping)?\b/,
      /\bjump(?:s|ed|ing)?\s+(?:ahead|forward|minutes|time)?\b/,
      /\bleap(?:s|ed|ing)?\b/,
      /\blost\s+minutes\b/,
      /\bminutes\s+(?:ahead|forward|at\s+once)\b/,
    ],
    negatable: true,
  },
  {
    concept: 'clock_two_times',
    patterns: [
      /\btwo\s+(?:sets\s+of\s+hands|times|different\s+times|clocks|hour\s+hands|minute\s+hands)\b/,
      /\bfour\s+hands\b/,
      /\bextra\s+(?:set\s+of\s+hands|hands?)\b/,
      /\bsecond\s+set\s+of\s+hands\b/,
      /\bduplicate\s+hands\b|\bdouble\s+hands\b|\boverlapping\s+hands\b/,
    ],
    negatable: true,
  },

  {
    concept: 'shadow_toward_light',
    patterns: [
      /\btowards?\s+(?:the\s+)?(?:direction\s+of\s+(?:the\s+)?)?(?:lit\s+|table\s+)?(?:lamp|light|bulb|source|itself)\b/,
      /\bfac(?:e|es|ing)\s+(?:the\s+)?(?:lit\s+|table\s+)?(?:lamp|light|bulb|source)\b/,
      /\b(?:points?|pointed|pointing|aims?|aimed|aiming|faces?|facing|leans?|leaning|reaches?|reaching|runs?|running|stretches?|stretching|falls?|falling|goes|going|directed|cast|casting)\b.{0,28}\b(?:at|to|toward|towards|into|direction\s+of|side\s+of)\s+(?:the\s+)?(?:lit\s+|table\s+)?(?:lamp|light|bulb|source|itself)\b/,
      /\b(?:shadow|dark\s+outline|dark\s+patch)\b.{0,30}\b(?:wrong\s+(?:way|direction|side|angle)|opposite\s+(?:way|direction|side)|on\s+the\s+wrong\s+side|direction\s+of\s+(?:the\s+)?(?:lamp|light|bulb|source)|toward(?:s)?\s+(?:the\s+)?(?:lamp|light|bulb|source))\b/,
      /\b(?:light|lamp)\s+and\s+shadow\b.{0,25}\b(?:opposite|reversed?|wrong\s+way)\b/,
      /\bwrong\s+(?:way|direction|angle|side)\b/,
      /\bopposite\s+(?:way|direction)\b/,
      /\binto\s+(?:the\s+)?(?:table\s+)?(?:lamp|light|bulb)\b/,
    ],
    negatable: true,
  },
  {
    concept: 'shadow_vague',
    patterns: [
      /\bflicker(?:s|ing)?\b/,
      /\bweird\s+shadow\b/,
      /\bstrange\s+shadow\b/,
    ],
  },
  {
    concept: 'nested_interior',
    patterns: [
      /\bnested\b/,
      /\binside\s+(?:the\s+|open\s+)?wardrobe\s+(?:is|was|are|there\s+(?:is|are))?\s*(?:another|a\s+smaller|tiny|mini|miniature|small|more)?\s*(?:wardrobes?|copies|versions?|duplicates?)\b/,
      /\banother\s+(?:smaller\s+|small\s+|tiny\s+|mini\s+|miniature\s+)?wardrobe\b/,
      /\b(?:smaller|small|tiny|mini|miniature|little)\s+(?:duplicate\s+|duplicates?\s+|copies\s+|versions?\s+)?(?:of\s+(?:the\s+)?wardrobe|of\s+itself|wardrobes?)\b/,
      /\b(?:smaller|small|tiny|mini|miniature|little)\s+(?:duplicates?|copies|versions?)\b(?:\s+(?:of\s+)?(?:itself|(?:the\s+)?wardrobe|inside(?:\s+(?:it|the\s+wardrobe))?))?/,
      /\b(?:duplicates?|copies|versions?)\s+(?:of\s+(?:itself|(?:the\s+)?wardrobe)\s+)?(?:inside|within|nested)\b/,
      /\bwardrobe\s+(?:inside|within)\s+(?:itself|another|a\s+wardrobe|the\s+wardrobe)\b/,
      /\brepeated?\s+(?:wardrobes?|interiors?|doors?|copies|duplicates?|versions?)\b/,
      /\brecursive\b/,
      /\binfinite\b/,
      /\brussian\s+doll\b|\bmatryoshka\b/,
      /\bwardrobe\s+contains?\s+(?:a\s+|an\s+|more\s+)?(?:smaller|small|tiny|mini|miniature|another)\s+(?:wardrobes?|copies|replicas?|versions?|duplicates?|itself)\b/,
    ],
    negatable: true,
  },
  {
    concept: 'wardrobe_void',
    patterns: [/\bempty\s+void\b/, /\bfeatureless\s+void\b/],
  },
  {
    concept: 'lamp_light_without_power',
    patterns: [
      /\b(?:still\s+)?(?:on|lit|glowing|shining|bright|illuminated|giving\s+off\s+light)\b.{0,28}\b(?:switched\s+off|turned\s+off|powered\s+off|unplugged|off|no\s+power|without\s+power)\b/,
      /\b(?:switched\s+off|turned\s+off|powered\s+off|when\s+off|while\s+off|no\s+power|without\s+power|even\s+unplugged)\b.{0,28}\b(?:still\s+)?(?:on|lit|glowing|shining|bright|stays?\s+on|stays?\s+lit|illuminated|giving\s+off\s+light)\b/,
      /\bturning\s+(?:the\s+)?(?:lamp\s+)?off\b.{0,30}\b(?:not\s+stop|still|keeps?|shining|glowing|lit)\b/,
      /\brefus(?:e|es|ed|ing)\s+to\s+(?:turn|switch|shut)\s+off\b|\bwon.?t\s+turn\s+off\b|\bstays?\s+lit\b|\blight\s+without\s+power\b/,
    ],
  },

  {
    concept: 'lamp_follows_player',
    patterns: [
      /\b(?:light|light\s+pool|pool\s+of\s+light|spotlight|glow|circle\s+of\s+light|bright\s+(?:patch|spot)|lit\s+(?:patch|spot))\b.{0,30}\b(?:follow(?:s|ed|ing)?|track(?:s|ed|ing)?|chas(?:e|es|ed|ing)|keeps?\s+up\s+with|mov(?:e|es|ed|ing)\s+with)\s+(?:me|you|my\s+character|the\s+player|around)\b/,
      /\bfollow(?:s|ed|ing)?\s+me\b.{0,24}\b(?:shadow|independent|independently|lamp|light)\b|\bindependent\s+of\s+(?:my\s+|the\s+)?shadow\b/,
    ],
  },
  {
    concept: 'wardrobe_flooded',
    patterns: [
      /\bflood(?:ed|ing)?\b/,
      /\bfull\s+of\s+water\b/,
      /\bwater\b.{0,24}\b(?:inside|wardrobe|filling|bottom|rippling|submerged|pool)\b/,
      /\bunderwater\b|\bsubmerged\b|\bpuddle\b/,
    ],
  },
  {
    concept: 'wardrobe_changing_contents',
    patterns: [
      /\b(?:contents?|items?|clothes?|shirts?|garments?|outfits?|inside)\b.{0,45}\b(?:chang(?:e|es|ed|ing)|swaps?|swapped|swapping|different|replaced)\b.{0,45}\b(?:every\s+time|each\s+time|reopen(?:ed|ing)?|open(?:ed|ing)?|again)\b/,
      /\b(?:every|each)\s+time\s+i\s+(?:open|reopen|close)\b.{0,60}\b(?:different|new|changed?|swaps?|swapped|other)\b/,
      /\breopen(?:ed|ing)?\b.{0,40}\b(?:different|changed?|new|other|swaps?|swapped|swapping)\b/,
    ],
  },
  {
    concept: 'wardrobe_floating_clothes',
    patterns: [
      /\bfloat(?:s|ed|ing)?\b/,
      /\bhover(?:s|ed|ing)?\b/,
      /\bsuspended\s+in\s+(?:mid\s+)?air\b|\bin\s+mid\s*air\b/,
      /\b(?:no|without)\s+(?:a\s+)?(?:rod|bar|hanger|hangers)\b/,
    ],
  },

  {
    concept: 'door_altered_bedroom',
    patterns: [
      /\b(?:altered|rearranged|wrong|twisted|different|mirrored)\s+(?:versions?\s+of\s+)?(?:the\s+|this\s+|a\s+)?(?:bedroom|room)\b/,
      /\bother\s+side\b.{0,28}\b(?:bedroom|room|rearranged|different)\b/,
      /\bfurniture\s+(?:is\s+)?(?:moved|swapped|rearranged|in\s+(?:the\s+)?wrong\s+places?)\b/,
    ],
  },
  {
    concept: 'door_brick_wall',
    patterns: [
      /\bbrick\s+wall\b|\bbricks?\b/,
      /\bwall(?:ed)?\s+(?:behind|blocking|off|shut)\b/,
      /\bsolid\s+wall\b|\bblocked\s+by\s+(?:a\s+)?wall\b/,
    ],
  },
  {
    concept: 'window_split_weather',
    patterns: [
      /\brain(?:ing|storm)?\b.{0,64}\bsun(?:shine|ny|light)?\b|\bsun(?:shine|ny|light)?\b.{0,64}\brain(?:ing|storm)?\b/,
      /\bone\s+(?:pane|side)\b.{0,36}\b(?:other\s+(?:pane|side)|second\s+pane)\b/,
      /\bsplit\s+weather\b|\bimpossible\s+weather\b|\btwo\s+(?:weathers?|climates?|skies)\b/,
      /\bstorm(?:ing|y)?\b.{0,45}\b(?:clear|sunny|daylight)\b/,
    ],
  },
  {
    concept: 'window_inside_outside',
    patterns: [
      /\blooks?\s+(?:back\s+)?into\s+(?:(?:the|this|same)\s+)*(?:bedroom|room)\b/,
      /\b(?:shows?|see(?:s|ing)?)\s+(?:(?:this|the|same)\s+)*(?:inside\s+of\s+(?:the\s+)?)?(?:bedroom|room)\b/,
      /\b(?:outside|through)\s+(?:the\s+)?window\b.{0,28}\b(?:room\s+itself|same\s+bedroom|bedroom\s+itself|inside\s+of)\b/,
      /\binside\s+outside\b|\bno\s+outside\b/,
    ],
  },
  {
    concept: 'window_following_moon',
    patterns: [
      /\bmoon\b.{0,55}\b(?:follow(?:s|ed|ing)?|track(?:s|ed|ing)?|mov(?:e|es|ed|ing)\s+with|slid(?:e|es|ing)\s+(?:across|with)|chas(?:e|es|ed|ing)|stays?\s+lined\s+up\s+with\s+me|lines?\s+up\s+with\s+me)\b/,
      /\bfollowing\s+moon\b/,
    ],
  },
  {
    concept: 'door_loops_room',
    patterns: [
      /\bloops?\b/,
      /\bno\s+hallway\b.{0,24}\b(?:room|bedroom)\b/,
      /\b(?:bedroom|room)\b.{0,28}\binstead\s+of\s+(?:a\s+|the\s+)?hallway\b|\binstead\s+of\s+(?:a\s+|the\s+)?hallway\b.{0,28}\b(?:opens?\s+(?:to|onto|back)|bedroom|room)\b/,
      /\b(?:leads?|goes?|opens?)\s+back\s+(?:here|in)\b/,
      /\bleads?\s+(?:back\s+)?(?:to|into)\s+(?:the\s+|this\s+|same\s+)?(?:very\s+|exact\s+)?(?:bedroom|room)\b/,
      /\bopens?\s+(?:to|onto|into)\s+(?:the\s+|this\s+|same\s+)?(?:very\s+|exact\s+)?(?:bedroom|room)\b/,
      /\bface\s+to\s+face\s+with\s+(?:this|the)\s+(?:very\s+)?(?:bedroom|room)\b/,
      /\bthrough\s+(?:the\s+)?(?:open\s+)?doorway\s+(?:is|sits|lies)\s+(?:this|the|same)\b/,
      /\bsees?\s+(?:the\s+|this\s+)?(?:same\s+)?(?:bedroom|room)\b/,
      /\bback\s+into\s+(?:the\s+)?(?:bedroom|room)\b/,
    ],
    negatable: true,
  },
  {
    concept: 'door_wrong_behavior',
    patterns: [
      /\bsealed\b/,
      /\bfused\b/,
      /\bhandle\s+disappeared\b/,
      /\bcannot\s+open\b/,
      /\blocked\b/,
    ],
  },
  {
    concept: 'upside_down',
    patterns: [
      /\bupside_down\b/,
      /\binverted\b/,
      /\bflipped\b/,
      /\bsky\s+(?:sits?\s+|lies?\s+|is\s+)?(?:on\s+the\s+bottom|at\s+the\s+bottom|below|under|underneath|beneath)\b/,
      /\bhills?\s+(?:are\s+)?hanging\b/,
      /\broofs?\s+(?:are\s+)?hanging\b/,
      /\b(?:rooftops?|houses?|buildings?|hills?)\s+hang(?:ing)?\s+(?:down\s+)?from\s+(?:the\s+)?(?:sky|top)\b/,
      /\bhanging\s+from\s+(?:the\s+)?top\b/,
      /\bground\s+(?:is\s+)?on\s+top\b/,
      /\bwrong\s+way\s+up\b/,
    ],
    negatable: true,
  },
  {
    concept: 'window_wrong_behavior',
    patterns: [
      /\bpitch\s+black\b/,
      /\bnight(?:time)?\b/,
      /\bmimic(?:s|king)?\s+me\b/,
    ],
  },
  {
    concept: 'wrong_bed_length',
    patterns: [/\bchanged?\s+length\b/],
  },
  {
    concept: 'note_changes',
    patterns: [
      /\bchang(?:e|es|ed|ing)\b/,
      /\balter(?:s|ed|ing)?\b/,
      /\bsays?\s+something\s+different\b/,
      /\bdifferent\s+(?:messages?|notes?|text|words|writing)\b/,
      /\bnew\s+(?:message|note|text|words)\b/,
      /\bupdates?\b|\bupdated\b/,
      /\brewrit(?:e|es|ing)\b/,
      /\bread\s+differently\b/,
      /\bwill\s+not\s+stay\s+the\s+same\b/,
      /\btext\s+(?:under\s+(?:the\s+)?pillow\s+)?keeps?\s+shifting\b/,
      /\bnot\s+the\s+same\s+(?:messages?|notes?|words|text)\b/,
    ],
    negatable: true,
  },
  {
    concept: 'pillow_returned',
    patterns: [
      /\bpillow\b.{0,22}\b(?:replacements?|replac(?:e|es|ed|ing)\s+itself|returns?|returned|goes?\s+back|moves?\s+back|puts?\s+(?:itself\s+)?back)\b/,
      /\breplac(?:e|es|ed|ing)\s+itself\b/,
      /\bpillow\b.{0,26}\b(?:put|placed|returned|moved|went)\s+(?:itself\s+)?back\b/,
      /\b(?:put|placed|returned|moved|went)\s+itself\s+back\b/,
    ],
    negatable: true,
  },
  {
    concept: 'bed_underneath_bump',
    patterns: [
      /\bsomething\s+(?:is\s+)?(?:(?:moving|shifting|breathing|hiding|lurking)\s+)?(?:underneath|under|beneath)\b/,
      /\b(?:bump|bulge|shape|figure|lump|mound|movement|moving)\b.{0,30}\b(?:under|beneath|underneath)\b.{0,28}\b(?:blanket|sheet|covers?|bed|duvet)\b/,
      /\b(?:blanket|sheet|covers?|bed)\b.{0,30}\b(?:moving|breathing|bulge|bump|lump|something\s+under|pushing\s+up)\b/,
    ],
  },
  {
    concept: 'bed_floating_pillow',
    patterns: [
      /\bfloating\s+pillow\b/,
      /\b(?:daylight|air|space|gap)\s+between\s+(?:that\s+|the\s+)?pillow\s+and\b/,
      /\bpillow\b.{0,32}\b(?:float(?:s|ed|ing)?|hover(?:s|ed|ing)?|levitat(?:e|es|ing)|in\s+mid\s*air|above\s+(?:the\s+)?(?:bed|mattress|sheet))\b/,
    ],
  },
  {
    concept: 'bed_impossible_length',
    patterns: [
      /\bchanged?\s+length\b/,
      /\b(?:bed|mattress|frame)\b.{0,34}\b(?:stretch(?:ed|es|ing)?|longer|elongated|extended|grew|too\s+long|huge|giant|impossible\s+length)\b/,
    ],
  },
  {
    concept: 'desk_endless_page',
    patterns: [
      /\b(?:same|identical)\s+(?:page|text|words?|content|sentence|line)\b.{0,36}\b(?:every|each|turn|flip|next|page|over\s+and\s+over|repeats?)\b/,
      /\b(?:every|each)\s+(?:next\s+)?pages?\b.{0,38}\b(?:same|identical|unchanged|repeats?)\b/,
      /\bturn(?:ing|ed|s)?\s+(?:the\s+)?pages?\b.{0,42}\b(?:same|never\s+changes?|repeats?|nothing\s+new|identical)\b/,
      /\bendless\s+pages?\b|\bpages?\s+(?:keep\s+repeating|never\s+end|stay(?:s)?\s+(?:the\s+)?(?:same|identical)|never\s+change)\b/,
    ],
  },
  {
    concept: 'desk_rewriting_book',
    patterns: [
      /(?=.*\b(?:book|notebook)\b)\b(?:notes?|words?|writing|sentences?|text)\b.{0,35}\b(?:chang(?:e|es|ed|ing)|rewrit(?:e|es|ing))\b/,
      /\b(?:notebook|book|page|words?|text)\b.{0,36}\b(?:rewrit(?:e|es|ing)|rearrang(?:e|es|ing)|morph(?:s|ed|ing)?|shift(?:s|ed|ing)?|chang(?:e|es|ed|ing))\b.{0,36}\b(?:while\s+i\s+(?:watch|look|read)|as\s+i\s+(?:read|look|watch)|on\s+(?:its|their)\s+own|by\s+(?:itself|themselves)|in\s+front\s+of\s+me)\b/,
      /\b(?:notebook|book|page)\b.{0,25}\brewrit(?:e|es|ing)\s+(?:itself|themselves)\b|\brewriting\s+book\b/,
    ],
  },
  {
    concept: 'desk_impossible_mug',
    patterns: [
      /\btilt(?:ed|s|ing)?\b.{0,38}\b(?:not\s+spill(?:ing)?|does\s+not\s+spill|never\s+spills?|against\s+gravity|def(?:y|ies)\s+gravity|clings?|stays?\s+sideways)\b/,
      /\b(?:coffee|liquid)\b.{0,38}\b(?:against\s+gravity|not\s+spilling|without\s+(?:a\s+)?spill|clings?|defying\s+gravity|upright.{0,20}surface)\b/,
    ],
  },
  {
    concept: 'desk_duplicating_mug',
    patterns: [
      /\b(?:two|three|four|[2-9]|extra|more|multiple)\s+(?:identical|duplicate|matching)\s+(?:mugs|cups)\b/,
      /\b(?:extra|more|multiple|row\s+of)\s+copies\s+of\s+(?:the\s+)?(?:same\s+)?(?:mug|cup)\b/,
      /\banother\s+(?:mug|cup)\s+(?:appeared|appears|appearing)\b/,
      /\b(?:mug|cup)\s+(?:is\s+)?(?:copying|copied|copies)\s+itself\b/,
      /\bmore\s+(?:mugs|cups)\s+than\s+before\b/,
      /\b(?:extra|multiple|more|two|three|four|several|many|duplicat(?:e|ed|es|ing)|multipl(?:y|ies|ied|ying)|cloned)\s+(?:ceramic\s+|coffee\s+)?(?:mugs?|cups?)\b/,
      /\b(?:mugs?|cups?)\b.{0,30}\b(?:duplicat(?:e|ed|es|ing)|multipl(?:y|ies|ied|ying)|copied|appearing)\b/,
    ],
  },
  {
    concept: 'chair_watches_player',
    patterns: [
      /\b(?:turns?|turned|turning|rotat(?:e|es|ed|ing)|spins?|swivels?|pivots?|faces?|facing)\b.{0,34}\b(?:to\s+(?:face|look\s+at|watch)\s+me|toward(?:s)?\s+me|at\s+me|wherever\s+i\s+(?:am|go|stand|walk|move)|follow(?:s|ing)\s+me)\b/,
      /\bchair\b.{0,28}\b(?:watch(?:es|ing)|staring\s+at|facing)\s+me\b/,
    ],
  },
  {
    concept: 'chair_floating',
    patterns: [
      /\b(?:chair|seat)\b.{0,30}\b(?:float(?:s|ed|ing)?|hover(?:s|ed|ing)?|levitat(?:e|es|ing)|in\s+mid\s*air|off\s+the\s+floor|above\s+(?:the\s+)?(?:floor|ground|shadow))\b/,
      /\bgap\s+under(?:neath)?\s+(?:every|all|the|its)\s+(?:legs?|feet)\b/,
      /\bfloating\s+chair\b/,
    ],
  },
  {
    concept: 'chair_empty_seat',
    patterns: [
      /\b(?:chair|seat)\b.{0,38}\b(?:disappear(?:s|ed|ing)?|vanish(?:es|ed|ing)?|fades?\s+(?:out|away)|gone)\b.{0,38}\b(?:closed?|near|approach(?:ing|ed)?|walk(?:ing)?\s+(?:up|near|close)|step\s+(?:up|close))\b/,
      /\b(?:walking\s+near|getting\s+close|approaching|when\s+i\s+(?:get\s+close|approach|walk\s+up|step\s+near))\b.{0,45}\b(?:vanish(?:es|ed|ing)?|disappear(?:s|ed|ing)?|gone|empty)\b/,
      /\bempty\s+seat\b|\bdisappears?\s+when\s+i\s+approach\b|\bvanish(?:es|ed)?\s+(?:when\s+(?:i\s+)?(?:get\s+)?(?:closed?|near|approach)|up\s+close)\b/,
    ],
  },
  {
    concept: 'moved_position',
    patterns: [
      /\bmove(?:s|d|ing)?\b/,
      /\b(?:relocat(?:e|ed|es|ing)|displac(?:e|es|ed|ing)\s+itself|shift(?:s|ed|ing)?\s+its\s+position)\b/,
      /\breposition(?:s|ed|ing)?\b/,
      /\bshift(?:s|ed|ing)?\b/,
      /\bswapp?(?:s|ed|ing)?\b/,
      /\btrade\s+(?:places|spots|positions|sides)\b/,
      /\bswitch(?:ed|ing|es)?\s+(?:places|spots|positions|sides)\b/,
      /\bdisplac(?:e|es|ed|ing)\b/,
      /\brearrang(?:e|ed|es|ing)\b/,
      /\bchang(?:e|es|ed|ing)\s+(?:places?|spots?|positions?|locations?)\b/,
      /\bdifferent\s+(?:spot|spots|place|places|position|positions|location|locations|corner|corners|side|sides|part)\b/,
      /\banother\s+(?:spot|place|position|corner|part)\b/,
      /\bnot\s+where\s+(?:i\s+left|it\s+was)\b/,
      /\bwalking\s+around\b/,
      /\bsomewhere\s+else\b/,
    ],
    negatable: true,
  },
  {
    concept: 'unobserved',
    patterns: [
      /\blook(?:s|ed|ing)?\s+(?:away|elsewhere)\b/,
      /\bwhen\s+(?:i\s+)?(?:was\s+)?not\s+(?:looking|watching)\b/,
      /\bnot\s+(?:looking|observing)\b/,
      /\bunobserved\b/,
      /\bturned\s+(?:away|around)\b|\bturn\s+(?:away|around)\b|\bturning\s+away\b/,
      /\bbehind\s+my\s+back\b/,
      /\bwhen\s+i\s+(?:left|stopped\s+watching)\b/,
      /\bindependently\b/,
    ],
  },
  {
    concept: 'action_reverted',
    patterns: [
      /\bund(?:o|oes|id|oing)\b/,
      /\brevert(?:s|ed|ing)?\b/,
      /\brevers(?:e|ed|es|ing)\s+(?:one\s+of\s+)?(?:my\s+|the\s+|player\s+)?(?:actions?|interactions?|changes?|steps?)\b/,
      /\b(?:time|clock)\b.{0,24}\brevers(?:e|ed|es|ing)\b.{0,24}\b(?:turned?\s+(?:off|on)|switched?\s+(?:off|on)|closed?|opened?|reset)/,
      /\b(?:turned?\s+(?:off|on)|switched?\s+(?:off|on)|closed?|opened?|reset)\b.{0,24}\b(?:from|because\s+of|due\s+to|by)\s+(?:time|clock|reversing)/,
      /\breset(?:s|ting)?\s+(?:itself|themselves|back|the|lamp|wardrobe|what|objects?)\b/,
      /\bswitch(?:es|ed|ing)?\s+(?:itself\s+)?back\b/,
      /\bturn(?:s|ed|ing)?\s+(?:itself\s+)?back\s+(?:off|on)\b/,
      /\bclos(?:e|es|ed|ing)\s+(?:itself\s+)?(?:back|again)\b/,
      /\bopen(?:s|ed|ing)?\s+(?:itself\s+)?back\b/,
      /\bafter\s+i\s+(?:opened|closed|turned|switched|altered)\b/,
      /\bgoes?\s+back\s+to\s+(?:how\s+it\s+was|off|closed|previous|before)\b/,
      /\breturns?\s+to\s+(?:previous|original|before|off|closed)\b/,
      /\bputs?\s+(?:it|things)\s+back\b/,
    ],
    negatable: true,
  },
  {
    concept: 'autonomous_state_revert',
    patterns: [
      /\b(?:closed?|shut|opened?|turned\s+(?:off|on)|switched?\s+(?:off|on)|reset)\b.{0,18}\b(?:independently|alone|by\s+itself|without\s+me)\b/,
    ],
    negatable: true,
  },
  {
    concept: 'causal_link',
    patterns: [
      /\bcausing\b/,
      /\bcauses\b/,
      /\bcaused\b/,
      /\binfect(?:s|ed|ing)?\b/,
      /\bconnected\b/,
      /\blinked\b/,
      /\bbecause\b/,
      /\baffecting\b/,
      /\bmaking\s+(?:the\s+)?(?:lamp|wardrobe|objects?)\b/,
      /\breversing\s+time\b/,
    ],
  },
  {
    concept: 'duplicate_or_disappear',
    patterns: [/\bduplicat(?:e|es|ed|ing)\b/, /\bdisappear(?:s|ed|ing)?\b/],
  },
];

const CONTRADICTION_PAIRS: readonly (readonly [string, string, string])[] = [
  [
    'time_backward',
    'time_forward',
    'Claimed clock runs both backwards and forwards.',
  ],
  [
    'time_backward',
    'time_frozen',
    'Claimed clock runs backwards and is completely frozen.',
  ],
  [
    'independent_action',
    'reflection_missing',
    'Claimed reflection both acts actively and is missing.',
  ],
  [
    'reflection_missing',
    'reflection_present',
    'Claimed reflection is both absent and clearly present.',
  ],
  [
    'window_two_moons',
    'window_single_moon',
    'Claimed there are both two moons and only one moon.',
  ],
];

function isClauseNegatedForPattern(
  clause: string,
  matchIndex: number
): boolean {
  const prefix = clause.slice(Math.max(0, matchIndex - 32), matchIndex);
  // Treat "not copying" / "not moving" when matched explicitly as its own relational pattern separately.
  return /\b(?:not|never|neither|nor|without|no)\s+(?:\w+\s+){0,2}$/.test(
    prefix
  );
}

const OBJECT_ID_TO_SUBJECT_CONCEPT: Readonly<Record<string, string>> = {
  mirror: 'mirror_subject',
  clock: 'clock_subject',
  television: 'tv_subject',
  lamp: 'lamp_subject',
  wardrobe: 'wardrobe_subject',
  door: 'door_subject',
  window: 'window_subject',
  bed: 'pillow_subject',
  desk: 'desk_items_subject',
  chair: 'chair_subject',
  notebook: 'notebook_subject',
};

/**
 * Extracts semantic concepts, clause-scoped negations, object mentions,
 * contradictions, and guesswork counts from player text, using optional
 * selected-object context for pronouns and implicit subjects.
 */
export function extractSemanticConcepts(
  rawText: string,
  options?: { readonly selectedObjectId?: string }
): SemanticExtractionResult {
  const { sanitizedText, normalizedText, tokens, isAdversarial } =
    normalizeReportText(rawText);

  const contextual = resolveContextualPronouns(
    normalizedText,
    options?.selectedObjectId
  );

  const observation = analyzeObservation(
    contextual.text,
    options?.selectedObjectId
  );
  const clauses = observation.clauses.flatMap(lexicalClauseVariants);

  const concepts = new Set<string>();
  const negatedConcepts = new Set<string>();
  const contradictionReasons: string[] = [];

  for (const clause of clauses) {
    for (const rule of CONCEPT_RULES) {
      // Scenery beyond a door belongs to the doorway. "Outside" alone
      // cannot also turn that observation into a claim about a window.
      if (
        options?.selectedObjectId === 'door' &&
        rule.concept.startsWith('window_') &&
        !/\bwindow\b/.test(clause)
      )
        continue;
      for (const pattern of rule.patterns) {
        const match = pattern.exec(clause);
        if (match === null) continue;
        // Denying a person's intervention does not deny the object's motion.
        // Keep the other asserted movement predicate in this clause intact.
        if (
          rule.concept === 'moved_position' &&
          /\bwithout\s+(?:anyone|anybody|someone|me|you)\s+(?:\w+\s+){0,2}$/.test(
            clause.slice(0, match.index)
          )
        )
          continue;

        // Player-actor actions ("I never waved", "I turned my head upside down")
        // describe player motion, not mirror or world inversion.
        if (
          (rule.concept === 'independent_action' ||
            rule.concept === 'upside_down') &&
          /\b(?:i|we)\s+(?:(?:never|did\s+not|do\s+not)\s+)?(?:waved?|walked?|moved?|turned\s+my\s+head|tilted\s+my\s+head)\b/.test(
            clause.slice(0, match.index + match[0].length)
          ) &&
          /\b(?:i|we)\s+(?:(?:never|did\s+not|do\s+not)\s+)?$/.test(
            clause.slice(Math.max(0, match.index - 20), match.index)
          )
        )
          continue;

        // Delayed reflection markers ("a beat behind", "after I did") must not
        // misclassify delayed mirroring as independent mirror action (A01).
        if (
          rule.concept === 'independent_action' &&
          /\b(?:late|later|delay(?:ed|s|ing)?|lag(?:s|ged|ging)?|beats?\s+behind|seconds?\s+(?:behind|after|late)|after\s+i\s+(?:did|moved|waved|stopped|finished)|catches?\s+up)\b/.test(
            clause
          )
        )
          continue;

        if (
          rule.concept === 'upside_down' &&
          /\bi\s+(?:turned|tilted|tipped)\s+my\s+head\b/.test(clause)
        )
          continue;

        if (
          rule.concept === 'wardrobe_flooded' &&
          /\b(?:bottle|glass|cup|jar|bucket|jug|container)\s+of\s+water|\bwater\s+bottle\b/.test(
            clause
          )
        )
          continue;

        if (
          rule.concept === 'window_split_weather' &&
          /\b(?:later|then|changed\s+from|stopped)\b/.test(clause)
        )
          continue;

        if (
          rule.concept === 'desk_impossible_mug' &&
          /\b(?:came\s+out|spilled\s+normally|poured\s+out|drained)\b/.test(
            clause
          )
        )
          continue;

        if (
          deniesConcept(clause, rule.concept) ||
          (rule.negatable && isClauseNegatedForPattern(clause, match.index))
        ) {
          negatedConcepts.add(rule.concept);
        } else {
          concepts.add(rule.concept);
        }
        break;
      }
    }
  }

  const structured = deriveObservationConcepts(observation);
  structured.concepts.forEach((concept) => concepts.add(concept));
  structured.negatedConcepts.forEach((concept) => negatedConcepts.add(concept));

  // A player's ordinary action is not autonomous object movement. Retain a
  // later independent clause ("I moved it; it returned by itself").
  const movementClauses = observation.clauses.filter((clause) =>
    clause.actions.some((action) =>
      ['move', 'exchange', 'return'].includes(action.kind)
    )
  );
  if (
    movementClauses.length > 0 &&
    movementClauses.every((clause) => clause.playerInvolvement === 'explicit')
  ) {
    concepts.delete('moved_position');
    concepts.delete('pillow_returned');
  }

  for (const concept of concepts) {
    if (
      negatedConcepts.has(concept) &&
      !(
        concept === 'moved_position' &&
        concepts.has('not_copying') &&
        /\b(?:when|while|as) i (?:move|walk)/.test(contextual.text)
      )
    ) {
      contradictionReasons.push(
        `Statement both asserts and negates ${concept}.`
      );
    }
  }

  for (const [a, b, msg] of CONTRADICTION_PAIRS) {
    if (concepts.has(a) && concepts.has(b)) {
      contradictionReasons.push(msg);
    }
  }

  if (
    concepts.has('chair_floating') &&
    /\b(?:legs?|feet)\s+(?:are\s+)?(?:firmly\s+)?(?:touching|resting on|planted on)\s+the\s+(?:ground|floor)\b/.test(
      contextual.text
    )
  ) {
    contradictionReasons.push(
      'The chair is described as both airborne and grounded.'
    );
  }

  // Re-check competing claims within each described time frame. A temporal
  // word elsewhere in the report cannot excuse a contradiction in one frame.
  if (
    contradictionReasons.length &&
    !/\bat the same (?:moment|time)\b/.test(contextual.text)
  ) {
    const frames = contextual.text
      .split(
        /\b(?:then|later|afterwards|until|before that|after that)\b|(?:[,;.]|\band\b)\s*(?=(?:(?:when|whenever|while|after|before)\b|[^,;.]{1,45}\b(?:whenever|when|while) (?:i|you)\b))/
      )
      .filter((part) => part.trim());
    if (frames.length > 1) {
      const withinFrames = frames.flatMap(
        (frame) => extractSemanticConcepts(frame, options).contradictionReasons
      );
      contradictionReasons.splice(
        0,
        contradictionReasons.length,
        ...new Set(withinFrames)
      );
    }
  }

  const mentionedObjectIds: string[] = [];
  for (const [objId, pat] of OBJECT_MENTION_PATTERNS) {
    if (pat.test(contextual.text)) {
      mentionedObjectIds.push(objId);
    }
  }

  // Inject selected object as implicit default subject only when the player
  // did not unambiguously talk exclusively about a different object.
  let resolvedObjectContext = contextual.resolvedContext;
  const selObj = options?.selectedObjectId;
  if (
    selObj !== undefined &&
    selObj !== 'room' &&
    (mentionedObjectIds.length === 0 || mentionedObjectIds.includes(selObj))
  ) {
    if (selObj === 'desk') concepts.add('desk_subject');
    if (selObj === 'bed') concepts.add('bed_subject');
    const subjConcept = OBJECT_ID_TO_SUBJECT_CONCEPT[selObj];
    if (subjConcept !== undefined && !concepts.has(subjConcept)) {
      concepts.add(subjConcept);
      resolvedObjectContext = true;
    }
  }

  // Detect shotgun guessing when distinct unrelated abnormality signatures pile into one report
  const signatureBuckets: readonly boolean[] = [
    (concepts.has('independent_action') || concepts.has('not_copying')) &&
      (concepts.has('mirror_subject') || concepts.has('reflection_subject')),
    (concepts.has('time_backward') ||
      concepts.has('time_frozen') ||
      concepts.has('time_fast_or_slow')) &&
      concepts.has('clock_subject') &&
      !concepts.has('tv_frozen_room'),
    concepts.has('second_figure') && concepts.has('tv_subject'),
    concepts.has('shadow_toward_light'),
    concepts.has('nested_interior'),
    concepts.has('door_loops_room'),
    concepts.has('upside_down') &&
      !concepts.has('tv_rotated_room') &&
      (concepts.has('window_subject') || !concepts.has('tv_subject')),
    !concepts.has('desk_rewriting_book') &&
      concepts.has('note_changes') &&
      (concepts.has('bed_subject') || concepts.has('pillow_subject')),
    concepts.has('duplicate_or_disappear') && !concepts.has('nested_interior'),
    concepts.has('delayed_reflection'),
    concepts.has('wrong_appearance') &&
      (concepts.has('mirror_subject') || concepts.has('reflection_subject')),
    concepts.has('figure_behind'),
    concepts.has('tv_frozen_room'),
    concepts.has('tv_missing_furniture'),
    concepts.has('tv_still_on_when_off'),
    concepts.has('clock_skips_minutes'),
    concepts.has('clock_two_times'),
    concepts.has('lamp_light_without_power'),
    concepts.has('lamp_opposite_pool'),
    concepts.has('lamp_follows_player'),
    concepts.has('wardrobe_flooded'),
    concepts.has('wardrobe_changing_contents'),
    concepts.has('wardrobe_floating_clothes'),
    concepts.has('door_other_world'),
    concepts.has('door_altered_bedroom'),
    concepts.has('door_brick_wall'),
    concepts.has('window_split_weather'),
    concepts.has('window_inside_outside'),
    concepts.has('window_following_moon'),
    concepts.has('bed_underneath_bump'),
    concepts.has('bed_floating_pillow'),
    concepts.has('bed_impossible_length'),
    concepts.has('desk_endless_page'),
    concepts.has('desk_rewriting_book'),
    concepts.has('desk_impossible_mug'),
    concepts.has('desk_duplicating_mug'),
    concepts.has('chair_watches_player'),
    concepts.has('chair_floating'),
    concepts.has('chair_empty_seat'),
    concepts.has('door_handle_switched'),
    concepts.has('bed_pattern_changes'),
    concepts.has('window_two_moons'),
    concepts.has('tv_rotated_room'),
  ];
  const unrelatedAnomalyClaimCount = signatureBuckets.filter(Boolean).length;

  return {
    observation,
    sanitizedText,
    normalizedText: contextual.text,
    tokens,
    concepts: [...concepts],
    negatedConcepts: [...negatedConcepts],
    contradictionReasons,
    mentionedObjectIds,
    isAdversarialOrNoise:
      isAdversarial || sanitizedText.length === 0 || tokens.length === 0,
    unrelatedAnomalyClaimCount,
    resolvedObjectContext,
  };
}
