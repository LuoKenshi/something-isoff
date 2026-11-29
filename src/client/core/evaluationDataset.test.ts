import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { describe, it } from 'node:test';
import { ANOMALY_KNOWLEDGE_BASE } from './anomalyKnowledgeBase.ts';
import {
  evaluateHybridReportSync,
  type RealityEvidenceSnapshot,
} from './hybridDeductionEvaluator.ts';

type DatasetCase = {
  readonly id: string;
  readonly anomalyId: string;
  readonly deductionId: string;
  readonly objectId: string;
  readonly additionalObjectIds?: readonly string[];
  readonly text: string;
  readonly expected: 'full' | 'partial_compound' | 'reject';
  readonly heldOut?: boolean;
};

type AnomalyCorpusSpec = {
  readonly anomalyId: string;
  readonly deductionId: string;
  readonly objectId: string;
  readonly additionalObjectIds?: readonly string[];
  readonly clearPhrasings: readonly string[];
  readonly typoAndParaphrasePhrasings: readonly string[];
  readonly heldOutPhrasings: readonly string[];
  readonly negativesAndTraps: readonly string[];
};

const ANOMALY_SPECS: readonly AnomalyCorpusSpec[] = [
  {
    anomalyId: 'A01',
    deductionId: 'mirror:independent-reflection',
    objectId: 'mirror',
    clearPhrasings: [
      'My reflection kept moving when I stood completely still.',
      'The figure in the mirror stopped copying me and waved.',
      'Mirror reflection moves on its own independently.',
      'The person inside the mirror did not copy my pose.',
      'My mirror image kept waving even though I was idle.',
      'The reflection in the glass began acting on its own.',
      'Mirror character moves differently from what I do.',
      'When I stopped near the mirror, the reflection walked on its own.',
      'The reflection is out of sync and waves at me independently.',
      'My mirror copy stopped mirroring my movements.',
    ],
    typoAndParaphrasePhrasings: [
      'My refelction in the miror wasnt copying me.',
      'The miror figure stoped mimicking my arm motion.',
      'Mirror image kept moving independantly while I waited.',
      'Reflection wasnt matching my movement at all.',
      'Guy in mirror keeps waving on his own when i am still.',
      'The copy in the mirror does not follow my character.',
      'Reflection acts on its own in front of the glass.',
      'Image in mirror raised its hand without me moving.',
      'Mirror person moved around independently.',
      'My double in the mirror kept going after I stopped.',
    ],
    heldOutPhrasings: [
      'After standing by the mirror, my image waved while I stayed motionless.',
      'The mirror image broke synchronization and moved by itself.',
      'My reflection refused to mirror me and kept moving on its own.',
    ],
    negativesAndTraps: [
      'The mirror is weird.',
      'Mirror frame slid across the wall.',
      'My reflection disappeared completely.',
      'The mirror shows a totally different room.',
      'Mirror looks strange.',
      'There is no reflection in the mirror at all.',
      'Reflection is copying me normally.',
      'Glass mirror is broken.',
      'Something off with mirror.',
      'Mirror.',
    ],
  },
  {
    anomalyId: 'A02',
    deductionId: 'clock:running-backwards',
    objectId: 'clock',
    clearPhrasings: [
      'The wall clock is running backwards.',
      'Clock hands are rotating counterclockwise.',
      'Time on the clock moves in reverse.',
      'The second hand on the wall clock ticks backwards.',
      'Clock keeps going backward instead of forward.',
      'Hands of the clock spin counterclockwise.',
      'Wall clock counts backwards instead of ahead.',
      'The clock time is rewinding.',
      'Minute and second hands tick in reverse.',
      'Clock runs anti-clockwise.',
    ],
    typoAndParaphrasePhrasings: [
      'The clcok hands are going backwords.',
      'Wall clok runs counter clockwise.',
      'Time on wall clok goes in revers.',
      'Clock hand ticking the wrong direction backward.',
      'Seconds tick backwards on the clock face.',
      'The clock is counting down in reverse.',
      'Wall timepiece rotates anticlockwise.',
      'Clock moves backward every second.',
      'Time goes backwards on the clock.',
      'Clock hands spin the opposite direction counterclockwise.',
    ],
    heldOutPhrasings: [
      'Instead of advancing, the wall clock hands turn in reverse.',
      'Time measured by the wall clock ticks steadily backwards.',
      'The timepiece runs anti-clockwise across the dial.',
    ],
    negativesAndTraps: [
      'The clock is frozen and stopped moving.',
      'Clock hands run much too fast.',
      'The clock is not running backwards.',
      'Clock runs forwards normally.',
      'The clock is weird.',
      'Clock broke.',
      'Wall clock hands fell off.',
      'Clock is ticking normally.',
      'Clock.',
      'Clock runs backwards and forwards at the same time.',
    ],
  },
  {
    anomalyId: 'A03',
    deductionId: 'television:impossible-room',
    objectId: 'television',
    clearPhrasings: [
      'Channel 0 shows this same bedroom with another person standing inside.',
      'Cycling to Channel Zero broadcasts this room with a second figure.',
      'The TV displays my bedroom with someone else in it.',
      'Television screen shows an impossible feed of this room and an intruder.',
      'Hidden Channel 0 on the television shows the bedroom with a second person.',
      'TV broadcast shows our exact bedroom containing a dark figure.',
      'Television shows this same room and another silhouette standing there.',
      'On Channel 0, the screen shows a live view of this bedroom with a stranger.',
      'TV screen depicts our bedroom with someone standing inside.',
      'Channel Zero shows a second person standing in this bedroom.',
    ],
    typoAndParaphrasePhrasings: [
      'Televison chanel 0 shows this bedrom with another person.',
      'Scren on the tv shows the same room and a secnd figure.',
      'The tv channel zero shows our room with someone else standing there.',
      'Tv broadcast displays this room with an extra figure.',
      'On channel zero the tv displays our room with a silhouette.',
      'Television shows my own room with a stranger inside.',
      'Hidden tv channel depicts this bedroom and someone else.',
      'TV shows a second person inside this very room.',
      'Broadcast on channel 0 reveals another figure in my bedroom.',
      'Screen shows our exact room with a shadow person inside.',
    ],
    heldOutPhrasings: [
      'Switching to Channel 0 reveals a camera feed of this room with a second figure.',
      'An unlisted TV channel broadcasts this exact bedroom occupied by another person.',
      'The television screen mirrors our bedroom but adds an unknown second figure.',
    ],
    negativesAndTraps: [
      'The television turns on by itself.',
      'TV predicts future events.',
      'The television is broken.',
      'Television shows normal weather forecast.',
      'The TV is weird.',
      'Cannot turn off the television.',
      'Screen flickers static.',
      'TV.',
      'Television is off.',
      'Something off on TV.',
    ],
  },
  {
    anomalyId: 'A04',
    deductionId: 'lamp:wrong-shadow',
    objectId: 'lamp',
    additionalObjectIds: ['chair'],
    clearPhrasings: [
      'The chair shadow points straight toward the lamp instead of away.',
      'With the lamp lit, the shadow falls toward the light source.',
      'Shadow points directly towards the lamp.',
      'The desk chair casts a shadow pointing into the table lamp.',
      'Shadow goes towards the light rather than away from it.',
      'When the lamp is on, the chair shadow aims back at the bulb.',
      'The shadow leans toward the lamp instead of opposite.',
      'Chair shadow faces the light source directly.',
      'Shadow direction is inverted toward the lamp.',
      'Table lamp makes the chair shadow point back toward the light.',
    ],
    typoAndParaphrasePhrasings: [
      'The chair shaddow points towards the lamp.',
      'Shadow falls into the light sorce instead of away.',
      'Chiar shadow aims at the lit lamp.',
      'With lamp switched on, shaddow points toward bulb.',
      'Shadow points right at the lamp.',
      'Cast shadow stretches toward the light.',
      'Chair shadow leans back towards the table lamp.',
      'The shadow faces the lamp instead of going opposite.',
      'Light casts the chair shadow directly toward itself.',
      'Shaddow aims into the lamp light.',
    ],
    heldOutPhrasings: [
      'Illuminating the table lamp makes the chair shadow stretch toward the bulb.',
      'The chair shadow aims straight at the light source when the lamp is on.',
      'Rather than away, the cast shadow points back toward the lit lamp.',
    ],
    negativesAndTraps: [
      'The lamp flickers while turned off.',
      'The room is too dark.',
      'Shadow looks weird.',
      'Lamp does not turn on.',
      'Lamp is strange.',
      'Chair is glowing.',
      'Shadow is missing.',
      'The lamp is bright.',
      'Lamp.',
      'Something weird with shadows.',
    ],
  },
  {
    anomalyId: 'A05',
    deductionId: 'wardrobe:nested-copies',
    objectId: 'wardrobe',
    clearPhrasings: [
      'Opening the wardrobe reveals a smaller wardrobe nested inside it.',
      'There are miniature wardrobes repeating inside the wardrobe.',
      'The closet contains smaller recursive copies of itself.',
      'Inside the wardrobe is another tiny wardrobe inside.',
      'Opening the wardrobe doors reveals nested copies of the wardrobe.',
      'Wardrobe keeps repeating infinitely with smaller wardrobes inside.',
      'Smaller wardrobes are stacked inside the tall wardrobe.',
      'Instead of clothes, miniature wardrobes nest inside each other.',
      'The wardrobe has nested duplicates of itself inside.',
      'Infinite smaller closets appear inside the opened wardrobe.',
    ],
    typoAndParaphrasePhrasings: [
      'Theres a mini wardroob inside the wardroob when opened.',
      'Opening the closet shows smaler copies nested insde.',
      'Wardrobe contains smaller wardrobs repeating inside.',
      'Recursive wardrobe copies appear inside the closet.',
      'Inside wardrobe there is another miniature wardrobe.',
      'Opening wardrobe reveals nested mini copies of itself.',
      'Another smaller closet sits inside the wardrobe.',
      'Wardrobes nested within wardrobes.',
      'Tiny duplicate wardrobe inside the open closet.',
      'Closet repeats smaller copies inside itself.',
    ],
    heldOutPhrasings: [
      'Behind the wardrobe doors sit diminishing nested copies of the wardrobe itself.',
      'Pulling open the closet exposes smaller wardrobes packed inside.',
      'The interior of the tall wardrobe contains miniature versions of itself.',
    ],
    negativesAndTraps: [
      'The wardrobe opens into an empty black void.',
      'Wardrobe is full of winter coats.',
      'Wardrobe doors refuse to open.',
      'Wardrobe is weird.',
      'Closet looks off.',
      'Wardrobe moved across the floor.',
      'Wardrobe.',
      'There is nothing inside the wardrobe.',
      'Dark void inside the closet.',
      'Something weird in wardrobe.',
    ],
  },
  {
    anomalyId: 'A06',
    deductionId: 'door:loops-to-room',
    objectId: 'door',
    clearPhrasings: [
      'Opening the bedroom door leads back into this same bedroom.',
      'Instead of a hallway, the doorway opens onto the same bedroom.',
      'The door loops right back into this bedroom.',
      'Beyond the opened door is the exact same bedroom again.',
      'Opening the door shows this bedroom instead of a corridor.',
      'The doorway connects back into the room I am already inside.',
      'Door opens to the bedroom itself rather than a hallway.',
      'Looking through the open door shows the same bedroom.',
      'There is no hallway outside the door, just this bedroom looping.',
      'Opening the door reveals this same room.',
    ],
    typoAndParaphrasePhrasings: [
      'Opning the door leads back into same bedrom.',
      'Doorway shows this room insted of hall.',
      'Door loops back into bedrom itself.',
      'Outside the door is the exact same room.',
      'Opened door leads right into our bedroom instead of hallway.',
      'No corridor beyond the door, it shows this room.',
      'Door opens straight back into this room.',
      'Through the open doorway is this very bedroom.',
      'Hallway replaced by the same bedroom through the door.',
      'Door loops into the same bedroom.',
    ],
    heldOutPhrasings: [
      'Swinging open the exit door reveals a view back into this bedroom.',
      'No hallway exists past the doorway; it opens onto the same bedroom.',
      'The bedroom door connects directly back into the room itself.',
    ],
    negativesAndTraps: [
      'The door is fused shut into the wall.',
      'The door handle disappeared.',
      'Door is locked.',
      'Door is weird.',
      'Bedroom door looks strange.',
      'I opened the door.',
      'Door slammed shut.',
      'Door.',
      'Something off about door.',
      'Door leads to a snowy forest.',
    ],
  },
  {
    anomalyId: 'A07',
    deductionId: 'window:upside-down',
    objectId: 'window',
    clearPhrasings: [
      'Everything outside the window is upside down.',
      'Through the window, the hills and sky are flipped upside down.',
      'Rooftops and sky outside are inverted.',
      'Outside scenery beyond the window is completely upside down.',
      'The sky is at the bottom and hills hang from the top outside the window.',
      'World outside the window is inverted vertically.',
      'Hills and buildings outside appear upside down.',
      'Looking out the window shows an upside-down world.',
      'Exterior landscape through the window is flipped upside down.',
      'The ground and sky outside the window are reversed upside down.',
    ],
    typoAndParaphrasePhrasings: [
      'Outside the windw is up side down.',
      'Hills and sky through the windw are invertd.',
      'World outside window flipt upside down.',
      'Rooftops are hanging upside down from top of window.',
      'Scenery out the window is upside down.',
      'Sky sits underneath the hills outside the window.',
      'Window view is turned upside down.',
      'Buildings outside hang inverted in the sky.',
      'Exterior world is completely upside down.',
      'Outside view through window panes is inverted.',
    ],
    heldOutPhrasings: [
      'Peering out the bedroom window shows hills and rooftops hanging inverted above the sky.',
      'The exterior landscape beyond the window glass is turned completely upside down.',
      'Through the panes, sky lies underneath upside-down buildings and hills.',
    ],
    negativesAndTraps: [
      'Outside the window turned pitch black night.',
      'Shapes outside mimic my movement.',
      'The window blinds are shut.',
      'Window is weird.',
      'Outside looks strange.',
      'Window glass cracked.',
      'Window.',
      'It is raining outside the window.',
      'Nighttime outside the window.',
      'Something wrong with window.',
    ],
  },
  {
    anomalyId: 'A08',
    deductionId: 'bed:changing-pillow-note',
    objectId: 'bed',
    clearPhrasings: [
      'The note under the pillow changes text each time I lift it.',
      'Message beneath the bed pillow rewrites itself between lifts.',
      'Every time I lift and replace the pillow, the paper shows different writing.',
      'Handwritten note hidden under the pillow keeps changing words.',
      'The letter under the pillow has a new message after each lift.',
      'Note beneath the pillow alters its text across inspections.',
      'Text on the paper under the pillow updates every time.',
      'Words on the note under the bed pillow keep changing.',
      'Paper hidden below the pillow says something different each lift.',
      'Lifting the pillow reveals a note whose message rewrites itself.',
    ],
    typoAndParaphrasePhrasings: [
      'Note under the pilow changes every time I lift it.',
      'Mesage beneath pillow rewrites itslef when checked again.',
      'Writing on paper under pillow keeps changing.',
      'Different message under the bed pilow each time.',
      'Paper below pillow updates its words on repeat lifts.',
      'Hidden note under pillow alters text repeatedly.',
      'Text under the pillow keeps shifting between inspections.',
      'Note underneath bed pillow shows new words after replacing it.',
      'Words under pillow rewrite themselves.',
      'Each lift reveals altered text on the pillow note.',
    ],
    heldOutPhrasings: [
      'Replacing and lifting the bed pillow causes the hidden note to display new text.',
      'Across repeated pillow inspections, the message on the paper keeps rewriting itself.',
      'The note underneath the pillow changes what is written after every lift.',
    ],
    negativesAndTraps: [
      'There is a static paper note under the pillow.',
      'Bed unmakes itself.',
      'The bed changed length.',
      'Bed is weird.',
      'Pillow looks odd.',
      'Bed.',
      'Pillow is fluffy.',
      'I lifted the pillow.',
      'Something off about bed.',
      'Note stayed exactly the same.',
    ],
  },
  {
    anomalyId: 'A09',
    deductionId: 'desk:rearranges-unobserved',
    objectId: 'desk',
    clearPhrasings: [
      'The notebook and mug on the desk swapped places when I looked away.',
      'Items on the desk rearrange themselves when I am not looking.',
      'Objects on top of the desk silently moved positions.',
      'Desk mug and notebook switched spots behind my back.',
      'Things on the desk changed positions when I turned away.',
      'Notebook and cup on the desk keep rearranging unobserved.',
      'Desk items shift positions on their own.',
      'The cup and notebook on the desk swap places when unobserved.',
      'Whenever I stop looking at the desk, the objects rearrange.',
      'Items sitting on the desk moved to different sides.',
    ],
    typoAndParaphrasePhrasings: [
      'Mug and notbook on desk swaped places when i looked away.',
      'Desk itmes rearangd themselves while unobserved.',
      'Things on the dsk switched spots on their own.',
      'Cup and notebook changed places on the desk.',
      'Desk objects moved around when I turned around.',
      'Items on desk shift when not observing them.',
      'Notebook and mug repositioned themselves silently on desk.',
      'On the desk, objects rearranged places behind my back.',
      'Mug switched sides on the desk when I left.',
      'Desk items keep swapping positions.',
    ],
    heldOutPhrasings: [
      'Turning away from the desk causes the mug and notebook to trade positions.',
      'Objects atop the desk quietly rearrange their layout whenever unobserved.',
      'When I stopped watching the desk, the cup and notebook switched sides.',
    ],
    negativesAndTraps: [
      'Extra mugs appeared on the desk.',
      'Items on the desk disappeared permanently.',
      'Desk drawer is locked.',
      'Desk is weird.',
      'Desk.',
      'Mug is full of coffee.',
      'The desk is wooden.',
      'Items duplicated on desk.',
      'Something strange on desk.',
      'Desk moved across the bedroom.',
    ],
  },
  {
    anomalyId: 'A10',
    deductionId: 'chair:relocates-unobserved',
    objectId: 'chair',
    clearPhrasings: [
      'The desk chair moved to a different corner when I looked away.',
      'The chair keeps relocating around the room on its own.',
      'Chair moved to another spot while I was not looking.',
      'Desk chair shifts to new positions around the bedroom unobserved.',
      'The chair is in a completely different location than before.',
      'Whenever I turn away, the chair relocates somewhere else.',
      'Chair moves silently across the room behind my back.',
      'Desk chair changed spots across the floor on its own.',
      'The chair relocated across the bedroom unobserved.',
      'Chair keeps appearing in different spots around the room.',
    ],
    typoAndParaphrasePhrasings: [
      'The chiar moved to another corner when I looked away.',
      'Chair keeps relocatin around bedroom on its own.',
      'Desk chair shifted to a new spot while not looking.',
      'Chair is not where I left it earlier.',
      'Chiar relocated somewhere else behind my back.',
      'The desk chair moved across the room silently.',
      'Chair keeps ending up in different corners.',
      'Chair changed locations when unobserved.',
      'When I looked back, the chair had relocated.',
      'Desk chiar moved spots.',
    ],
    heldOutPhrasings: [
      'Each time I look elsewhere, the desk chair shifts to another part of the bedroom.',
      'Without anyone pushing it, the chair changes location while unobserved.',
      'After walking away, I found the chair relocated across the floor.',
    ],
    negativesAndTraps: [
      'The chair shadow points toward the lamp.',
      'Chair vanished from the room.',
      'Chair is weird.',
      'Chair.',
      'Desk chair is brown.',
      'Something off about chair.',
      'Chair duplicated.',
      'Shadow under chair looks strange.',
      'Chair stayed at the desk.',
      'Broken chair.',
    ],
  },
  {
    anomalyId: 'A11',
    deductionId: 'notebook:unexplained-entry',
    objectId: 'notebook',
    clearPhrasings: [
      'There is an entry in the notebook that I did not write.',
      'My investigation log has an unexplained ??? note added by someone else.',
      'A strange entry appeared in my log claiming it checked behind the wardrobe.',
      'An unknown entry tagged ??? showed up in the notebook on its own.',
      'Someone else wrote an entry in my investigation log.',
      'The notebook contains a fake entry not written by me.',
      'A weird log message appeared independently inside the notebook.',
      'Unknown note appeared in my log telling me to stop turning around.',
      'My log has a ??? record I never logged.',
      'Unexplained message appeared inside the investigation notebook.',
    ],
    typoAndParaphrasePhrasings: [
      'Note in the notbook that i did not write.',
      'Investigation log has an unexplaind entry from someone else.',
      'Strange ??? entry apeared in my log by itself.',
      'Log contains a record I never made.',
      'Unknown note showed up in notebook.',
      'Fake entry inside my investigation log.',
      'Log entry appeared without me recording anything.',
      'Someone added an entry to my notebook log.',
      'Notebook shows a ??? note I never logged.',
      'Message in my log was not mine.',
    ],
    heldOutPhrasings: [
      'My notebook holds a mysterious entry authored by someone other than me.',
      'An unauthorized ??? log entry appeared in the investigation log.',
      'I found a note inside my notebook that I never wrote or recorded.',
    ],
    negativesAndTraps: [
      'The notebook erased all my previous notes.',
      'Notebook moved off the desk.',
      'Notebook is weird.',
      'Notebook.',
      'Log shows a different room name.',
      'Investigation log.',
      'I wrote a note in my log.',
      'Log is empty.',
      'Something wrong with log.',
      'Pages disappeared from notebook.',
    ],
  },
  {
    anomalyId: 'A12',
    deductionId: 'compound:time-infection',
    objectId: 'clock',
    additionalObjectIds: ['lamp', 'wardrobe'],
    clearPhrasings: [
      'The clock runs backwards and undoes my actions on the lamp and wardrobe.',
      'Reversed time on the clock causes the lamp and wardrobe to revert what I did.',
      'Clock ticking backwards is linked to objects resetting themselves after I interact.',
      'Backwards clock is causing the lamp to turn back off and wardrobe to close again.',
      'Time running in reverse is undoing my lamp and wardrobe changes.',
      'Because the clock runs backwards, objects keep reverting my actions.',
      'Wall clock reverses time and resets the lamp and wardrobe back.',
      'Reversed time is connected to the lamp and wardrobe undoing player actions.',
      'Counterclockwise clock is infecting the room and reverting my interactions.',
      'Clock runs in reverse while the lamp and wardrobe undo what I just switched.',
    ],
    typoAndParaphrasePhrasings: [
      'Clok runs backwords and undos my lamp and wardroob actions.',
      'Time going backwards reverts the lamp back off after i switch it.',
      'Reversd clock causes objects to reset what I did.',
      'Clock ticking counterclockwise is linked to wardrobe closing itself back.',
      'Backwards time is undoing interactions on lamp and wardrobe.',
      'Clock runs backward and affects lamp by reverting it.',
      'Time in reverse is reverting things I changed.',
      'Counterclockwise clock makes the lamp switch itself back.',
      'Reversed time puts things back how they were.',
      'Backwards clock and objects undoing my actions are connected.',
    ],
    heldOutPhrasings: [
      'The reversed clock is linked to the lamp and wardrobe undoing my recent changes.',
      'Running backwards in time causes my lamp and closet interactions to revert seconds later.',
      'Time ticking in reverse infects the lamp and wardrobe, resetting what I just altered.',
    ],
    negativesAndTraps: [
      'The clock is frozen and nothing reverts.',
      'Clock ticks forwards normally.',
      'The clock is weird.',
      'Lamp does not turn on.',
      'Clock and lamp are strange.',
      'Something is off.',
      'Clock runs backwards and forwards simultaneously.',
      'Wardrobe contains smaller wardrobes.',
      'Objects.',
      'Lamp flickers when off.',
    ],
  },
];

