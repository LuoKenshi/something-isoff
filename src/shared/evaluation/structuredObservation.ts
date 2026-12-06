import { ROOM_LEXICON } from './roomLexicon.ts';
import nlp from 'compromise/two';

export type ObservationAction = {
  readonly kind: string;
  readonly lemma: string;
  readonly phrase: string;
  readonly index: number;
  readonly negated: boolean;
};

export type ObservationClause = {
  readonly text: string;
  readonly contextObjectId: string;
  readonly nouns: readonly string[];
  readonly verbs: readonly string[];
  readonly adjectives: readonly string[];
  readonly objects: readonly string[];
  readonly actions: readonly ObservationAction[];
  readonly quantity?: number;
  readonly playerInvolvement: 'explicit' | 'absent' | 'unspecified';
  readonly repeated: boolean;
  readonly causal: boolean;
  readonly relations: readonly string[];
};

export type StructuredObservation = {
  readonly selectedObjectId: string;
  readonly clauses: readonly ObservationClause[];
  readonly explicitObjects: readonly string[];
};

const OBJECTS: Readonly<Record<string, RegExp>> = {
  mirror: /\b(?:mirror|reflection|reflected|double|mirrored)\b/,
  clock: /\b(?:clock|timepiece|dial|pointers?|hands?|time)\b/,
  television:
    /\b(?:televisions?|broadcasts?|screens?|channels?|feeds?|footage|channel_zero)\b/,
  lamp: /\b(?:lamp|bulb|lamplight|illumination)\b/,
  shadow: /\b(?:shadows?|dark\s+(?:outline|patch|silhouette|shape))\b/,
  wardrobe: /\bwardrobes?\b/,
  door: /\b(?:doors?|doorway|exit|threshold|passage|entrance|corridor|hallway)\b/,
  window: /\b(?:window|panes?)\b/,
  bed: /\b(?:bed|mattress|blanket|quilt|duvet|sheet)\b/,
  pillow: /\bpillow\b/,
  note: /\b(?:note|slip|paper|letter|message)\b/,
  desk: /\bdesk\b/,
  notebook: /\b(?:notebook|book|pages?|writing|words|text)\b/,
  mug: /\b(?:mugs?|cups?|coffee|liquid|drink)\b/,
  chair: /\bchair\b/,
};

const LEXEMES = ROOM_LEXICON.lexemes.flatMap((entry) =>
  entry.forms.map((form) => ({
    action: entry.action,
    lemma: entry.lemma,
    pattern: new RegExp(
      `\\b${form.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`,
      'g'
    ),
  }))
);

const NUMBER_WORDS: Readonly<Record<string, number>> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
};

type GrammarAnnotations = {
  nouns: string[];
  verbs: string[];
  adjectives: string[];
};

const grammarCache = new Map<string, GrammarAnnotations>();

function grammaticalAnnotations(text: string): GrammarAnnotations {
  const previous = grammarCache.get(text);
  if (previous !== undefined) return previous;
  // This interpreter needs lexical POS and the first contextual disambiguation
  // pass, not Compromise's full sentence transformations and conjugation hooks.
  const terms = nlp.tokenize(text).compute(['lexicon', 'preTagger']).termList();
  const result = {
    nouns: terms.filter((t) => t.tags?.has('Noun')).map((t) => t.normal),
    verbs: terms.filter((t) => t.tags?.has('Verb')).map((t) => t.normal),
    adjectives: terms
      .filter((t) => t.tags?.has('Adjective'))
      .map((t) => t.normal),
  };
  // Bounded in-memory cache only. No report text is logged or persisted.
  if (grammarCache.size >= 64) grammarCache.clear();
  grammarCache.set(text, result);
  return result;
}

