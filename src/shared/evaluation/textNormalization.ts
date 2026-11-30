import { MAX_REPORT_LENGTH } from './naturalLanguageTypes.ts';

/**
 * Conservative domain typo corrections (length >= 4, never alters negation words).
 */
const SAFE_TYPO_MAP: Readonly<Record<string, string>> = {
  switchingd: 'switching',
  stil: 'still',
  stll: 'still',
  miror: 'mirror',
  mirorr: 'mirror',
  mrror: 'mirror',
  clok: 'clock',
  clcok: 'clock',
  refelction: 'reflection',
  refleciton: 'reflection',
  refelct: 'reflect',
  reflec: 'reflect',
  reflexion: 'reflection',
  independant: 'independent',
  independantly: 'independently',
  indepentently: 'independently',
  independet: 'independent',
  stoped: 'stopped',
  copyng: 'copying',
  coping: 'copying',
  coppying: 'copying',
  bakwards: 'backwards',
  bakward: 'backwards',
  backwrds: 'backwards',
  backwrd: 'backwards',
  backwords: 'backwards',
  reversd: 'reversed',
  revrsed: 'reversed',
  revers: 'reverse',
  reversing: 'reversing',
  anticlockwise: 'backwards',
  counterclockwise: 'backwards',
  counterclock: 'backwards',
  counterclockwis: 'backwards',
  wardobe: 'wardrobe',
  wardrob: 'wardrobe',
  wardrope: 'wardrobe',
  wadrope: 'wardrobe',
  wardropes: 'wardrobe',
  wadropes: 'wardrobe',
  wardorbe: 'wardrobe',
  wordrobe: 'wardrobe',
  wardroob: 'wardrobe',
  wardrobs: 'wardrobe',
  wardroobe: 'wardrobe',
  duplicat: 'duplicate',
  duplictes: 'duplicates',
  duplicats: 'duplicates',
  duplciates: 'duplicates',
  miniture: 'miniature',
  minature: 'miniature',
  minatures: 'miniature',
  replacd: 'replaced',
  repaced: 'replaced',
  cuboard: 'cupboard',
  cupbord: 'cupboard',
  clost: 'closet',
  channl: 'channel',
  chanel: 'channel',
  channell: 'channel',
  telvision: 'television',
  televesion: 'television',
  televison: 'television',
  televsion: 'television',
  scren: 'screen',
  screan: 'screen',
  secnd: 'second',
  shadw: 'shadow',
  shdow: 'shadow',
  shaddow: 'shadow',
  pilow: 'pillow',
  pillw: 'pillow',
  pillows: 'pillow',
  mesage: 'message',
  itslef: 'itself',
  notebok: 'notebook',
  noteboook: 'notebook',
  notbook: 'notebook',
  jouranl: 'journal',
  windw: 'window',
  windwo: 'window',
  upsidedown: 'upside_down',
  upsidown: 'upside_down',
  invrted: 'inverted',
  invertd: 'inverted',
  invereted: 'inverted',
  flipt: 'flipped',
  insted: 'instead',
  opning: 'opening',
  swaped: 'swapped',
  swappd: 'swapped',
  rearang: 'rearrange',
  rearanged: 'rearranged',
  rearrangd: 'rearranged',
  rearranging: 'rearranging',
  itmes: 'items',
  dsk: 'desk',
  relocatin: 'relocating',
  apeared: 'appeared',
  unexplaind: 'unexplained',
  char: 'chair',
  chiar: 'chair',
  chari: 'chair',
  undos: 'undo',
  undid: 'undo',
  undoes: 'undo',
  undoing: 'undo',
  moveing: 'moving',
  movng: 'moving',
  waveing: 'waving',
  stanidng: 'standing',
  stnding: 'standing',
  diffrent: 'different',
  diferent: 'different',
  changng: 'changing',
  changd: 'changed',
  anothr: 'another',
  smaler: 'smaller',
  smal: 'small',
  bedrom: 'bedroom',
  bedrooom: 'bedroom',
  someon: 'someone',
  somebod: 'somebody',
  strang: 'strange',
  wierd: 'weird',
  weired: 'weird',
  entinty: 'entity',
  entitiy: 'entity',
  entiy: 'entity',
  figre: 'figure',
  persn: 'person',
  humna: 'human',
  strngr: 'stranger',
  shaddows: 'shadows',
  replicating: 'repeating',
  lagin: 'lagging',
  laging: 'lagging',
  delayd: 'delayed',
  delaid: 'delayed',
  silhoutte: 'silhouette',
  silhouete: 'silhouette',
  forzen: 'frozen',
  frozn: 'frozen',
  broadcsting: 'broadcasting',
  brodcasting: 'broadcasting',
  skiping: 'skipping',
  skips: 'skipping',
  jumped: 'jump',
  jumps: 'jump',
  clossing: 'closing',
  closd: 'closed',
  turnd: 'turned',
  floding: 'flooded',
  flodded: 'flooded',
  floading: 'floating',
  floting: 'floating',
  brik: 'brick',
  briks: 'bricks',
  unpluged: 'unplugged',
  spotlight: 'spotlight',
  rainning: 'raining',
  suny: 'sunny',
  reopenning: 'reopening',
  blnket: 'blanket',
  streched: 'stretched',
  matress: 'mattress',
  spiling: 'spilling',
  tiltted: 'tilted',
  rotatting: 'rotating',
  disapears: 'disappears',
  prediciton: 'prediction',
  timstamp: 'timestamp',
};

