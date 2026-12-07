import type {
  ObservationClause,
  StructuredObservation,
} from './structuredObservation.ts';
import { isPredicateNegated } from './structuredObservation.ts';

type BehaviorRule = {
  concept: string;
  scope: readonly string[];
  predicate: RegExp;
  requires?: readonly RegExp[];
  relation?: string;
  excludes?: RegExp;
  intrinsicNegative?: boolean;
  ignoreWhenPlayerSubject?: boolean;
};

const WORD_NUMBERS: Readonly<Record<string, number>> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  fifteen: 15,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
};

function parseSmallNumber(token: string): number | null {
  const mapped = WORD_NUMBERS[token];
  if (mapped !== undefined) return mapped;
  const parsed = Number(token);
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= 59
    ? parsed
    : null;
}

export function hasDecreasingClockNumbers(clause: string): boolean {
  const match =
    /\bfrom\s+([a-z0-9]+)(?:\s+past)?\s+to\s+([a-z0-9]+)(?:\s+past)?\b/.exec(
      clause
    );
  if (match === null) return false;
  const a = parseSmallNumber(match[1] ?? '');
  const b = parseSmallNumber(match[2] ?? '');
  return a !== null && b !== null && a > b;
}

function isPlayerSubjectAt(text: string, matchIndex: number): boolean {
  const before = text.slice(Math.max(0, matchIndex - 28), matchIndex);
  return /\b(?:i|we)\s+(?:(?:never|did not|do not|have not|will not|also|just|even)\s+){0,2}$/.test(
    before
  );
}