/** Negation is scoped to the predicate, never stripped from the report. */
export function isPredicateNegated(text: string, index: number): boolean {
  const before = text.slice(0, index);
  return (
    /\b(?:not|never|neither|nor|no)\s+(?:(?:really|actually|ever|even|at all|seem(?:s)? to|appear(?:s)? to|be|been|being|have|has|had|any)\s+){0,4}$/.test(
      before
    ) ||
    /\b(?:not true|false)\s+that\b/.test(before) ||
    /\b(?:did|do|could|can) not (?:see|observe|notice|find)\b[^.!?;]{0,45}$/.test(
      before
    )
  );
}

export function analyzeObservation(
  text: string,
  selectedObjectId = 'room'
): StructuredObservation {
  const rawClauses = text
    .split(
      /[.!?;]+|\b(?:but|yet|however|although)\b|(?=\bwhile\b)|\band\s+(?=(?:also\s+)?(?:it|they|the|my|its|did|does|is|are|was|were|not|never|stopped)\b)/
    )
    .map((part) => part.trim())
    .filter(Boolean);

  let previousObjects: string[] = [];
  const clauses: ObservationClause[] = rawClauses.map((clause) => {
    const explicitHere = Object.entries(OBJECTS)
      .filter(([, pattern]) => pattern.test(clause))
      .map(([id]) => id);
    const hasPronounRef =
      /\b(?:it|its|itself|they|their|themselves|them|that|same)\b/.test(clause);
    const objects =
      explicitHere.length > 0
        ? explicitHere
        : hasPronounRef && previousObjects.length > 0
          ? previousObjects
          : [];
    if (explicitHere.length > 0) {
      previousObjects = explicitHere;
    }

    const actions: ObservationAction[] = [];
    for (const lexeme of LEXEMES) {
      lexeme.pattern.lastIndex = 0;
      for (const match of clause.matchAll(lexeme.pattern)) {
        if (
          [
            'double',
            'copy',
            'change',
            'turn',
            'repeat',
            'shift',
            'close',
          ].includes(lexeme.lemma) &&
          !grammaticalAnnotations(clause).verbs.some((verb) =>
            match[0].split(' ').includes(verb)
          )
        )
          continue;
        // These WordNet senses need a physical relation; power toggles and
        // page turns are not exchanges or chair rotations.
        if (
          lexeme.action === 'exchange' &&
          lexeme.lemma === 'switch' &&
          /\b(?:on|off|power|channel)\b/.test(clause)
        )
          continue;
        if (
          lexeme.action === 'rotate' &&
          lexeme.lemma === 'turn' &&
          /\b(?:on|off|pages?|channel|head)\b/.test(clause)
        )
          continue;
        actions.push({
          kind: lexeme.action,
          lemma: lexeme.lemma,
          phrase: match[0],
          index: match.index,
          negated: isPredicateNegated(clause, match.index),
        });
      }
    }
    const number = /\b([1-9]|one|two|three|four|five|six|seven)\b/.exec(
      clause
    )?.[1];
    const quantity =
      number === undefined
        ? undefined
        : (NUMBER_WORDS[number] ?? Number(number));
    const relations = [
      ['inside', /\b(?:inside|within|contain(?:s|ed|ing)?|interior)\b/],
      [
        'above',
        /\b(?:above|over|air gap|daylight between|gap between|gap under(?:neath)?|midair|mid air|clear of|off the floor)\b/,
      ],
      ['below', /\b(?:below|underneath|beneath|under)\b/],
      ['behind', /\b(?:behind|over my shoulder|over my reflected shoulder)\b/],
      [
        'towards',
        /\b(?:toward(?:s)?|directed (?:at|into)|point(?:s|ing)? (?:at|into)|runs? toward(?:s)?|reach(?:es|ing)? toward(?:s)?)\b/,
      ],
      [
        'outside',
        /\b(?:outside|beyond|through|past the threshold|opens? (?:onto|to))\b/,
      ],
      [
        'distant',
        /\b(?:across (?:the|my|this) room|(?:opposite|other|far|wrong) (?:side|end|wall|corner)|far wall|wrong place|(?:away|far) from (?:the |its )?(?:lamp|source)|far (?:away|from)|nowhere near)\b/,
      ],
      ['away', /\b(?:away|opposite side|other side|far from)\b/],
      ['before', /\b(?:before|earlier|previous|old)\b/],
      ['after', /\b(?:after|later|late|behind|delay)\b/],
    ];
    const matchedRelations: string[] = [];
    for (const relation of relations) {
      const name = relation[0];
      const pattern = relation[1];
      if (
        typeof name === 'string' &&
        pattern instanceof RegExp &&
        pattern.test(clause)
      )
        matchedRelations.push(name);
    }
    const involvementAbsent =
      /\b(?:independently|automatically|without (?:me|my|touching)|never touched|not touching|not touch|by themselves|on their own)\b/.test(
        clause
      );
    const involvementExplicit =
      /\bi\s+(?:moved|put|placed|closed|opened|turned|rotated|twisted|flipped|replaced|pushed|swapped|stood|walked|tipped)\b/.test(
        clause
      );
    return {
      text: clause,
      contextObjectId: selectedObjectId,
      get nouns() {
        return grammaticalAnnotations(clause).nouns;
      },
      get verbs() {
        return grammaticalAnnotations(clause).verbs;
      },
      get adjectives() {
        return grammaticalAnnotations(clause).adjectives;
      },
      objects,
      actions,
      ...(quantity !== undefined && Number.isFinite(quantity)
        ? { quantity }
        : {}),
      playerInvolvement: involvementAbsent
        ? 'absent'
        : involvementExplicit
          ? 'explicit'
          : 'unspecified',
      repeated:
        /\b(?:keep(?:s)?|repeatedly|again|every|each|whenever|always|twice|between)\b/.test(
          clause
        ),
      causal:
        /\b(?:because|caused?|made|whenever|as|when|undo(?:es|ing)?)\b/.test(
          clause
        ),
      relations: matchedRelations,
    };
  });
  return {
    selectedObjectId,
    clauses,
    explicitObjects: [
      ...new Set(
        rawClauses.flatMap((c) =>
          Object.entries(OBJECTS)
            .filter(([, pattern]) => pattern.test(c))
            .map(([id]) => id)
        )
      ),
    ],
  };
}