function buildDataset(): {
  readonly dataset: DatasetCase[];
  readonly heldOut: DatasetCase[];
} {
  const dataset: DatasetCase[] = [];
  const heldOut: DatasetCase[] = [];

  for (const spec of ANOMALY_SPECS) {
    let idx = 1;
    for (const text of spec.clearPhrasings) {
      dataset.push({
        id: `${spec.anomalyId}-CLR-${idx++}`,
        anomalyId: spec.anomalyId,
        deductionId: spec.deductionId,
        objectId: spec.objectId,
        ...(spec.additionalObjectIds !== undefined
          ? { additionalObjectIds: spec.additionalObjectIds }
          : {}),
        text,
        expected: 'full',
      });
    }
    for (const text of spec.typoAndParaphrasePhrasings) {
      dataset.push({
        id: `${spec.anomalyId}-TYP-${idx++}`,
        anomalyId: spec.anomalyId,
        deductionId: spec.deductionId,
        objectId: spec.objectId,
        ...(spec.additionalObjectIds !== undefined
          ? { additionalObjectIds: spec.additionalObjectIds }
          : {}),
        text,
        expected: 'full',
      });
    }
    for (const text of spec.negativesAndTraps) {
      dataset.push({
        id: `${spec.anomalyId}-NEG-${idx++}`,
        anomalyId: spec.anomalyId,
        deductionId: spec.deductionId,
        objectId: spec.objectId,
        text,
        expected: 'reject',
      });
    }
    for (const text of spec.heldOutPhrasings) {
      heldOut.push({
        id: `${spec.anomalyId}-HLD-${idx++}`,
        anomalyId: spec.anomalyId,
        deductionId: spec.deductionId,
        objectId: spec.objectId,
        ...(spec.additionalObjectIds !== undefined
          ? { additionalObjectIds: spec.additionalObjectIds }
          : {}),
        text,
        expected: 'full',
        heldOut: true,
      });
    }
  }

  return { dataset, heldOut };
}

