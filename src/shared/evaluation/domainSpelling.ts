import { SymSpell } from 'mnemonist';

// Authored ordinary/domain vocabulary, not a third-party frequency dictionary.
// Valid words win over correction, including near-neighbours with different meanings.
const PROTECTED_WORDS = new Set(
  `missing moving mixing hissing closing closed close closer closest clothing
  floating flooding flowing following flooring failing falling filling feeling
  forward forwards backward backwards faster slower inside outside before after
  light lights lighter lit unlit dark darkness night sight might right bright
  power powered unpowered on off open opened opening shut shutdown down upright
  normal normally still never nobody nothing neither without no not none nor
  delayed delaying delay late later earlier behind beside below above over under
  window windows shadow shadows shallow shade shape shapes shifted shift shifts
  mug mugs cup cups copy copies copied copying coping duplicate duplicated
  duplicating replicate replicates replicated replicating repeat repeats repeated
  repeating reversed reverse reversing stopped stop stopping frozen freeze
  horizontal vertical sideways falling spilling spill spilled full empty water
  coffee tea liquid solid clothes cloth cloths cover covers cupboard wardrobe
  chair chairs hair hairs stair stairs pair pairs repair stairs mirror mirrored
  glass glasses grass class clock clocks locks blocks hands hand handles handle
  notebook notebooks book books look looks took cook hooks hook floor floors
  paged pages page pale paper papers printed printing written writing write
  room rooms broom bedroom door doors doorway hallway hall halls wall walls
  twin twins double doubles doubled face faces faced facing place places placed
  trace traces traced tracing screen seen scene scenes scenery count counter
  same unchanged stable usual ordinary natural unusual supernatural different
  disappear disappeared disappearing appears appear appeared appearance wearing
  learn learned learns hear heard hears sound sounds round rounds ground grounds
  pointed pointing pointedly beam beams feet foot tall taller small smaller
  clockwork clockwise anticlockwise counterclockwise motion motions notion
  switched switching exchange exchanged exchanging trade traded trading spots
  hatch match matches matching matched catch catches watching watched observe
  observed observant returned returning restored remained remaining changes
  changed changing changed minds mind miniature miniatures reflected reflection
  reflections identical attached lifted lowered raised bent bending stretched
  stationary standing sitting walking turning rotating rotations supported
  support unsupported underneath beneath middle centre center there their they
  them then than these those this that its it my myself ourselves everyone
  somebody someone something stranger strangers figure figures future past
  present absent presence absence exists exist true false exact exactly always
  sometimes suddenly whenever while until unless although because since only
  again once twice three four five six seven eight nine tenth number single
  original actual merely simply really quite rather seemed seems feels felt
  television telephone television televisions channel channels blanket blankets
  pillow pillows mattress mattresses pattern patterns moons moon star stars
  sunshine sunny raining rain wet dry dryly ocean sea world universe void
  corner corners angle angles angel angels tilted tilting tipping tipped
  seconds minutes minute hour hours pointer pointers person people body bodies
  constructor prototype undefined null return returner react reaction reacted
  red read reading readied blue green black white brown orange purple grey gray
  hanging hangs hanger hangers dangling neighbour neighbours neighbor neighbors
  stare stared staring glance glanced glancing quits ticking ticked dials
  refuses refused advances advanced illuminates illuminated illuminating panes
  halves shirt shirts coat coats jacket jackets garment garments outfit outfits
  nighttime lakes daylight clings clung morphs morphed morphing rewrites rewrote
  rewriting circles circle diamonds diamond triangles triangle swaps swapping
  trades exchanges reopens reopened reopening continues continued broadcasts
  broadcasted broadcasting`
    .split(/\s+/)
    .filter(Boolean)
);

/** Small SymSpell delete index, constructed once; no filesystem or network. */
export function createDomainSpellingCorrector(
  domainWords: readonly string[]
): (word: string) => string {
  const dictionary = new SymSpell({ maxDistance: 1, verbosity: 1 });
  const known = new Set([...PROTECTED_WORDS, ...domainWords]);
  for (const word of domainWords) dictionary.add(word);
  return (word) => {
    if (word.length < 5 || known.has(word) || !/^[a-z]+$/.test(word)) {
      return word;
    }
    const suggestions = dictionary.search(word);
    // Never choose between tied meanings based on frequency/order.
    const suggestion = suggestions.length === 1 ? suggestions[0] : undefined;
    return suggestion !== undefined && suggestion.distance === 1
      ? suggestion.term
      : word;
  };
}