// A lexical rendering for existing concept rules, not a second evaluator.
// Original text is still evaluated too, preserving authored distinctions.
const CANONICAL_VERBS: Readonly<Record<string, string>> = {
  move: 'moved',
  exchange: 'swapped',
  duplicate: 'duplicated',
  hover: 'floating',
  delay: 'delayed',
  rotate: 'rotating',
  disappear: 'disappeared',
  change: 'changed',
  repeat: 'repeating',
  invert: 'inverted',
  close: 'closed',
  return: 'returned',
  stretch: 'stretched',
  spill: 'spilling',
  follow: 'following',
  freeze: 'frozen',
  skip: 'jump',
};

export function lexicalClauseVariants(
  clause: ObservationClause
): readonly string[] {
  const variants = new Set([clause.text]);
  for (const action of clause.actions) {
    const scopedActions: Readonly<Record<string, readonly string[]>> = {
      duplicate: ['mug', 'wardrobe', 'desk'],
      freeze: ['clock', 'television'],
      rotate: ['chair', 'clock', 'television'],
      invert: ['window', 'television'],
    };
    const scope = scopedActions[action.kind];
    if (
      scope !== undefined &&
      !scope.includes(clause.contextObjectId) &&
      !scope.some((object) => clause.objects.includes(object))
    )
      continue;
    const canonical = CANONICAL_VERBS[action.kind];
    if (typeof canonical !== 'string' || action.phrase === canonical) continue;
    variants.add(
      clause.text.slice(0, action.index) +
        canonical +
        clause.text.slice(action.index + action.phrase.length)
    );
  }
  return [...variants];
}