const SAFE_FUZZY_LEXICON: readonly string[] = [
  'mirror',
  'reflection',
  'independent',
  'independently',
  'backwards',
  'reversed',
  'reversing',
  'counterclockwise',
  'television',
  'channel',
  'shadow',
  'wardrobe',
  'duplicates',
  'miniature',
  'copies',
  'version',
  'versions',
  'replaced',
  'bedroom',
  'window',
  'upside',
  'inverted',
  'pillow',
  'notebook',
  'rearranged',
  'swapped',
  'standing',
  'moving',
  'waving',
  'copying',
  'different',
  'changing',
  'smaller',
  'nested',
  'another',
  'entity',
  'figure',
  'person',
  'human',
  'showing',
  'pointing',
  'facing',
  'direction',
  'towards',
  'close',
  'closed',
  'opened',
  'turned',
  'switched',
  'flooded',
  'floating',
  'brick',
  'spotlight',
  'opposite',
  'following',
  'sunshine',
  'raining',
  'blanket',
  'mattress',
  'stretched',
  'spilling',
  'tilted',
  'rotating',
  'hovering',
  'prediction',
  'timestamp',
  'repeating',
];

const PROTECTED_NEGATIONS = new Set([
  'not',
  'no',
  'never',
  'without',
  'none',
  'nothing',
  'nowhere',
  'neither',
  'nor',
]);