void describe('Phase 4.1 NL evaluation dataset benchmark', async () => {
  const { dataset, heldOut } = buildDataset();

  await it('contains >= 30 examples per anomaly across all Phase 4.1 baseline anomalies plus held-out set', () => {
    assert.ok(ANOMALY_KNOWLEDGE_BASE.length >= 12);
    for (const entry of ANOMALY_KNOWLEDGE_BASE.slice(0, 12)) {
      const count = dataset.filter(
        (d) => d.anomalyId === entry.anomalyId
      ).length;
      assert.ok(
        count >= 30,
        `${entry.anomalyId} has only ${count} cases (expected >= 30)`
      );
    }
    assert.equal(heldOut.length, 36);
  });

  await it('achieves >= 95% accuracy on positive cases and < 5% false positives within latency bounds', () => {
    const latenciesMs: number[] = [];
    let posTotal = 0;
    let posPass = 0;
    let negTotal = 0;
    let falsePositives = 0;
    const failures: string[] = [];

    for (const item of dataset) {
      const evidence: RealityEvidenceSnapshot = {
        isAnomalousReality: true,
        activeAnomalies: [
          {
            anomalyId: item.anomalyId,
            deductionId: item.deductionId,
            observable: true,
          },
        ],
      };

      const start = performance.now();
      const res = evaluateHybridReportSync({
        objectId: item.objectId,
        ...(item.additionalObjectIds !== undefined
          ? { additionalObjectIds: item.additionalObjectIds }
          : {}),
        text: item.text,
        evidence,
      });
      latenciesMs.push(performance.now() - start);

      if (item.expected === 'full') {
        posTotal += 1;
        if (res.outcome === 'full' && res.matchedAnomalyId === item.anomalyId) {
          posPass += 1;
        } else {
          failures.push(
            `${item.id}: expected full(${item.anomalyId}), got ${res.outcome}(${res.matchedAnomalyId}) for "${item.text}"`
          );
        }
      } else {
        negTotal += 1;
        if (res.outcome === 'full' || res.outcome === 'partial_compound') {
          falsePositives += 1;
          failures.push(
            `${item.id}: false positive ${res.outcome}(${res.matchedAnomalyId}) for "${item.text}"`
          );
        }
      }
    }

    const positiveAccuracy = posPass / posTotal;
    const falsePositiveRate = falsePositives / negTotal;

    latenciesMs.sort((a, b) => a - b);
    const p95 = latenciesMs[Math.floor(latenciesMs.length * 0.95)] ?? 0;

    assert.ok(
      positiveAccuracy >= 0.95,
      `Positive accuracy ${(positiveAccuracy * 100).toFixed(1)}% < 95%. Failures:\n${failures.join('\n')}`
    );
    assert.ok(
      falsePositiveRate < 0.05,
      `False positive rate ${(falsePositiveRate * 100).toFixed(1)}% >= 5%. Failures:\n${failures.join('\n')}`
    );
    assert.ok(
      p95 < 10,
      `P95 deterministic latency ${p95.toFixed(2)}ms too slow`
    );
  });

  await it('generalizes cleanly on held-out independent phrasings (>= 95%)', () => {
    let pass = 0;
    const failures: string[] = [];

    for (const item of heldOut) {
      const res = evaluateHybridReportSync({
        objectId: item.objectId,
        ...(item.additionalObjectIds !== undefined
          ? { additionalObjectIds: item.additionalObjectIds }
          : {}),
        text: item.text,
        evidence: {
          isAnomalousReality: true,
          activeAnomalies: [
            {
              anomalyId: item.anomalyId,
              deductionId: item.deductionId,
              observable: true,
            },
          ],
        },
      });
      if (res.outcome === 'full' && res.matchedAnomalyId === item.anomalyId) {
        pass += 1;
      } else {
        failures.push(
          `${item.id}: got ${res.outcome}(${res.matchedAnomalyId}) for "${item.text}"`
        );
      }
    }

    const acc = pass / heldOut.length;
    assert.ok(
      acc >= 0.95,
      `Held-out accuracy ${(acc * 100).toFixed(1)}% < 95%:\n${failures.join('\n')}`
    );
  });
});