// Domain predicates compose subjects, action/state and relations. These rules
// enrich the existing knowledge-base concepts; they never access the reality.
const BEHAVIORS: readonly BehaviorRule[] = [
  {
    concept: 'door_handle_switched',
    scope: ['door'],
    predicate:
      /\b(?:switched|swapped|changed|moved|opposite|other|left|wrong)\b/,
    requires: [
      /\b(?:handle|knob|latch|grip)\b/,
      /\b(?:sides?|edges?|left|right)\b/,
    ],
    excludes:
      /\bi\s+(?:turned|twisted|rotated|pulled|pushed|grabbed|held)\s+(?:the\s+)?(?:door\s+)?(?:handle|knob|grip|latch)\b/,
  },
  {
    concept: 'bed_pattern_changes',
    scope: ['bed'],
    predicate:
      /\b(?:changed|changing|switched|circles?|dots?|replaced|morphed)\b/,
    requires: [
      /\b(?:pattern|blanket|quilt|duvet|diamonds?|triangles?|shapes|design)\b/,
    ],
  },
  {
    concept: 'window_two_moons',
    scope: ['window'],
    predicate:
      /\b(?:two|2|second|pair\s+of|duplicate|double|identical|matching|extra)\s+(?:(?:\w+\s+){0,2})?moons?\b|\bmoon\b.{0,24}\b(?:duplicate|second|pair|twin)\b/,
  },
  {
    concept: 'tv_rotated_room',
    scope: ['television'],
    predicate:
      /\b(?:upside_down|upside down|rotated|inverted|turned\s+sideways|turned\s+on\s+its\s+side|on\s+its\s+side|90\s*degrees|ninety\s*degrees|ceiling.{0,15}floor|floor.{0,15}ceiling)\b/,
    requires: [
      /\b(?:room|bedroom|broadcast|picture|image|feed|scene|screen|view)\b/,
    ],
    excludes: /\bi\s+(?:stood|leaned|tilted|turned)\s+(?:sideways|my\s+head)\b/,
  },
  {
    concept: 'independent_action',
    scope: ['mirror'],
    predicate:
      /\b(?:moves?|moving|moved|steps?|stepped|waved|waving|raises?|raised|actions?|movements?|took\s+off|walks?|walked|walking)\b/,
    requires: [
      /\b(?:independently|own|still|stationary|stay(?:ed)?\s+put|never\s+(?:waved|moved)|did\s+not\s+(?:wave|move)|do\s+not\s+(?:wave|move)|without\s+me)\b/,
    ],
    excludes:
      /\b(?:late|delay|lag|seconds?\s+later|beats?\s+behind|copied.{0,20}straight away|copied.{0,20}immediately)\b/,
    ignoreWhenPlayerSubject: true,
  },
  {
    concept: 'delayed_reflection',
    scope: ['mirror'],
    predicate:
      /\b(?:late|later|behind|beats?\s+behind|lag(?:s|ged|ging)?|delay(?:s|ed)?|earlier|previous|after\s+i\s+(?:did|moved|waved|stopped|finished)|before\s+(?:the\s+)?(?:mirror|reflection|double|glass)\s+(?:starts?|begins?|started)?\s*(?:to\s+)?(?:copy|copying|mov(?:e|ing)))\b/,
    requires: [
      /\b(?:copy|copies|copied|copying|repeat(?:s|ed|ing)?|mov(?:e|es|ed|ing|ements?)|actions?|body|double|reflection|took\s+off|did)\b/,
    ],
    excludes: /\b(?:figure|person|someone|silhouette)\b.{0,20}\bbehind\b/,
  },
  {
    concept: 'reflection_missing',
    scope: ['mirror'],
    predicate:
      /\b(?:missing|absent|gone|vanish(?:ed|es)?|disappear(?:ed|s)?|empty\s+room\s+where\s+i\s+should\s+be|no\s+(?:image|reflection)|nobody\s+(?:is\s+|was\s+)?reflected|cannot\s+see\s+myself|can\s+not\s+see\s+myself)\b/,
    intrinsicNegative: true,
  },
  {
    concept: 'wrong_appearance',
    scope: ['mirror'],
    predicate:
      /\b(?:different(?:ly)?|wrong|not\s+mine|not\s+wearing|not\s+put\s+on|did\s+not\s+put\s+on|not\s+my)\b/,
    requires: [
      /\b(?:outfit|clothes|clothing|dressed|wearing|coat|jacket|hat|appearance)\b/,
    ],
  },
  {
    concept: 'figure_behind',
    scope: ['mirror'],
    predicate:
      /\b(?:behind|over\s+(?:my\s+|the\s+)?(?:reflected\s+)?shoulder)\b/,
    requires: [
      /\b(?:someone|somebody|second|extra|another|figure|person|body|silhouette)\b/,
    ],
  },
  {
    concept: 'time_backward',
    scope: ['clock'],
    predicate:
      /\b(?:(?:(?:run(?:s|ning)?|ran|go(?:es|ing)?|went|mov(?:e|es|ed|ing)|tick(?:s|ed|ing)?)\s+)?backwards|reverse|reversed|rewind(?:s|ing)?|rewound|count(?:s|ing)?\s+down|decreas(?:e|es|ing)|wrong\s+way(?:\s+round)?|going\s+down)\b/,
  },
  {
    concept: 'clock_skips_minutes',
    scope: ['clock'],
    predicate:
      /\b(?:leap(?:s|t|ed)?|skip(?:s|ped|ping)?|jump(?:s|ed|ing)?|teleport(?:s|ed)?|increments|vanish(?:es|ed)?\s+in\s+(?:a\s+)?(?:single|one)\s+tick)\b/,
    requires: [/\b(?:minutes?|ahead|forwards?|time|tick|hand|clock)\b/],
  },
  {
    concept: 'clock_two_times',
    scope: ['clock'],
    predicate: /\b(?:two|extra|second|multiple|additional)\b/,
    requires: [/\b(?:hands?|pairs?|pointers?|times?|sets?)\b/],
  },
  {
    concept: 'watched_condition',
    scope: ['clock'],
    predicate:
      /\b(?:watch(?:ed|ing)?|star(?:e|ed|ing)|look(?:ed|ing)?\s+(?:at|directly)|in\s+(?:my\s+)?sight)\b/,
    requires: [
      /\b(?:when(?:ever)?|while|only|until|each\s+time|every\s+time|if|watch(?:ing)?\s+(?:the\s+)?(?:clock|dial)|look(?:ing)?\s+at\s+(?:the\s+)?(?:clock|dial))\b/,
    ],
    excludes:
      /\b(?:not|never)\s+(?:watch|look|stare)|stopped\s+(?:only\s+)?when\s+i\s+looked\s+away/,
  },
  {
    concept: 'resumes_unwatched',
    scope: ['clock'],
    predicate:
      /\b(?:resum(?:e|es|ed)|start(?:s|ed)?\s+(?:again|ticking)|(?:tick|move|advanc(?:e|es)|progress(?:es)?|run)(?:s|ed|d)?\s+(?:again|when|only|out)|advances?|progresses?|starts?\s+it)\b/,
    requires: [
      /\b(?:look(?:ed|ing)?\s+away|glanc(?:e|ed|ing)\s+away|turn(?:ed|ing)?\s+away|turn\s+my\s+back|not\s+watching|unwatched|out\s+of\s+my\s+sight)\b/,
    ],
    excludes: /\bstopped\s+(?:only\s+)?when\s+i\s+looked\s+away\b/,
  },
  {
    concept: 'second_figure',
    scope: ['television'],
    predicate:
      /\b(?:second|extra|another|additional|stranger|unfamiliar|somebody\s+else|someone\s+else|plus)\b/,
    requires: [
      /\b(?:person|occupant|body|figure|stranger|someone|somebody|entity|silhouette)\b/,
    ],
  },
  {
    concept: 'shows_bedroom',
    scope: ['television'],
    predicate: /\b(?:room|bedroom|here|broadcast|shot\s+of)\b/,
  },
  {
    concept: 'tv_frozen_room',
    scope: ['television'],
    predicate:
      /\b(?:stuck|frozen|old\s+(?:spot|position)|previous\s+(?:spot|position)|one\s+frame|stays?\s+still)\b/,
  },
  {
    concept: 'tv_missing_furniture',
    scope: ['television'],
    predicate:
      /\b(?:missing|absent|gone|empty\s+space|not\s+shown|does\s+not\s+show|is\s+not\s+shown)\b/,
    requires: [/\b(?:bed|desk|wardrobe|chair|furniture|belongs)\b/],
    intrinsicNegative: true,
  },
  {
    concept: 'tv_still_on_when_off',
    scope: ['television'],
    predicate: /\b(?:continues?|continued|keeps?|still|stayed|remains?)\b/,
    requires: [
      /\b(?:off|unpowered|unplugged|cut.{0,12}power|no\s+power)\b/,
      /\b(?:picture|broadcast(?:ing)?|display(?:s|ing)?|screen|on|lit)\b/,
    ],
    excludes:
      /\b(?:nothing\s+on\s+(?:the\s+)?screen|blank|black\s+screen|went\s+(?:black|dark|off))\b/,
  },
  {
    concept: 'shadow_toward_light',
    scope: ['lamp', 'shadow'],
    predicate: /\b(?:towards?|into|at|direction\s+of)\b/,
    requires: [
      /\b(?:shadow|dark\s+outline|dark\s+patch)\b/,
      /\b(?:lamp|bulb|light|illumination|lamplight|source)\b/,
    ],
    excludes: /\b(?:away\s+from|not\s+towards?|never\s+points?)\b/,
  },
  {
    concept: 'lamp_light_without_power',
    scope: ['lamp'],
    predicate:
      /\b(?:still|continues?|continued|remains?|stayed|keeps?|giving\s+off|emitting|producing)\b/,
    requires: [
      /\b(?:off|unplugged|unpowered|no\s+power|without\s+power)\b/,
      /\b(?:illumination|light|glow|glowing|shining|lit|brightness)\b/,
    ],
    excludes: /\b(?:no\s+(?:glow|light)|went\s+out|stays?\s+dark)\b/,
  },
  {
    concept: 'lamp_opposite_pool',
    scope: ['lamp'],
    predicate:
      /\b(?:illuminat(?:e|es|ed|ing|ion)|lights?(?:\s+up)?|lit|glow(?:s|ed|ing)?|bright\s+(?:spot|patch)|pool\s+of\s+light|lit\s+patch|shin(?:e|es|ing)|shone|brightness|bright|spotlight)\b/,
    relation: 'distant',
    excludes:
      /\b(?:not|never)\s+(?:on\s+|at\s+|from\s+)?(?:the\s+)?(?:opposite|other|far|across)|\b(?:opposite|other|far)\s+(?:side|end)\s+(?:is\s+|was\s+)?(?:dark|unlit)|\b(?:carried|carrying|brought|took|follow|follows|followed|track|tracks|tracked|chase|chases)\b|\b(?:i|player)\s+(?:walk|move|step)\w*\s+away|\b(?:moved?|walked)\b.{0,28}\b(?:lamp|light)\b/,
  },
  {
    concept: 'lamp_follows_player',
    scope: ['lamp'],
    predicate:
      /\b(?:follow(?:s|ed|ing)?|track(?:s|ed|ing)?|chas(?:e|es|ed|ing)|keeps?\s+up\s+with|moves?\s+with)\b/,
    requires: [
      /\b(?:bright|light|glow|patch|spot|pool|spotlight|beam)\b/,
      /\b(?:i|me|my\s+(?:feet|position|steps)|wherever\s+i|player)\b/,
    ],
  },
  {
    concept: 'nested_interior',
    scope: ['wardrobe'],
    predicate:
      /\b(?:miniature|small(?:er)?|tiny|scaled\s+down|nested|little|baby)\b/,
    requires: [
      /\b(?:wardrobes?|replicas?|copies|duplicates?|itself|copy)\b/,
      /\b(?:inside|within|interior|contain(?:s|ed)?|nested|one\s+another)\b/,
    ],
    excludes: /\bbox(?:es)?\b/,
  },
  {
    concept: 'wardrobe_flooded',
    scope: ['wardrobe'],
    predicate: /\b(?:flood(?:ed|ing)?|water|pool)\b/,
    excludes:
      /\b(?:bottle|glass|cup|jar|bucket|jug|container)\s+of\s+water|\bwater\s+bottle\b/,
  },
  {
    concept: 'wardrobe_changing_contents',
    scope: ['wardrobe'],
    predicate:
      /\b(?:different|chang(?:e|es|ed|ing)|swap(?:s|ped)?|replac(?:e|es|ed))\b/,
    requires: [
      /\b(?:clothes|garments|clothing|shirts?|outfits?|contents|collection)\b/,
      /\b(?:again|each|every|reopen(?:ed|ing)?|open(?:ed|ing|ings)?|between|swap(?:s|ped|ping)?|replac(?:e|es|ed)|chang(?:e|es|ed|ing)|last\s+time|previous)\b/,
    ],
    excludes:
      /\b(?:i|we)\s+(?:wore|wear(?:ing)?|put\s+on|tried\s+on|brought|bought)\b/,
  },
  {
    concept: 'wardrobe_floating_clothes',
    scope: ['wardrobe'],
    predicate:
      /\b(?:float(?:s|ed|ing)?|hover(?:s|ing)?|levitat(?:e|es|ing)|suspended|empty\s+(?:air|space)|unsupported)\b/,
    requires: [/\b(?:clothes|garments|clothing|shirts?|hanger)\b/],
  },
  {
    concept: 'door_loops_room',
    scope: ['door'],
    predicate:
      /\b(?:same|identical|repeats?|back\s+into|already\s+in|face\s+to\s+face\s+with\s+(?:this|the)\s+(?:very\s+)?(?:bed)?room|(?:shows?|reveals?|see|view\s+of|looks?\s+into)\s+(?:our|my|the|this)\s+(?:very\s+)?(?:bed)?room)\b/,
    requires: [/\b(?:bedroom|room)\b/],
    excludes: /\b(?:different|rearranged|altered|wrong\s+places)\b/,
  },
  {
    concept: 'door_altered_bedroom',
    scope: ['door'],
    predicate:
      /\b(?:different|rearranged|altered|wrong\s+places|different\s+places|another\s+bedroom)\b/,
    requires: [/\b(?:room|bedroom|layout|furniture|bed|desk)\b/],
  },
  {
    concept: 'door_other_world',
    scope: ['door'],
    predicate:
      /\b(?:cosmic|stars?|starry|cosmos|ocean|sea|universe|outer\s+space|night\s+sky|(?:another|other|different|alien)\s+world)\b/,
    excludes:
      /\b(?:paint(?:ed|ing)?|picture|poster|map|bottle|bucket|drawing)\b/,
  },
  {
    concept: 'door_other_world',
    scope: ['door'],
    predicate: /\b(?:water|lake|waves?|ocean|sea)\b/,
    relation: 'outside',
    excludes:
      /\b(?:bottle|glass|bucket|puddle|paint(?:ed|ing)?|picture|poster|leak(?:ed|ing)?|rain)\b/,
  },
  {
    concept: 'door_brick_wall',
    scope: ['door'],
    predicate: /\b(?:bricks?|bricked|brickwork|masonry|solid\s+wall)\b/,
  },
  {
    concept: 'upside_down',
    scope: ['window'],
    predicate:
      /\b(?:upside_down|inverted|sky.{0,20}bottom|ground.{0,20}(?:above|top)|earth\s+overhead|(?:hills?|rooftops?|houses?|buildings?)\s+hang(?:ing)?\s+(?:down\s+)?from\s+(?:the\s+)?(?:sky|top)|hanging\s+from\s+the\s+top)\b/,
    excludes: /\bi\s+(?:turned|tilted|tipped|moved)\s+my\s+head\b/,
  },
  {
    concept: 'window_split_weather',
    scope: ['window'],
    predicate: /\b(?:rain|raining|wet)\b/,
    requires: [/\b(?:sun|sunshine|sunny|clear|dry)\b/],
    excludes: /\b(?:later|then|changed\s+from|stopped)\b/,
  },
  {
    concept: 'window_inside_outside',
    scope: ['window'],
    predicate: /\b(?:inside|interior|bedroom|this\s+room|own\s+room)\b/,
    requires: [
      /\b(?:outside|outdoors|exterior|other\s+side|view|window|looking)\b/,
    ],
  },
  {
    concept: 'window_following_moon',
    scope: ['window'],
    predicate:
      /\b(?:follow(?:s|ed|ing)?|track(?:s|ed|ing)?|slides?|moves?|moving|lines?\s+up|lined\s+up|opposite)\b/,
    requires: [/\bmoon\b/, /\b(?:me|my|player|position|sideways)\b/],
  },
  {
    concept: 'pillow_returned',
    scope: ['bed', 'pillow'],
    predicate:
      /\b(?:return(?:s|ed|ing)?|reset(?:s|ting)?|puts?\s+itself\s+back|replac(?:e|es|ed|ing)\s+itself)\b/,
    requires: [/\b(?:pillow|itself)\b/],
    excludes: /\bi\s+(?:put|returned|replaced)\b/,
  },
  {
    concept: 'bed_underneath_bump',
    scope: ['bed'],
    predicate:
      /\b(?:crawl(?:s|ed|ing)?|writh(?:e|es|ing)|wriggl(?:e|es|ing)|mov(?:e|es|ing|ement)|bulg(?:e|es|ing)|lump|bump)\b/,
    requires: [
      /\b(?:under|beneath|underneath)\b/,
      /\b(?:blanket|sheet|cover|bed|quilt|duvet)\b/,
    ],
  },
  {
    concept: 'bed_floating_pillow',
    scope: ['bed', 'pillow'],
    predicate:
      /\b(?:float(?:s|ing)?|levitat(?:e|es|ing)|hover(?:s|ed|ing)?|suspended|air\s+gap|visible\s+air|daylight\s+between|gap\s+between|space\s+between)\b/,
    requires: [/\b(?:pillow|cushion|mattress)\b/],
  },
  {
    concept: 'bed_impossible_length',
    scope: ['bed'],
    predicate:
      /\b(?:stretch(?:es|ed|ing)?|extend(?:s|ed|ing)?|elongat(?:e|es|ed)|longer|lengthwise|grew|grows?)\b/,
    requires: [/\b(?:bed|mattress|length|foot)\b/],
    excludes: /\bpillow\b.{0,12}\bmoved\b/,
  },
  {
    concept: 'desk_endless_page',
    scope: ['desk', 'notebook'],
    predicate: /\b(?:same|identical|repeat(?:s|ed|ing)?|previous|cycling)\b/,
    requires: [
      /\b(?:pages?|content|text|writing|words)\b/,
      /\b(?:turn(?:s|ed|ing)?|flip(?:s|ped|ping)?|new|next|each|every|different\s+page|cycling)\b/,
    ],
    excludes:
      /\b(?:not\s+turn|never\s+turn|did\s+not\s+turn|not\s+flip|never\s+flip)\b/,
  },
  {
    concept: 'desk_rewriting_book',
    scope: ['desk', 'notebook'],
    predicate:
      /\b(?:chang(?:e|es|ed|ing)|rewrit(?:e|es|ing)|replac(?:e|es|ing)|morph(?:s|ing)?)\b/,
    requires: [
      /\b(?:words|text|writing|page|book|notebook)\b/,
      /\b(?:stationary|still\s+open|already\s+open|same\s+page|what\s+it\s+says|while|never\s+turned|did\s+not\s+turn|independently)\b/,
    ],
    excludes: /\bturning\s+to\s+the\s+next\s+page\b/,
  },
  {
    concept: 'desk_impossible_mug',
    scope: ['desk', 'mug'],
    predicate:
      /\b(?:against\s+gravity|without\s+(?:a\s+)?spill(?:ing)?|not\s+spill(?:ing)?|never\s+spills?|def(?:y|ies|ying)\s+gravity|clings?\s+inside|upright.{0,20}surface)\b/,
    requires: [
      /\b(?:coffee|liquid|drink|contents|mug|cup)\b/,
      /\b(?:tilt(?:s|ed|ing)?|tip(?:s|ped|ping)?|sideways|side|gravity|vertical)\b/,
    ],
    excludes: /\b(?:came\s+out|spilled\s+normally|poured\s+out|drained)\b/,
    intrinsicNegative: true,
  },
  {
    concept: 'desk_duplicating_mug',
    scope: ['desk', 'mug'],
    predicate:
      /\b(?:duplicat(?:e|es|ed|ing)|multipl(?:y|ies|ied|ying)|clon(?:e|es|ed)|copies|several|three|two|four|[2-7]|extra|another)\b/,
    requires: [],
  },
  {
    concept: 'note_changes',
    scope: ['bed', 'pillow', 'note'],
    predicate:
      /\b(?:chang(?:e|es|ed|ing)|altered|different\s+messages?|read\s+differently|will\s+not\s+stay\s+the\s+same)\b/,
    requires: [/\b(?:note|slip|paper|letter|message|words|writing|text)\b/],
  },
  {
    concept: 'moved_position',
    scope: ['desk', 'mug', 'notebook', 'chair'],
    predicate:
      /\b(?:exchang(?:e|es|ed|ing)|swap(?:s|ped|ping)?|trad(?:e|es|ed|ing)|took\s+.{0,18}\bspot|relocat(?:e|ed|es|ing)|reposition(?:s|ed)?|displac(?:e|es|ed)|changed\s+positions?|different\s+spot|somewhere\s+else)\b/,
  },
  {
    concept: 'chair_watches_player',
    scope: ['chair'],
    predicate:
      /\b(?:face|faces|facing|point(?:s|ing)?\s+at|follow(?:s|ing)?|track(?:s|ing)?)\b/,
    requires: [
      /\b(?:me|my|player)\b/,
      /\b(?:turn(?:s|ed|ing)?|rotat(?:e|es|ed|ing)|swivel(?:s|led|ing)?|wherever|keeps?|circle|around)\b/,
    ],
  },
  {
    concept: 'chair_floating',
    scope: ['chair'],
    predicate:
      /\b(?:float(?:s|ed|ing)?|hover(?:s|ed|ing)?|levitat(?:e|es|ing)|suspended|hanging|clear\s+of\s+the\s+floor|off\s+the\s+ground|air\s+gap|gap\s+under(?:neath)?)\b/,
  },
  {
    concept: 'chair_empty_seat',
    scope: ['chair'],
    predicate: /\b(?:vanish(?:es|ed)?|disappear(?:s|ed)?|fades?\s+out)\b/,
    requires: [/\b(?:near|close|approach|retreat|away|back)\b/],
    excludes: /\b(?:behind|hidden\s+by|blocked\s+by)\b/,
  },
];

