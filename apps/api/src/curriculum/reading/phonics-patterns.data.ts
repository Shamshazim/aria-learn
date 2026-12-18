import type { Band } from '@aria/shared';

import type { PhonicsPatternSeed, PhonicsRung } from '@/types/reading';

/**
 * The phonics ladder, rung by rung (P4-01, `master-plan.md` §6.1: "A child cannot skip a
 * rung"). The order is the teaching order of a conventional systematic-phonics scope and
 * sequence: short vowels in closed syllables, then digraphs, blends, silent e, vowel teams and
 * r-controlled vowels, then endings and longer words.
 *
 * `examples` are words a child can decode with this pattern and the ones before it, so a
 * reviewer can check the sequence by reading down the list. The seed upserts by `code`, so a
 * code is permanent once shipped; rename the `name`, never the code.
 */
type Group = Readonly<{ rung: PhonicsRung; band: Band; skillCode: string | null }>;
type Entry = readonly [code: string, name: string, graphemes: string, examples: string];

const LADDER: readonly (readonly [Group, readonly Entry[]])[] = [
  [
    { rung: 1, band: 'early', skillCode: 'PH.CVC' },
    [
      ['CVC_SHORT_A', 'Short a in closed words', 'a', 'cat map sad'],
      ['CVC_SHORT_I', 'Short i in closed words', 'i', 'sit pig lid'],
      ['CVC_SHORT_O', 'Short o in closed words', 'o', 'hot dog mop'],
      ['CVC_SHORT_U', 'Short u in closed words', 'u', 'sun cup bug'],
      ['CVC_SHORT_E', 'Short e in closed words', 'e', 'bed hen net'],
    ],
  ],
  [
    { rung: 2, band: 'early', skillCode: 'PH.DIGRAPH' },
    [
      ['DIGRAPH_SH', 'sh', 'sh', 'ship fish shop'],
      ['DIGRAPH_CH', 'ch', 'ch', 'chip chin much'],
      ['DIGRAPH_TH', 'th', 'th', 'thin bath that'],
      ['DIGRAPH_WH', 'wh', 'wh', 'when whip which'],
      ['DIGRAPH_CK', 'ck at the end', 'ck', 'duck sock back'],
      ['DIGRAPH_NG', 'ng at the end', 'ng', 'ring sang long'],
      [
        'DOUBLE_FFLLSS',
        'Double f, l, s and z after a short vowel',
        'ff ll ss zz',
        'off bell miss buzz',
      ],
    ],
  ],
  [
    { rung: 3, band: 'early', skillCode: 'PH.BLEND' },
    [
      ['BLEND_L', 'Blends with l', 'bl cl fl gl pl sl', 'black clap flag glad plum slip'],
      ['BLEND_R', 'Blends with r', 'br cr dr fr gr pr tr', 'brick crab drum frog grin trip'],
      ['BLEND_S', 'Blends with s', 'sc sk sm sn sp st sw', 'skip smell snap spot stop swim'],
      ['BLEND_FINAL', 'Blends at the end', 'nd nt mp ft lt sk st', 'hand tent jump left belt desk'],
      ['BLEND_THREE', 'Three-letter blends', 'str spr scr spl', 'strap spring scrub split'],
    ],
  ],
  [
    { rung: 4, band: 'early', skillCode: 'PH.SILENT_E' },
    [
      ['CVCE_A', 'a with silent e', 'a_e', 'make cape lake'],
      ['CVCE_I', 'i with silent e', 'i_e', 'bike time kite'],
      ['CVCE_O', 'o with silent e', 'o_e', 'home rope bone'],
      ['CVCE_U', 'u with silent e', 'u_e', 'cute tube mule'],
      ['CVCE_E', 'e with silent e', 'e_e', 'these theme'],
    ],
  ],
  [
    { rung: 5, band: 'early', skillCode: 'PH.VOWEL_TEAM' },
    [
      ['TEAM_AI_AY', 'ai and ay', 'ai ay', 'rain day play'],
      ['TEAM_EE_EA', 'ee and ea', 'ee ea', 'tree seat green'],
      ['TEAM_OA_OW', 'oa and ow as in snow', 'oa ow', 'boat road snow'],
      ['TEAM_IGH', 'igh', 'igh', 'high night light'],
      ['TEAM_OO_LONG', 'oo as in moon', 'oo', 'moon food spoon'],
      ['TEAM_OO_SHORT', 'oo as in book', 'oo', 'book look good'],
      ['TEAM_OU_OW', 'ou and ow as in cow', 'ou ow', 'out cloud cow'],
      ['TEAM_OI_OY', 'oi and oy', 'oi oy', 'coin boil toy'],
      ['TEAM_AU_AW', 'au and aw', 'au aw', 'saw paw haul'],
      ['TEAM_EW_UE', 'ew and ue', 'ew ue', 'new grew blue'],
      ['R_AR', 'ar', 'ar', 'car farm star'],
      ['R_OR', 'or', 'or', 'fork corn storm'],
      ['R_ER_IR_UR', 'er, ir and ur', 'er ir ur', 'her bird turn'],
    ],
  ],
  [
    // No reading skill teaches endings or longer words yet, so these cannot be taught and
    // never reach a child's list until one does; they are here so the ladder is whole.
    { rung: 6, band: 'early', skillCode: null },
    [
      ['END_S_ES', 'Endings -s and -es', 's es', 'cats dishes boxes'],
      ['END_ED', 'Ending -ed', 'ed', 'jumped landed played'],
      ['END_ING', 'Ending -ing', 'ing', 'jumping running playing'],
      ['END_ER_EST', 'Endings -er and -est', 'er est', 'faster biggest taller'],
    ],
  ],
  [
    { rung: 6, band: 'middle', skillCode: null },
    [
      ['MULTI_CLOSED', 'Two closed syllables', 'VC/CV', 'rabbit napkin sunset'],
      [
        'MULTI_SILENT_E',
        'A closed syllable and a silent-e syllable',
        'VC/CVCe',
        'cupcake inside reptile',
      ],
      ['MULTI_CONSONANT_LE', 'Consonant-le', 'ble dle gle ple tle', 'bubble candle little'],
    ],
  ],
];

const words = (list: string): readonly string[] => list.split(' ');

export const PHONICS_PATTERNS: readonly PhonicsPatternSeed[] = LADDER.flatMap(([group, entries]) =>
  entries.map(([code, name, graphemes, examples]) => ({
    code,
    name,
    graphemes: words(graphemes),
    examples: words(examples),
    ...group,
  })),
).map((pattern, index) => ({ ...pattern, sortOrder: (index + 1) * 10 }));
