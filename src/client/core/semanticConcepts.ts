import type { SemanticExtractionResult } from './naturalLanguageTypes.ts';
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
  ['door', /\bdoor\b|\bdoorway\b|\bhallway\b/],
  ['window', /\bwindow\b|\bhills?\b|\brooftops?\b|\bsky\b|\boutside\b/],
  ['bed', /\bbed\b|\bpillow\b/],
  ['desk', /\bdesk\b|\bmug\b|\bcup\b/],
  ['chair', /\bchair\b/],
  ['notebook', /\bnotebook\b|\blog\b|\bentries\b|\bentry\b/],
];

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
  { concept: 'shadow_subject', patterns: [/\bshadow\b/, /\bshadows\b/] },
  { concept: 'wardrobe_subject', patterns: [/\bwardrobe\b/] },
  {
    concept: 'door_subject',
    patterns: [/\bdoor\b/, /\bdoorway\b/, /\bhallway\b/, /\bthreshold\b/],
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
    concept: 'note_subject',
    patterns: [
      /\bnote\b/,
      /\bmessage\b/,
      /\bpaper\b/,
      /\bletter\b/,
      /\bwriting\b/,
      /\bwords\b/,
      /\btext\b/,
    ],
  },
  {
    concept: 'desk_items_subject',
    patterns: [
      /\bmug\b/,
      /\bcup\b/,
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
    patterns: [/\b(?:the\s+)?desk\s+moved\b/],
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
      /\bwalk(?:ed|s|ing)?\s+(?:around|away|alone|independently)\b/,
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
      /\bi\s+(?:was|am|did)\s+not\s+mov(?:e|ing)\b/,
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
      /\bempty\s+mirror\b|\bmirror\s+(?:is\s+)?empty\b/,
      /\bnot\s+(?:in|showing\s+in)\s+(?:the\s+)?mirror\b/,
      /\b(?:do|does|did)\s+not\s+(?:show|reflect)\s+(?:me|anyone|a\s+reflection|my\s+reflection|the\s+character)\b/,
      /\bno\s+(?:one|body|person|character)\s+in\s+(?:the\s+)?mirror\b/,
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
      /\bseconds?\s+(?:late|later|behind|after)\b/,
      /\bcatches?\s+up\b/,
    ],
    negatable: true,
  },
  {
    concept: 'wrong_appearance',
    patterns: [
      /\bhat\b|\bcrest\b|\bcap\b|\bhood\b/,
      /\boutfit\b|\bclothes\b|\bclothing\b|\bjacket\b|\bappearance\b/,
      /\bwearing\s+(?:something\s+else|different|a\s+hat|another|red|crimson)\b/,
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
      /\bstops?\s+ticking\b/,
      /\bstopped\s+ticking\b/,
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
      /\b(?:picture|image|feed|screen|broadcast)\s+(?:is\s+)?(?:frozen|stuck|paused|still)\b/,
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
      /\b(?:is|are|was)\s+not\s+(?:on|in)\s+(?:the\s+)?(?:screen|television|broadcast|feed)\b/,
      /\bnot\s+(?:visible|there|shown)\s+(?:on|in)\s+(?:the\s+)?(?:screen|television|broadcast)\b/,
      /\bgone\s+(?:from|on)\s+(?:the\s+)?(?:screen|television|broadcast)\b/,
      /\bno\s+(?:bed|wardrobe|desk|furniture)\s+(?:on|in)\s+(?:the\s+)?(?:screen|television|broadcast)\b/,
    ],
  },
  {
    concept: 'tv_still_on_when_off',
    patterns: [
      /\bstill\s+(?:showing|broadcasting|playing|displaying|on|lit|running)\b/,
      /\bwhile\s+(?:it\s+is\s+)?(?:powered\s+)?off\b/,
      /\beven\s+(?:when|after|though)\s+(?:it\s+is\s+)?(?:turned\s+|switched\s+|powered\s+)?off\b/,
      /\bafter\s+(?:i\s+)?(?:turned|switched|powered)\s+(?:it\s+|the\s+television\s+)?off\b/,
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
    concept: 'watched_condition',
    patterns: [
      /\bwhen\s+(?:i\s+)?(?:am\s+)?(?:look(?:ing)?\s+at|watch(?:ing)?)\b/,
      /\bwhile\s+(?:i\s+)?(?:am\s+)?(?:look(?:ing)?|watch(?:ing)?)\b/,
      /\bwatched\b/,
      /\bwhenever\s+i\s+(?:look|watch)\b/,
      /\blooking\s+at\s+it\b/,
    ],
  },
  {
    concept: 'shadow_toward_light',
    patterns: [
      /\btowards?\s+(?:the\s+)?(?:direction\s+of\s+(?:the\s+)?)?(?:lit\s+|table\s+)?(?:lamp|light|bulb|source|itself)\b/,
      /\bfac(?:e|es|ing)\s+(?:the\s+)?(?:lit\s+|table\s+)?(?:lamp|light|bulb|source)\b/,
      /\b(?:points?|pointed|pointing|aims?|aimed|aiming|faces?|facing|leans?|leaning|stretches?|stretching|falls?|falling|goes|going|directed|cast|casting)\b.{0,28}\b(?:at|to|toward|towards|into|direction\s+of|side\s+of)\s+(?:the\s+)?(?:lit\s+|table\s+)?(?:lamp|light|bulb|source|itself)\b/,
      /\bshadow\b.{0,30}\b(?:wrong\s+(?:way|direction|side|angle)|opposite\s+(?:way|direction|side)|on\s+the\s+wrong\s+side|direction\s+of\s+(?:the\s+)?(?:lamp|light|bulb|source)|toward(?:s)?\s+(?:the\s+)?(?:lamp|light|bulb|source))\b/,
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
      /\bwardrobe\s+contains?\s+(?:a\s+|an\s+|more\s+)?(?:smaller|small|tiny|mini|miniature|another)\b/,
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
      /\b(?:still\s+)?(?:on|lit|glowing|shining|bright|illuminated)\b.{0,28}\b(?:switched\s+off|turned\s+off|powered\s+off|unplugged|off|no\s+power|without\s+power)\b/,
      /\b(?:switched\s+off|turned\s+off|powered\s+off|when\s+off|while\s+off|no\s+power|without\s+power)\b.{0,28}\b(?:still\s+)?(?:on|lit|glowing|shining|bright|stays?\s+on|stays?\s+lit|illuminated)\b/,
      /\brefuses?\s+to\s+turn\s+off\b|\bwon.?t\s+turn\s+off\b|\bstays?\s+lit\b|\blight\s+without\s+power\b/,
    ],
  },
  {
    concept: 'lamp_opposite_pool',
    patterns: [
      /\b(?:opposite|far|wrong)\s+side(?:\s+of\s+(?:the\s+)?room)?\b/,
      /\b(?:light\s+pool|pool\s+of\s+light|spotlight|glow|bright\s+spot|lit\s+patch)\b.{0,30}\b(?:opposite|across\s+the\s+room|away\s+from\s+(?:the\s+)?lamp|far\s+side|other\s+side|wrong\s+place)\b/,
      /\bshining\s+(?:across|far\s+from|nowhere\s+near)\b/,
    ],
  },
  {
    concept: 'lamp_follows_player',
    patterns: [
      /\b(?:light|light\s+pool|pool\s+of\s+light|spotlight|glow|circle\s+of\s+light)\b.{0,30}\b(?:follow(?:s|ed|ing)?|track(?:s|ed|ing)?|chas(?:e|es|ed|ing)|mov(?:e|es|ed|ing)\s+with)\s+(?:me|you|my\s+character|the\s+player|around)\b/,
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
      /\b(?:contents?|items?|clothes?|inside)\b.{0,45}\b(?:chang(?:e|es|ed|ing)|swaps?|swapped|swapping|different|replaced)\b.{0,45}\b(?:every\s+time|each\s+time|reopen(?:ed|ing)?|open(?:ed|ing)?|again)\b/,
      /\b(?:every|each)\s+time\s+i\s+(?:open|reopen|close)\b.{0,45}\b(?:different|new|changed?|swaps?|swapped|other)\b/,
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
    concept: 'door_other_world',
    patterns: [
      /\b(?:other|outer|alien|different)\s+world\b/,
      /\bocean\b|\bsea\b|\bstars?\b|\bstarry\b|\bcosmos\b|\bouter\s+space\b|\bnight\s+sky\b/,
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
      /\bmoon\b.{0,55}\b(?:follow(?:s|ed|ing)?|track(?:s|ed|ing)?|mov(?:e|es|ed|ing)\s+with|slid(?:e|es|ing)\s+(?:across|with)|chas(?:e|es|ed|ing))\b/,
      /\bfollowing\s+moon\b/,
    ],
  },
  {
    concept: 'door_loops_room',
    patterns: [
      /\bloops?\b/,
      /\bno\s+hallway\b/,
      /\binstead\s+of\s+(?:a\s+|the\s+)?hallway\b/,
      /\b(?:leads?|goes?|opens?)\s+back\s+(?:here|in)\b/,
      /\bleads?\s+(?:back\s+)?(?:to|into)\s+(?:the\s+|this\s+|same\s+)?(?:very\s+|exact\s+)?(?:bedroom|room)\b/,
      /\bopens?\s+(?:to|onto|into)\s+(?:the\s+|this\s+|same\s+)?(?:very\s+|exact\s+)?(?:bedroom|room)\b/,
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
      /\bdifferent\s+(?:message|note|text|words|writing)\b/,
      /\bnew\s+(?:message|note|text|words)\b/,
      /\bupdates?\b|\bupdated\b/,
      /\brewrit(?:e|es|ing)\b/,
      /\btext\s+(?:under\s+(?:the\s+)?pillow\s+)?keeps?\s+shifting\b/,
      /\bnot\s+the\s+same\s+(?:message|note|words|text)\b/,
    ],
    negatable: true,
  },
  {
    concept: 'pillow_returned',
    patterns: [
      /\bpillow\b.{0,18}\breplac(?:e|es|ed|ing)\s+itself\b/,
      /\breplac(?:e|es|ed|ing)\s+itself\b/,
      /\bpillow\b.{0,22}\b(?:put|placed|returned|moved|went)\s+(?:itself\s+)?back\b/,
      /\b(?:put|placed|returned|moved|went)\s+itself\s+back\b/,
    ],
    negatable: true,
  },
  {
    concept: 'moved_position',
    patterns: [
      /\bmove(?:s|d|ing)?\b/,
      /\brelocat(?:e|ed|es|ing)\b/,
      /\breposition(?:s|ed|ing)?\b/,
      /\bshift(?:s|ed|ing)?\b/,
      /\bswapp?(?:s|ed|ing)?\b/,
      /\btrade\s+(?:places|spots|positions|sides)\b/,
      /\bswitched\s+(?:places|spots|positions|sides)\b/,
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
    concept: 'unexplained_entry',
    patterns: [
      /\bdid\s+not\s+(?:write|add|log|make|type|record)\b/,
      /\bnever\s+(?:wrote|added|logged|made|recorded)\b/,
      /\bwithout\s+me\s+(?:writing|adding|logging|recording)\b/,
      /\bnot\s+(?:my|mine|written\s+by\s+me|authored\s+by\s+me|made\s+by\s+me)\b/,
      /\bsomeone\s+(?:else|other\s+than\s+me|added|wrote|typed|left)\b/,
      /\bunauthorized\b/,
      /\bmysterious\s+(?:entry|note|message|log)\b/,
      /\bunknown\b/,
      /\bunexplained\b/,
      /\bstrange\s+(?:entry|note|message|log)\b|\bstrange\s+\?\?\?\s+(?:entry|note)\b/,
      /\bweird\s+(?:entry|note|message)\b/,
      /\bfake\s+(?:entry|note)\b/,
      /\bappeared\s+(?:by\s+itself|independently|in\s+my\s+log)\b/,
      /\balready\s+checked\s+behind\b/,
      /\bstop\s+turning\s+around\b/,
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

  const clauses = contextual.text
    .split(
      /[.!?;]+|\b(?:but|yet|however|although)\b|\band\s+(?=(?:also\s+)?(?:it|the|my|did|does|is|are|was|were|not|never|stopped)\b)/
    )
    .map((c) => c.trim())
    .filter((c) => c.length > 0);

  const concepts = new Set<string>();
  const negatedConcepts = new Set<string>();
  const contradictionReasons: string[] = [];

  for (const clause of clauses) {
    for (const rule of CONCEPT_RULES) {
      for (const pattern of rule.patterns) {
        const match = pattern.exec(clause);
        if (match === null) continue;

        if (rule.negatable && isClauseNegatedForPattern(clause, match.index)) {
          negatedConcepts.add(rule.concept);
        } else {
          concepts.add(rule.concept);
        }
        break;
      }
    }
  }

  for (const concept of concepts) {
    if (negatedConcepts.has(concept)) {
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
    const subjConcept = OBJECT_ID_TO_SUBJECT_CONCEPT[selObj];
    if (subjConcept !== undefined && !concepts.has(subjConcept)) {
      concepts.add(subjConcept);
      resolvedObjectContext = true;
    }
  }

  // Detect shotgun guessing when distinct unrelated abnormality signatures pile into one report
  const signatureBuckets: readonly boolean[] = [
    concepts.has('independent_action') || concepts.has('not_copying'),
    concepts.has('time_backward') ||
      concepts.has('time_frozen') ||
      concepts.has('time_fast_or_slow'),
    concepts.has('second_figure') && concepts.has('tv_subject'),
    concepts.has('shadow_toward_light'),
    concepts.has('nested_interior'),
    concepts.has('door_loops_room'),
    concepts.has('upside_down'),
    concepts.has('note_changes') &&
      (concepts.has('bed_subject') ||
        concepts.has('desk_subject') ||
        concepts.has('notebook_subject')),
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
  ];
  const unrelatedAnomalyClaimCount = signatureBuckets.filter(Boolean).length;

  return {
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