function inScope(clause: ObservationClause, scope: readonly string[]): boolean {
  if (scope.some((id) => clause.objects.includes(id))) return true;
  return scope.includes(clause.contextObjectId) && clause.objects.length === 0;
}

function sameFrameGroups(
  clauses: readonly ObservationClause[]
): readonly (readonly ObservationClause[])[] {
  const frames: ObservationClause[][] = [];
  let current: ObservationClause[] = [];
  for (const clause of clauses) {
    if (
      current.length > 0 &&
      /^(?:then|later|afterwards|before\s+that|after\s+that)\b/.test(
        clause.text
      )
    ) {
      frames.push(current);
      current = [];
    }
    current.push(clause);
  }
  if (current.length > 0) frames.push(current);
  return frames;
}

function composeFrameConcepts(
  frame: readonly ObservationClause[],
  selectedObjectId: string,
  concepts: Set<string>,
  negatedConcepts: Set<string>
): void {
  const hasScope = (targets: readonly string[]) =>
    targets.includes(selectedObjectId) ||
    frame.some((c) => targets.some((t) => c.objects.includes(t)));

  const frameText = frame.map((c) => c.text).join(' ; ');

  // A01: mirror reflection moves while player is still / did not act
  if (hasScope(['mirror'])) {
    const playerStillClause = frame.some(
      (c) =>
        /\b(?:i|me)\b/.test(c.text) &&
        /\b(?:still|stationary|stayed\s+put|did\s+not\s+(?:move|wave)|never\s+(?:moved|waved)|stopped\s+moving)\b/.test(
          c.text
        )
    );
    const reflectionActs = frame.some(
      (c) =>
        /\b(?:reflection|other\s+me|double|person\s+reflected|mirrored?\s+(?:me|self|figure|image)|glass)\b/.test(
          c.text
        ) &&
        /\b(?:waved?|waving|moved?|moving|took\s+off|took\s+(?:a\s+)?steps?|step(?:s|ped)?|raised|walked?)\b/.test(
          c.text
        ) &&
        !/\b(?:not|never)\b.{0,12}\b(?:waved?|moved?|moving|stepped?|walked?)/.test(
          c.text
        )
    );
    if (playerStillClause && reflectionActs) {
      concepts.add('reflection_subject');
      concepts.add('independent_action');
      concepts.add('player_still');
      negatedConcepts.delete('independent_action');
    }

    // Detect explicit normal/synchronous copying so it is not misread as A01
    if (
      /\bmirror\b.{0,22}\b(?:copied|copies|matched|follows?)\b.{0,24}\b(?:straight\s+away|immediately|at\s+once|simultaneously)\b/.test(
        frameText
      )
    ) {
      concepts.add('reflection_normal_sync');
    }

    // Detect explicit mirror reflection presence to flag contradictions with A14
    if (
      frame.some(
        (c) =>
          /\b(?:reflection|image|double)\b.{0,22}\b(?:is|was)\s+(?:clearly\s+)?(?:present|visible)\b/.test(
            c.text
          ) && !/\b(?:not|no|never)\b/.test(c.text)
      )
    ) {
      concepts.add('reflection_present');
    }

    // A13: "I finish moving before the mirror starts copying"
    if (
      /\b(?:finish|finished|stop|stopped)\s+mov(?:e|ing)\b.{0,28}\b(?:before|until)\b.{0,24}\b(?:mirror|reflection)\b.{0,20}\b(?:copy|copying|moves?|moving)\b/.test(
        frameText
      )
    ) {
      concepts.add('mirror_subject');
      concepts.add('delayed_reflection');
    }
  }

  // A02 decreasing sequence & A22 watched freeze vs unwatched resume
  if (hasScope(['clock'])) {
    if (frame.some((c) => hasDecreasingClockNumbers(c.text))) {
      concepts.add('clock_subject');
      concepts.add('time_backward');
    }

    const watchedCue =
      /\b(?:watch(?:ed|ing)?|star(?:e|ed|ing)|look(?:ed|ing)?\s+(?:at|directly)|in\s+(?:my\s+)?sight|look\s+at\s+the\s+(?:dial|clock))\b/;
    const unwatchedCue =
      /\b(?:look(?:ed|ing)?\s+away|glanc(?:e|ed|ing)\s+away|turn(?:ed|ing)?\s+away|turn\s+my\s+back|out\s+of\s+my\s+sight|not\s+watching)\b/;
    const resumeCue =
      /\b(?:starts?(?:\s+it|\s+ticking|\s+again)?|resum(?:e|es|ed)|advanc(?:e|es|ed)|progress(?:es|ed)?|ticks?\s+again|runs?\s+again)\b/;
    const hasStopVerb = (text: string) =>
      /\b(?:stops?|stopped|quits?(?:\s+ticking)?|freez(?:e|es|ing)|froze|refuses?\s+to\s+tick)\b/.test(
        text
      );

    const directUnwatchedStop = frame.some(
      (c) =>
        /\b(?:when(?:ever)?|while|if|once|after|as)\s+(?:i\s+(?:am\s+)?)?(?:look(?:ed|ing)?\s+away|glanc(?:e|ed|ing)\s+away|turn(?:ed|ing)?\s+away|turn\s+my\s+back|not\s+watching|out\s+of\s+(?:my\s+)?sight)\b[^;]{0,24}\b(?:stops?|stopped|quits?|freez(?:e|es|ing)|froze|refuses?\s+to\s+tick)\b/.test(
          c.text
        ) ||
        /\b(?:stops?|stopped|quits?|freez(?:e|es|ing)|froze|refuses?\s+to\s+tick)\b[^;]{0,18}\b(?:only\s+)?(?:when(?:ever)?|while|if|after)\b[^;]{0,18}\b(?:look(?:ed|ing)?\s+away|glanc(?:e|ed|ing)\s+away|turn(?:ed|ing)?\s+away|turn\s+my\s+back|not\s+watching|out\s+of\s+(?:my\s+)?sight)\b/.test(
          c.text
        )
    );
    const directWatchedResume = frame.some(
      (c) =>
        /(?:when(?:ever)?|while|if)\s+(?:i\s+(?:am\s+)?)?(?:watch(?:ed|ing)?|star(?:e|ed|ing)|look(?:ed|ing)?\s+at(?:\s+the\s+(?:clock|dial|it))?)\b[^;]{0,22}\b(?:starts?|resum(?:e|es|ed)|ticks?\s+again|runs?\s+again|advances?|progresses?|only\s+ticks?)\b/.test(
          c.text
        ) ||
        /(?:starts?|resum(?:e|es|ed)|ticks?(?:\s+again)?|runs?(?:\s+again)?|advances?|progresses?)\b[^;]{0,18}\b(?:when(?:ever)?|while|if)\s+(?:i\s+(?:am\s+)?)?(?:watch(?:ed|ing)?|star(?:e|ed|ing)|look(?:ed|ing)?\s+at)\b/.test(
          c.text
        ) ||
        /\bonly\s+(?:ticks?|moves?|runs?|advances?)\s+when\s+(?:i\s+)?(?:watch|star(?:e|ing)|look\s+at)\b/.test(
          c.text
        )
    );

    if (directUnwatchedStop || directWatchedResume) {
      concepts.add('clock_wrong_polarity');
    } else {
      const hasWatchedFreeze =
        frame.some((c) => watchedCue.test(c.text) && hasStopVerb(c.text)) ||
        (frame.some((c) => watchedCue.test(c.text)) &&
          frame.some((c) => hasStopVerb(c.text)) &&
          !/\bnot\s+watching\b/.test(frameText));
      const hasUntilUnwatchedResume = frame.some(
        (c) =>
          hasStopVerb(c.text) &&
          /\b(?:till|until)\b.{0,16}/.test(c.text) &&
          unwatchedCue.test(c.text)
      );
      const hasUnwatchedResume =
        hasUntilUnwatchedResume ||
        frame.some(
          (c) =>
            unwatchedCue.test(c.text) &&
            (resumeCue.test(c.text) ||
              /\bonly\s+(?:progress|advanc|tick)/.test(c.text))
        );
      if (hasWatchedFreeze && hasUnwatchedResume) {
        concepts.add('clock_subject');
        concepts.add('time_frozen');
        concepts.add('clock_watched_freeze');
        concepts.add('watched_condition');
        concepts.add('resumes_unwatched');
      } else if (hasWatchedFreeze) {
        concepts.add('clock_subject');
        concepts.add('time_frozen');
        concepts.add('watched_condition');
      } else if (hasUnwatchedResume) {
        concepts.add('clock_subject');
        concepts.add('time_frozen');
        concepts.add('clock_watched_freeze');
        concepts.add('watched_condition');
        concepts.add('resumes_unwatched');
      }
    }
  }

  // A19 & A23 power-off vs active output across clauses
  if (hasScope(['television'])) {
    const hasPowerOff = frame.some((c) =>
      /\b(?:cut\b.{0,24}\bpower|power(?:ed)?\s+(?:is\s+)?off|turned\s+(?:\w+\s+){0,3}off|switched\s+(?:\w+\s+){0,3}off|shut\s+(?:\w+\s+){0,3}off|unplugged|unpowered|(?:off|power)\s+switch.{0,12}\boff)\b/.test(
        c.text
      )
    );
    const hasOutput = frame.some(
      (c) =>
        (/\b(?:picture|broadcast(?:ing)?|display(?:s|ing)?|screen|image|showing|feed)\b.{0,24}\b(?:continued|continues|keeps?|still|remains?|stayed|stays|kept|on|live|active|got\s+a\s+picture)\b/.test(
          c.text
        ) ||
          /\b(?:kept|keeps?|continued?|remains?|still|stayed)\s+(?:broadcasting|showing|playing|displaying|streaming|running|on|lit|got\s+a\s+picture)\b/.test(
            c.text
          )) &&
        !/\b(?:nothing\s+on\s+screen|blank|black\s+screen|no\s+picture)\b/.test(
          c.text
        )
    );
    if (hasPowerOff && hasOutput) {
      concepts.add('tv_subject');
      concepts.add('tv_still_on_when_off');
    }
  }

  if (hasScope(['lamp'])) {
    const hasPowerOff = frame.some((c) =>
      /\b(?:turned\s+off|switched\s+off|unplugged|unpowered|no\s+power|without\s+power)\b/.test(
        c.text
      )
    );
    const hasGlow = frame.some(
      (c) =>
        /\b(?:light|glow(?:s|ing)?|lit|shining|shine|illumination|giving\s+off\s+light)\b/.test(
          c.text
        ) &&
        /\b(?:stayed|stay|still|continues?|continued|keeps?|giving\s+off|remains?|even\s+unplugged)\b/.test(
          c.text
        ) &&
        !/\b(?:no\s+(?:glow|light)|went\s+out|dark)\b/.test(c.text)
    );
    if (hasPowerOff && hasGlow) {
      concepts.add('lamp_subject');
      concepts.add('lamp_light_without_power');
    }
  }

  if (hasScope(['wardrobe'])) {
    const recursiveScale =
      /\b(?:smaller and smaller|progressively smaller|successively smaller|shrinks? (?:each|every))\b/.test(
        frameText
      );
    const repeatedStructure =
      /\b(?:copies|replicas?|duplicat(?:e|es|ed)|repeating|nested)\b/.test(
        frameText
      );
    if (
      recursiveScale &&
      repeatedStructure &&
      !/\b(?:not|never|no)\b/.test(frameText)
    ) {
      concepts.add('nested_interior');
    }
  }

  // A39, A40, A41, A09 desk compositions across clauses
  if (hasScope(['desk', 'notebook', 'mug'])) {
    const turnedPage = frame.some(
      (c) =>
        /\b(?:turn(?:ed|s|ing)?|flip(?:ped|s|ping)?)\s+(?:to\s+)?(?:a\s+|an\s+|the\s+)?(?:new|next|different|another)?\s*pages?\b/.test(
          c.text
        ) && !/\b(?:not|never)\b/.test(c.text)
    );
    const samePage = frame.some((c) =>
      /\b(?:previous|same|identical)\s+page\b|\bpage.{0,18}\bsame\b/.test(
        c.text
      )
    );
    const fixedSpread = frame.some(
      (c) =>
        /\b(?:stuck|fixed|trapped|frozen|locked) (?:on|at) (?:the |these |those )?(?:(?:same|two|2|one|1) )*(?:pages?|spread)\b/.test(
          c.text
        ) && !/\b(?:not|never|glue|glued|torn)\b/.test(c.text)
    );
    if ((turnedPage && samePage) || fixedSpread) {
      concepts.add('desk_subject');
      concepts.add('desk_endless_page');
    }

    const notTurnedPage = frame.some((c) =>
      /\b(?:never|not)\s+(?:turned|flipped)\s+(?:a\s+|the\s+)?page\b|\b(?:stationary|still\s+open|already\s+open|lay\s+open|right\s+before\s+me|in\s+front\s+of\s+me|on\s+(?:its|their)\s+own|by\s+(?:itself|themselves)|independently)\b|\b(?:while|as)\s+(?:(?:the\s+|this\s+)?(?:book|notebook|page)\s+(?:is|was|lay)\s+(?:still\s+)?open|i\s+(?:watch|read|look)(?:ed|ing)?)\b/.test(
        c.text
      )
    );
    const textChanged =
      frame.some((c) =>
        /\b(?:text|words?|writing|note|sentences?|letters?|book|notebook|page)\b.{0,28}\b(?:change|changes|changed|changing|rewrit(?:e|es|ing)|rewrote|morph(?:s|ed|ing)?|alter(?:s|ed|ing)?|shift(?:s|ed|ing)?)\b|\b(?:rewrit(?:e|es|ing)|rewrote|chang(?:e|es|ed|ing)|morph(?:s|ed|ing)?|alter(?:s|ed|ing)?)\b.{0,18}\b(?:text|words?|writing|note|sentences?|letters?)\b/.test(
          c.text
        )
      ) &&
      !frame.some((c) =>
        /\bturning\s+to\s+(?:a\s+|the\s+)?(?:next|new)\s+page\b|\bwhen\s+i\s+(?:turn|flip)\s+(?:a\s+|the\s+)?page\b/.test(
          c.text
        )
      );
    if (notTurnedPage && textChanged) {
      concepts.add('desk_subject');
      concepts.add('desk_rewriting_book');
    }

    const tilted = frame.some((c) =>
      /\b(?:tilted|tipped|leaning over|sideways|horizontal|lies\s+sideways|faces\s+sideways|on\s+its\s+side)\b/.test(
        c.text
      )
    );
    const clingsNoSpill = frame.some(
      (c) =>
        /\b(?:clings?\s+inside|without\s+(?:a\s+)?spill(?:ing)?|does\s+not\s+spill|never\s+spills?|not\s+spill(?:ing)?|stays?\s+(?:inside|sideways)|upright.{0,20}surface|against\s+gravity|def(?:y|ies|ying)\s+gravity)\b/.test(
          c.text
        ) && !/\b(?:came\s+out|spilled\s+normally)\b/.test(c.text)
    );
    const retainedContents = frame.some((c) =>
      /\b(?:no (?:coffee|liquid|drink)|nothing|(?:coffee|liquid|drink|contents) (?:is |are |does |did )?not) (?:is |was )?(?:pour(?:ing|s)?|fall(?:ing|s)?|com(?:e|es|ing)|leak(?:ing|s)?|spill(?:ing|s)?)\b|\bwithout making a mess\b|\b(?:contents|coffee|liquid) (?:remain|stay)(?:s|ed)? (?:inside|in)\b/.test(
        c.text
      )
    );
    const deniedTilt =
      /\b(?:not|never) (?:tilted|tipped|sideways|leaning|horizontal)\b/.test(
        frameText
      );
    if (tilted && !deniedTilt && (clingsNoSpill || retainedContents)) {
      concepts.add('desk_subject');
      concepts.add('desk_impossible_mug');
    }

    if (
      /\b(?:cup|mug)\b.{0,18}\btook\b.{0,20}\b(?:book|notebook)'?s?\s+spot\b/.test(
        frameText
      ) ||
      /\b(?:book|notebook)\b.{0,18}\btook\b.{0,20}\b(?:cup|mug)'?s?\s+spot\b/.test(
        frameText
      )
    ) {
      concepts.add('desk_subject');
      concepts.add('desk_items_subject');
      concepts.add('moved_position');
    }
  }

  // A32 split weather & A47 contradiction across clauses in the same frame
  if (hasScope(['window'])) {
    const hasRain = frame.some((c) =>
      /\b(?:rain(?:ing|storm)?|storm(?:ing|y)?|wet|downpour)\b/.test(c.text)
    );
    const hasSun = frame.some((c) =>
      /\b(?:sun(?:shine|ny|light)?|clear|dry|daylight)\b/.test(c.text)
    );
    const hasSplitRef = frame.some((c) =>
      /\b(?:panes?|half|halves|side|sides|neighbour|neighbor|other|left|right)\b/.test(
        c.text
      )
    );
    if (hasRain && hasSun && hasSplitRef) {
      concepts.add('window_subject');
      concepts.add('window_split_weather');
    }
    if (
      frame.some((c) =>
        /\b(?:only\s+|just\s+|a\s+)single\s+moon\b|\bonly\s+one\s+moon\b/.test(
          c.text
        )
      )
    ) {
      concepts.add('window_single_moon');
    }
  }
}