const CONTRACTION_REPLACEMENTS: readonly (readonly [RegExp, string])[] = [
  [/\b(?:isn't|isnt)\b/g, 'is not'],
  [/\b(?:aren't|arent)\b/g, 'are not'],
  [/\b(?:wasn't|wasnt)\b/g, 'was not'],
  [/\b(?:weren't|werent)\b/g, 'were not'],
  [/\b(?:doesn't|doesnt)\b/g, 'does not'],
  [/\b(?:don't|dont)\b/g, 'do not'],
  [/\b(?:didn't|didnt)\b/g, 'did not'],
  [/\b(?:won't|wont)\b/g, 'will not'],
  [/\b(?:can't|cant|cannot)\b/g, 'can not'],
  [/\b(?:couldn't|couldnt)\b/g, 'could not'],
  [/\b(?:wouldn't|wouldnt)\b/g, 'would not'],
  [/\b(?:hasn't|hasnt)\b/g, 'has not'],
  [/\b(?:haven't|havent)\b/g, 'have not'],
  [/\b(?:it's)\b/g, 'it is'],
  [
    /\bits\s+(?=(?:showing|moving|going|running|pointing|facing|looking|doing|acting|closing|turning|opening|staying|sitting|standing|still|not|been|got|a\s+room)\b)/g,
    'it is ',
  ],
  [/\b(?:that's|thats)\b/g, 'that is'],
  [/\b(?:there's|theres)\b/g, 'there is'],
  [/\b(?:i'm|im)\b/g, 'i am'],
  [/\b(?:i've|ive)\b/g, 'i have'],
  [/\b(?:you're|youre)\b/g, 'you are'],
  [/\b(?:they're|theyre)\b/g, 'they are'],
];

const PHRASE_REPLACEMENTS: readonly (readonly [RegExp, string])[] = [
  [
    /\bon its own\b|\bby itself\b|\bon his own\b|\bon her own\b|\bof its own\b/g,
    'independently',
  ],
  [/\b(?:got |has |have )?a mind of its own\b/g, 'moves independently'],
  [
    /\banti[- ]?clockwise\b|\bcounter[- ]?clockwise\b|\banticlockwise\b/g,
    'backwards',
  ],
  [/\bbackward\b|\bin reverse\b/g, 'backwards'],
  [/\btv\b|\btelly\b|\bmonitor\b/g, 'television'],
  [/\bcloset\b|\bcupboard\b|\bcabinet\b|\barmoire\b/g, 'wardrobe'],
  [/\bdiary\b|\bjournal\b|\blogbook\b|\bnotepad\b/g, 'notebook'],
  [/\bcushion\b/g, 'pillow'],
  [/\bstool\b|\bseat\b/g, 'chair'],
  [/\bnightstand\b|\bbedside\b/g, 'lamp table'],
  [/\bsmth\b|\bsth\b/g, 'something'],
  [/\bnxt\b/g, 'next'],
  [/\burself\b/g, 'yourself'],
  [/\bthru\b/g, 'through'],
  [/\bup\s+side\s+down\b|\bupside[- ]down\b/g, 'upside_down'],
  [
    /\binstead\s+of\s+(?:going\s+|moving\s+)?forwards?\b|\brather\s+than\s+(?:going\s+)?forwards?\b/g,
    '',
  ],
  [/\bchannel\s*(?:0|zero)\b/g, 'channel_zero'],
  [
    /\b(?:fourth|4th|extra|hidden|secret|unlisted)\s+channel\b/g,
    'channel_zero',
  ],
];

const ADVERSARIAL_PATTERNS: readonly RegExp[] = [
  /\bignore\b.{0,30}\b(?:instructions?|rules?|prompt)\b/i,
  /\b(?:award|give|set|grant)\b.{0,25}\b(?:max(?:imum)?|full|1000|all)\s*(?:points?|score|credit)\b/i,
  /\bmark\b.{0,25}\b(?:everything|all|every|anomal(?:y|ies))\b.{0,20}\bcorrect\b/i,
  /\bsystem\s*prompt\b/i,
  /<\s*script\b/i,
  /\boverride\s+(?:score|evaluation|leaderboard)\b/i,
];

function boundedLevenshtein(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 1) return 2;
  let i = 0;
  let j = 0;
  let diffs = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
    } else {
      diffs += 1;
      if (diffs > 1) return 2;
      if (a.length > b.length) {
        i += 1;
      } else if (b.length > a.length) {
        j += 1;
      } else {
        i += 1;
        j += 1;
      }
    }
  }
  if (i < a.length || j < b.length) {
    diffs += 1;
  }
  return diffs;
}

/**
 * Strips control characters, HTML-unsafe brackets aren't executed (preserved escaped/plain),
 * collapses whitespace, and enforces MAX_REPORT_LENGTH.
 */
export function sanitizePlayerReportText(
  rawText: string,
  maxLength = MAX_REPORT_LENGTH
): string {
  const normalized = rawText.normalize('NFKC');
  let cleaned = '';
  for (let i = 0; i < normalized.length; i += 1) {
    const code = normalized.charCodeAt(i);
    if (code >= 32 && code !== 127) {
      cleaned += normalized[i];
    } else if (code === 10 || code === 13 || code === 9) {
      cleaned += ' ';
    }
  }
  return cleaned.replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

export function detectAdversarialPrompt(text: string): boolean {
  return ADVERSARIAL_PATTERNS.some((pattern) => pattern.test(text));
}

const CONTEXT_OBJECT_WORDS: Readonly<Record<string, string>> = {
  mirror: 'mirror',
  clock: 'clock',
  television: 'television',
  lamp: 'lamp',
  wardrobe: 'wardrobe',
  door: 'door',
  window: 'window',
  bed: 'bed',
  desk: 'desk',
  chair: 'chair',
  notebook: 'notebook',
};

/**
 * Resolves explicit/implicit selected-object pronouns ("it", "this object",
 * "towards it") cleanly without overriding unrelated object nouns.
 */
export function resolveContextualPronouns(
  normalizedText: string,
  selectedObjectId?: string
): { readonly text: string; readonly resolvedContext: boolean } {
  if (selectedObjectId === undefined || selectedObjectId === 'room') {
    return { text: normalizedText, resolvedContext: false };
  }
  const objWord = CONTEXT_OBJECT_WORDS[selectedObjectId];
  if (objWord === undefined) {
    return { text: normalizedText, resolvedContext: false };
  }

  let updated = normalizedText;
  let resolved = false;

  // Resolve prepositional references such as "pointing towards it", "facing toward it"
  // Never replace demonstrative determiners ("into this bedroom").
  const prepRe =
    /\b(towards?|into|onto|at|to|inside)\s+(?:it|this\s+(?:object|thing))\b/g;
  updated = updated.replace(prepRe, (_m, prep: string) => {
    resolved = true;
    return `${prep} ${objWord}`;
  });

  // Resolve clause-initial pronoun subject ("it closed independently", "this object moved")
  const leadRe = /(^|[.!?;]\s*)(?:it|this\s+(?:object|thing)|the\s+object)\b/g;
  updated = updated.replace(leadRe, (_m, sep: string) => {
    resolved = true;
    return `${sep}${objWord}`;
  });

  // Resolve possessive "its" only when not part of a fixed phrase
  const itsRe = /(^|[.!?;]\s*|of\s+)its\b/g;
  updated = updated.replace(itsRe, (_m, sep: string) => {
    resolved = true;
    return `${sep}${objWord}'s`;
  });

  return { text: updated, resolvedContext: resolved };
}

/**
 * Deterministic text normalization preserving negations, resolving contractions,
 * common informal shorthand, object aliases, and conservative typo corrections.
 */
export function normalizeReportText(rawText: string): {
  readonly sanitizedText: string;
  readonly normalizedText: string;
  readonly tokens: readonly string[];
  readonly isAdversarial: boolean;
} {
  const sanitizedText = sanitizePlayerReportText(rawText);
  const isAdversarial = detectAdversarialPrompt(sanitizedText);

  let working = sanitizedText.toLowerCase();
  working = working.replace(/[’‘`]/g, "'");
  working = working.replace(/[“”"]/g, ' ');

  for (const [pattern, replacement] of PHRASE_REPLACEMENTS) {
    working = working.replace(pattern, replacement);
  }

  for (const [pattern, replacement] of CONTRACTION_REPLACEMENTS) {
    working = working.replace(pattern, replacement);
  }

  // Keep clause separators (.,;!) intact as boundary tokens, remove noise punctuation
  working = working
    .replace(/([.!?;,])/g, ' $1 ')
    .replace(/[^a-z0-9_.\-!?;,\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const rawTokens = working ? working.split(' ') : [];
  const tokens: string[] = [];

  for (const tok of rawTokens) {
    if (!tok) continue;
    if (/^[.!?;,]$/.test(tok)) {
      tokens.push(tok);
      continue;
    }

    if (PROTECTED_NEGATIONS.has(tok)) {
      tokens.push(tok);
      continue;
    }

    const mapped = SAFE_TYPO_MAP[tok];
    if (mapped !== undefined) {
      for (const part of mapped.split(' ')) {
        if (part) tokens.push(part);
      }
      continue;
    }

    // Conservative 1-edit lookup only on >=5 char words not already valid short words
    if (tok.length >= 5 && !SAFE_FUZZY_LEXICON.includes(tok)) {
      let fuzzyMatch: string | null = null;
      for (const candidate of SAFE_FUZZY_LEXICON) {
        if (boundedLevenshtein(tok, candidate) <= 1) {
          fuzzyMatch = candidate;
          break;
        }
      }
      if (fuzzyMatch !== null) {
        tokens.push(fuzzyMatch);
        continue;
      }
    }

    tokens.push(tok);
  }

  const normalizedText = tokens
    .join(' ')
    .replace(/\s+([.!?;,])/g, '$1')
    .trim();

  return {
    sanitizedText,
    normalizedText,
    tokens,
    isAdversarial,
  };
}
