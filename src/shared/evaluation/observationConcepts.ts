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
  excludes?: RegExp;
  intrinsicNegative?: boolean;
};

// Domain predicates compose subjects, action/state and relations. These rules
// enrich the existing knowledge-base concepts; they never access the reality.
const BEHAVIORS: readonly BehaviorRule[] = [
  {
    concept: 'door_handle_switched',
    scope: ['door'],
    predicate:
      /\b(?:switched|swapped|changed|moved|opposite|other|left|wrong)\b/,
    requires: [/\b(?:handle|knob|latch)\b/, /\b(?:sides?|left|right)\b/],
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
    predicate: /\b(?:two|2|second|extra|another|double)\b/,
    requires: [/\bmoons?\b/],
  },
  {
    concept: 'tv_rotated_room',
    scope: ['television'],
    predicate:
      /\b(?:upside_down|upside down|rotated|inverted|sideways|ceiling.{0,15}floor|floor.{0,15}ceiling)\b/,
    requires: [
      /\b(?:room|bedroom|broadcast|picture|image|feed|scene|screen)\b/,
    ],
  },
  {
    concept: 'independent_action',
    scope: ['mirror'],
    predicate:
      /\b(?:moves?|moving|moved|steps?|stepped|waved|waving|raises?|raised|actions?|movements?)\b/,
    requires: [
      /\b(?:independently|own|still|stationary|never|did not|do not|without me)\b/,
    ],
    excludes: /\b(?:late|delay|lag|seconds? later|beats? behind)\b/,
  },
  {
    concept: 'delayed_reflection',
    scope: ['mirror'],
    predicate:
      /\b(?:late|later|behind|lag(?:s|ged|ging)?|delay(?:s|ed)?|earlier|previous)\b/,
    requires: [
      /\b(?:copy|copies|copied|copying|repeat(?:s|ed|ing)?|mov(?:e|es|ed|ing|ements?)|actions?|body|double|reflection)\b/,
    ],
    excludes: /\b(?:figure|person|someone|silhouette)\b.{0,20}\bbehind\b/,
  },
  {
    concept: 'reflection_missing',
    scope: ['mirror'],
    predicate:
      /\b(?:missing|absent|gone|vanish(?:ed|es)?|disappear(?:ed|s)?|no (?:image|reflection)|nobody (?:is |was )?reflected|cannot see myself|can not see myself)\b/,
    intrinsicNegative: true,
  },
  {
    concept: 'wrong_appearance',
    scope: ['mirror'],
    predicate: /\b(?:different|wrong|not mine|not wearing|not my)\b/,
    requires: [
      /\b(?:outfit|clothes|clothing|wearing|dressed|appearance|hat|coat)\b/,
    ],
  },
  {
    concept: 'figure_behind',
    scope: ['mirror'],
    predicate: /\b(?:behind|over (?:my |the )?(?:reflected )?shoulder)\b/,
    requires: [
      /\b(?:someone|somebody|second|extra|another|figure|person|body|silhouette)\b/,
    ],
  },
  {
    concept: 'time_backward',
    scope: ['clock'],
    predicate:
      /\b(?:backwards|reverse|reversed|rewind(?:s|ing)?|rewound|count(?:s|ing)? down|decreas(?:e|es|ing))\b/,
  },
  {
    concept: 'clock_skips_minutes',
    scope: ['clock'],
    predicate:
      /\b(?:leap(?:s|t|ed)?|skip(?:s|ped|ping)?|jump(?:s|ed|ing)?|teleport(?:s|ed)?|increments)\b/,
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
    predicate: /\b(?:watch(?:ed|ing)?|stare|look(?:ing)?|sight)\b/,
    requires: [
      /\b(?:stop(?:s|ped)?|freeze|freezes|frozen|only|refus(?:e|es)|away)\b/,
    ],
  },
  {
    concept: 'second_figure',
    scope: ['television'],
    predicate:
      /\b(?:second|extra|another|additional|stranger|unfamiliar|plus)\b/,
    requires: [
      /\b(?:person|occupant|body|figure|stranger|someone|entity|silhouette)\b/,
    ],
  },
  {
    concept: 'shows_bedroom',
    scope: ['television'],
    predicate: /\b(?:room|bedroom|here|broadcast)\b/,
  },
  {
    concept: 'tv_frozen_room',
    scope: ['television'],
    predicate:
      /\b(?:stuck|frozen|old (?:spot|position)|previous (?:spot|position)|one frame|stays? still)\b/,
  },
  {
    concept: 'tv_missing_furniture',
    scope: ['television'],
    predicate:
      /\b(?:missing|absent|empty space|not shown|does not show|is not shown)\b/,
    requires: [/\b(?:bed|desk|wardrobe|chair|furniture)\b/],
    intrinsicNegative: true,
  },
  {
    concept: 'tv_still_on_when_off',
    scope: ['television'],
    predicate: /\b(?:continues?|continued|keeps?|still|stayed|remains?)\b/,
    requires: [
      /\b(?:off|unpowered|unplugged|cut.{0,12}power|no power)\b/,
      /\b(?:picture|broadcast(?:ing)?|display(?:s|ing)?|screen|on|lit)\b/,
    ],
  },
  {
    concept: 'shadow_toward_light',
    scope: ['lamp', 'shadow'],
    predicate: /\b(?:towards?|into|at|direction of)\b/,
    requires: [
      /\b(?:shadow|dark outline)\b/,
      /\b(?:lamp|bulb|light|illumination|lamplight|source)\b/,
    ],
    excludes: /\b(?:away from|not towards?|never points?)\b/,
  },
  {
    concept: 'lamp_light_without_power',
    scope: ['lamp'],
    predicate: /\b(?:still|continues?|continued|remains?|stayed|keeps?)\b/,
    requires: [
      /\b(?:off|unplugged|unpowered|no power|without power)\b/,
      /\b(?:illumination|light|glow|glowing|shining|lit|brightness)\b/,
    ],
  },
  {
    concept: 'lamp_opposite_pool',
    scope: ['lamp'],
    predicate: /\b(?:opposite|other side|across the room|far away|far from)\b/,
    requires: [/\b(?:light|brightness|bright|illumination|pool|patch)\b/],
  },
  {
    concept: 'lamp_follows_player',
    scope: ['lamp'],
    predicate:
      /\b(?:follow(?:s|ed|ing)?|track(?:s|ed|ing)?|chas(?:e|es|ed|ing))\b/,
    requires: [/\b(?:me|my feet|player|my position)\b/],
  },
  {
    concept: 'nested_interior',
    scope: ['wardrobe'],
    predicate: /\b(?:miniature|small(?:er)?|tiny|scaled down|nested|little)\b/,
    requires: [
      /\b(?:wardrobes?|replicas?|copies|duplicates?|itself)\b/,
      /\b(?:inside|within|interior|contain(?:s|ed)?|nested|one another)\b/,
    ],
  },
  {
    concept: 'wardrobe_flooded',
    scope: ['wardrobe'],
    predicate: /\b(?:flood(?:ed|ing)?|water|pool)\b/,
    excludes: /\b(?:bottle|glass|bucket|container)\b/,
  },
  {
    concept: 'wardrobe_changing_contents',
    scope: ['wardrobe'],
    predicate:
      /\b(?:different|chang(?:e|es|ed|ing)|swap(?:s|ped)?|replac(?:e|es|ed))\b/,
    requires: [
      /\b(?:clothes|garments|clothing|contents|collection)\b/,
      /\b(?:again|each|every|reopen|reopening|open|openings|between|different)\b/,
    ],
  },
  {
    concept: 'wardrobe_floating_clothes',
    scope: ['wardrobe'],
    predicate:
      /\b(?:float(?:s|ed|ing)?|hover(?:s|ing)?|levitat(?:e|es|ing)|suspended|empty (?:air|space)|unsupported)\b/,
    requires: [/\b(?:clothes|garments|clothing|hanger)\b/],
  },
  {
    concept: 'door_loops_room',
    scope: ['door'],
    predicate: /\b(?:same|identical|repeats?|back into|already in)\b/,
    requires: [/\b(?:bedroom|room)\b/],
    excludes: /\b(?:different|rearranged|altered|wrong places)\b/,
  },
  {
    concept: 'door_altered_bedroom',
    scope: ['door'],
    predicate:
      /\b(?:different|rearranged|altered|wrong places|different places)\b/,
    requires: [/\b(?:room|bedroom|layout|furniture|bed|desk)\b/],
  },
  {
    concept: 'door_other_world',
    scope: ['door'],
    predicate:
      /\b(?:cosmic|stars?|ocean|sea|universe|space|another world|different world)\b/,
  },
  {
    concept: 'door_brick_wall',
    scope: ['door'],
    predicate: /\b(?:bricks?|bricked|masonry)\b/,
  },
  {
    concept: 'upside_down',
    scope: ['window'],
    predicate:
      /\b(?:upside_down|inverted|sky.{0,20}bottom|ground.{0,20}(?:above|top)|earth overhead|hanging from the top)\b/,
  },
  {
    concept: 'window_split_weather',
    scope: ['window'],
    predicate: /\b(?:rain|raining|wet)\b/,
    requires: [/\b(?:sun|sunshine|sunny|clear|dry)\b/],
    excludes: /\b(?:later|then|changed from|stopped)\b/,
  },
  {
    concept: 'window_inside_outside',
    scope: ['window'],
    predicate: /\b(?:inside|interior|bedroom|this room|own room)\b/,
    requires: [
      /\b(?:outside|outdoors|exterior|other side|view|window|looking)\b/,
    ],
  },
  {
    concept: 'window_following_moon',
    scope: ['window'],
    predicate:
      /\b(?:follow(?:s|ed|ing)?|track(?:s|ed|ing)?|slides?|moves?|moving)\b/,
    requires: [/\bmoon\b/, /\b(?:me|my|player|position|sideways)\b/],
  },
  {
    concept: 'pillow_returned',
    scope: ['bed', 'pillow'],
    predicate:
      /\b(?:return(?:s|ed|ing)?|reset(?:s|ting)?|puts? itself back|replac(?:e|es|ed|ing) itself)\b/,
    requires: [/\b(?:pillow|itself)\b/],
    excludes: /\bi (?:put|returned|replaced)\b/,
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
      /\b(?:float(?:s|ing)?|levitat(?:e|es|ing)|hover(?:s|ing)?|suspended|air gap|visible air)\b/,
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
      /\b(?:turn(?:s|ed|ing)?|flip(?:s|ped|ping)?|new|next|each|every|different page|cycling)\b/,
    ],
    excludes: /\b(?:not turn|never turn|did not turn|not flip|never flip)\b/,
  },
  {
    concept: 'desk_rewriting_book',
    scope: ['desk', 'notebook'],
    predicate:
      /\b(?:chang(?:e|es|ed|ing)|rewrit(?:e|es|ing)|replac(?:e|es|ing)|morph(?:s|ing)?)\b/,
    requires: [
      /\b(?:words|text|writing|page|book|notebook)\b/,
      /\b(?:stationary|still open|already open|same page|while|never turned|did not turn|independently)\b/,
    ],
  },
  {
    concept: 'desk_impossible_mug',
    scope: ['desk', 'mug'],
    predicate:
      /\b(?:sideways|vertical|against gravity|without (?:a )?spill|not spill|never spills|def(?:y|ies|ying) gravity)\b/,
    requires: [
      /\b(?:coffee|liquid|drink|contents)\b/,
      /\b(?:tilt(?:s|ed|ing)?|tip(?:s|ped|ping)?|sideways|side|gravity|vertical)\b/,
    ],
  },
  {
    concept: 'desk_duplicating_mug',
    scope: ['desk', 'mug'],
    predicate:
      /\b(?:duplicat(?:e|es|ed|ing)|multipl(?:y|ies|ied|ying)|clon(?:e|es|ed)|copies|several|three|two|four|[2-7]|extra|another)\b/,
    requires: [/\b(?:mugs?|cups?)\b/],
  },
  {
    concept: 'moved_position',
    scope: ['desk', 'mug', 'notebook', 'chair'],
    predicate:
      /\b(?:exchang(?:e|es|ed|ing)|swap(?:s|ped|ping)?|trad(?:e|es|ed|ing)|relocat(?:e|es|ed|ing)|reposition(?:s|ed)?|displac(?:e|es|ed)|changed positions?|different spot|somewhere else)\b/,
  },
  {
    concept: 'chair_watches_player',
    scope: ['chair'],
    predicate:
      /\b(?:face|faces|facing|point(?:s|ing)? at|follow(?:s|ing)?|track(?:s|ing)?)\b/,
    requires: [
      /\b(?:me|my|player)\b/,
      /\b(?:turn(?:s|ed|ing)?|rotat(?:e|es|ing)|swivel(?:s|led|ing)?|wherever|keeps?|circle|around)\b/,
    ],
  },
  {
    concept: 'chair_floating',
    scope: ['chair'],
    predicate:
      /\b(?:float(?:s|ed|ing)?|hover(?:s|ing)?|levitat(?:e|es|ing)|suspended|hanging|clear of the floor|off the ground|air gap)\b/,
  },
  {
    concept: 'chair_empty_seat',
    scope: ['chair'],
    predicate: /\b(?:vanish(?:es|ed)?|disappear(?:s|ed)?|fades? out)\b/,
    requires: [/\b(?:near|close|approach|retreat|away|back)\b/],
    excludes: /\b(?:behind|hidden by|blocked by)\b/,
  },
];

function inScope(clause: ObservationClause, scope: readonly string[]): boolean {
  if (scope.some((id) => clause.objects.includes(id))) return true;
  return scope.includes(clause.contextObjectId) && clause.objects.length === 0;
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
        rule.excludes?.test(clause.text) ||
        rule.requires?.some((pattern) => !pattern.test(clause.text))
      )
        continue;
      const match = rule.predicate.exec(clause.text);
      if (match === null) continue;
      const negative =
        isPredicateNegated(clause.text, match.index) &&
        !(rule.intrinsicNegative && /^(?:no |nobody |can not )/.test(match[0]));
      (negative ? negatedConcepts : concepts).add(rule.concept);
    }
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
      isPredicateNegated(clause, match.index) &&
      !(rule.intrinsicNegative && /^(?:no |nobody |can not )/.test(match[0]))
    )
      return true;
  }
  return false;
}