export function deriveObservationConcepts(observation: StructuredObservation): {
  concepts: string[];
  negatedConcepts: string[];
} {
  const concepts = new Set<string>();
  const negatedConcepts = new Set<string>();
  for (const clause of observation.clauses) {
    for (const rule of BEHAVIORS) {
      if (
        !inScope(clause, rule.scope) ||
        (rule.relation !== undefined &&
          !clause.relations.includes(rule.relation)) ||
        rule.excludes?.test(clause.text) ||
        rule.requires?.some((pattern) => !pattern.test(clause.text))
      )
        continue;
      const match = rule.predicate.exec(clause.text);
      if (match === null) continue;
      if (
        rule.ignoreWhenPlayerSubject &&
        isPlayerSubjectAt(clause.text, match.index)
      ) {
        continue;
      }
      const negative =
        isPredicateNegated(clause.text, match.index) &&
        !(
          rule.intrinsicNegative &&
          /^(?:no |nobody |can not |without |not |never )/.test(match[0])
        );
      (negative ? negatedConcepts : concepts).add(rule.concept);
    }
  }

  for (const frame of sameFrameGroups(observation.clauses)) {
    composeFrameConcepts(
      frame,
      observation.selectedObjectId,
      concepts,
      negatedConcepts
    );
  }

  return { concepts: [...concepts], negatedConcepts: [...negatedConcepts] };
}

/** Reject grammatical denial even when a legacy regex spans the whole clause. */
export function deniesConcept(clause: string, concept: string): boolean {
  if (concept.endsWith('_subject')) return false;
  if (/\bnot true that\b|\bfalse that\b/.test(clause)) return true;
  for (const rule of BEHAVIORS) {
    if (rule.concept !== concept) continue;
    const match = rule.predicate.exec(clause);
    if (
      match !== null &&
      !(
        rule.ignoreWhenPlayerSubject && isPlayerSubjectAt(clause, match.index)
      ) &&
      isPredicateNegated(clause, match.index) &&
      !(rule.intrinsicNegative && /^(?:no |nobody |can not )/.test(match[0]))
    )
      return true;
  }
  return false;
}
