import { Draft, Topic, label, Subject } from './model';
import { guide } from './questions';

// Each row is an editorial topic summary and an original exercise, never a quoted question.
// Non-Geography keys are first pages in indexes.json. Geography can be re-indexed by the user.
const archive = 'https://www.upsc.gov.in/uploads/2026/07/';
const current = 'https://upsc.gov.in/uploads/2026/09/QP-CSM-26-010926-';
const sources = {
    p26: ['Philosophy I', 2026, current + 'Optional-PHILOSOPHY-PAPER_I-1.pdf'],
    p25: ['Philosophy I', 2025, archive + 'philosophy-paper-i-10.pdf'],
    p24: ['Philosophy I', 2024, archive + 'philosophy-paper-i-1-1.pdf'],
    g26: ['GS I', 2026, current + 'GENERAL-STUDIES-PAPER-I-2.pdf'],
    g25: ['GS I', 2025, archive + 'general-studies-paper-i-1-1.pdf'],
    g24: ['GS I', 2024, 'https://upsc.gov.in/uploads/2026/07/general-studies-paper-i-3-1.pdf'],
    g17: ['GS I', 2017, 'https://www.shankariasparliament.com/uploads/downloads/UPSC_2017_G.S_Paper_I1.pdf'],
    g15: ['GS I', 2015, 'https://www.careerlauncher.com/upsc/pdf/mains-2015-gs-paper1.pdf'],
    gov24: ['GS II', 2024, 'https://upsc.gov.in/uploads/2026/07/general-studies-paper-ii-3-1.pdf'],
    gov26: ['GS II', 2026, current + 'GENERAL-STUDIES-PAPER-II-1.pdf'],
    gov: ['GS II', 2025, archive + 'general-studies-paper-ii-1-1.pdf'],
    eco: ['GS III', 2024, archive + 'general-studies-paper-iii-1-1.pdf'],
    eco25: ['GS III', 2025, 'https://upsc.gov.in/uploads/2026/07/general-studies-paper-iii-9.pdf'],
    ethics: ['GS IV', 2025, 'https://upsc.gov.in/uploads/2026/07/general-studies-paper-iv-9.pdf'],
} as const;
function paper(
    id: keyof typeof sources,
    page: number,
    number: string,
    angle: string,
    cue: string,
    related = false,
) {
    const [name, year, url] = sources[id];
    return { angle, cue, related, source: year + ' · ' + name + ' · Q' + number, url: url + '#page=' + page };
}
export type ExamTopic = ReturnType<typeof paper>;
const forms = paper(
    'p24',
    2,
    '1(a)',
    'Plato and Aristotle on form',
    'Where does form reside for Plato and Aristotle?',
);
const essence = paper(
    'p26',
    2,
    '2(a)',
    'Aristotle’s objections to Plato and the atomists',
    'What makes a thing what it is for Aristotle?',
);
const reason = paper(
    'p25',
    2,
    '2(c)',
    'Kant’s reply to Hume on causation',
    'How could Kant defend causal necessity against Hume?',
);
const idealism = paper(
    'p24',
    2,
    '2(a)',
    'Locke, Berkeley and Hegel on idealism',
    'Why would Berkeley challenge Locke’s primary qualities?',
);
const perception = paper(
    'p25',
    3,
    '5(b)',
    'Nyāya and Buddhist accounts of knowing',
    'Is a means of knowledge distinct from its result?',
);
const basin = paper(
    'g25',
    4,
    '17',
    'Land, soil and population in the Ganga basin',
    'How might fertile soils help explain settlement in the Ganga basin?',
);
const cabinet = paper(
    'gov24',
    2,
    '3',
    'Cabinet power and parliamentary scrutiny',
    'How can a government accountable to Parliament also dominate its agenda?',
);
const executive = paper(
    'gov26',
    5,
    '14',
    'Power of the Indian PM and US President',
    'How does legislative confidence shape the Indian PM’s authority compared with the US President’s?',
);
const federal = paper(
    'gov24',
    3,
    '13',
    'Trust between the Centre and states',
    'What would make a state more willing to cooperate with the Union?',
);
const governor = paper(
    'gov26',
    4,
    '11',
    'Assent to state bills and ministerial advice',
    'When must a Governor act on ministerial advice?',
);
const local = paper(
    'gov24',
    2,
    '5',
    'Rural and urban local governance',
    'Who might lose representation if local bodies merge?',
);
const commissions = paper(
    'gov26',
    3,
    '5',
    'Enforcement powers of NCSC and NCST',
    'What limits the ability of a constitutional commission to secure compliance?',
);
const gandhi = paper(
    'g26',
    2,
    '3',
    'Mass participation in Gandhian movements',
    'Whose participation changed the reach of one Gandhian campaign?',
);
const adjacent = (item: ExamTopic) => ({ ...item, related: true });
const topics: Record<Subject, Record<string, ExamTopic[]>> = {
    'Western Philosophy': {
        1: [
            {
                ...adjacent(essence),
                cue: 'How might an atomist explain change, and what might Aristotle find missing?',
            },
            adjacent(forms),
        ],
        31: [
            essence,
            paper(
                'p25',
                2,
                '1(a–b)',
                'Plato’s Ideas and Aristotle’s matter and form',
                'Why would Plato place Ideas outside space and time?',
            ),
            forms,
        ],
        141: [
            paper(
                'p24',
                3,
                '2(c)',
                'Kant on the ontological argument',
                'Why does Kant question treating existence as a property?',
                true,
            ),
        ],
        179: [forms, essence],
        193: [
            {
                ...adjacent(reason),
                cue: 'Can gathering more observations settle Hume’s objection to necessary connection?',
            },
        ],
        199: [
            paper(
                'p25',
                2,
                '2(a)',
                'Descartes and rationalism',
                'How does Descartes move from doubt to a rational foundation?',
            ),
            paper(
                'p25',
                3,
                '4(a)',
                'The thinking self in Husserl and Descartes',
                'Does being aware of thought establish a thinking substance?',
            ),
        ],
        219: [
            paper(
                'p26',
                2,
                '1(a)',
                'Spinoza on mind and body',
                'How does Spinoza explain the correspondence of thought and motion?',
            ),
            paper(
                'p25',
                2,
                '2(b)',
                'Determination and negation',
                'Why would defining a finite thing involve a limit for Spinoza?',
            ),
        ],
        245: [
            paper(
                'p26',
                2,
                '1(d)',
                'Entelechy in Aristotle and Leibniz',
                'What does an inner principle of activity explain in a monad?',
            ),
        ],
        265: [
            paper(
                'p26',
                2,
                '1(b)',
                'Locke’s two routes to knowledge',
                'How does a proof differ from immediate insight for Locke?',
            ),
            idealism,
        ],
        290: [
            paper(
                'p25',
                3,
                '4(c)',
                'Berkeley’s critique of abstraction',
                'Can a particular idea represent all triangles?',
            ),
            idealism,
        ],
        314: [
            reason,
            paper(
                'p24',
                2,
                '1(b)',
                'Humean scepticism and a priori judgement',
                'Why does Hume’s scepticism matter for Kant’s project?',
            ),
        ],
        330: [
            reason,
            paper(
                'p25',
                2,
                '1(e)',
                'Hegel’s objection to Kant’s limits of knowledge',
                'Can we draw a boundary around what we can know?',
            ),
        ],
        400: [
            paper(
                'p26',
                2,
                '1(c)',
                'The Absolute as a process',
                'What does becoming add to the idea of being for Hegel?',
            ),
            idealism,
        ],
    },
    'Indian Philosophy': {
        1: [
            adjacent(
                paper(
                    'p26',
                    4,
                    '5(a)',
                    'Conditions for a valid Nyāya inference',
                    'When can a sign support a reliable inference?',
                ),
            ),
            paper(
                'p25',
                3,
                '5(c)',
                'Internal and external validation of knowledge',
                'Does knowing something also tell us that the knowledge is valid?',
                true,
            ),
        ],
        52: [
            paper(
                'p25',
                3,
                '5(a)',
                'Cārvāka’s challenge to inference',
                'What would justify treating an observed pattern as universal?',
            ),
            paper(
                'p24',
                5,
                '5(a)',
                'Cārvāka and positivism',
                'What are the limits of comparing Cārvāka with positivism?',
            ),
        ],
        68: [
            paper(
                'p26',
                5,
                '7(b)',
                'Sevenfold judgement and many-sided reality',
                'How does a conditional statement express a partial standpoint?',
            ),
            paper(
                'p25',
                4,
                '7(c)',
                'Jaina pluralism and realism',
                'How can many perspectives describe a real object?',
            ),
        ],
        106: [
            paper(
                'p26',
                4,
                '5(b)',
                'Momentariness and responsibility',
                'Who bears the consequences of an action if the self changes each moment?',
            ),
            paper(
                'p25',
                4,
                '8(c)',
                'Nirvāṇa and no-self',
                'How can liberation make sense without a lasting self?',
            ),
            perception,
        ],
        149: [
            paper(
                'p26',
                4,
                '5(a)',
                'Conditions for a valid Nyāya inference',
                'When can a sign support a reliable inference?',
            ),
            paper(
                'p25',
                4,
                '6(a)',
                'Gautama’s account of perception',
                'What makes a cognition perceptual for Gautama?',
            ),
            perception,
        ],
        211: [
            paper('p26', 4, '5(d)', 'Inherence in Vaiśeṣika', 'How does inherence differ from contact?'),
            paper('p25', 4, '5(e)', 'Nyāya–Vaiśeṣika causation', 'What is new in an effect for Vaiśeṣika?'),
        ],
        237: [
            paper(
                'p26',
                4,
                '5(c)',
                'The plurality of puruṣas',
                'Why would Sāṅkhya need more than one conscious witness?',
            ),
            paper(
                'p26',
                4,
                '6(a)',
                'Causation through seed and tree',
                'In what sense does a tree already exist in a seed?',
            ),
        ],
        271: [
            paper(
                'p26',
                4,
                '5(e)',
                'Types of samādhi',
                'What distinguishes the two kinds of absorption in Yoga?',
            ),
            paper(
                'p25',
                4,
                '7(b)',
                'Īśvara and liberation',
                'What role does devotion play in reaching kaivalya?',
            ),
        ],
        290: [
            paper(
                'p26',
                5,
                '8(a)',
                'Comparison as a source of knowledge',
                'How do Mīmāṁsā and Nyāya explain learning through similarity?',
            ),
            paper('p25', 4, '6(c)', 'Knowing an absence', 'How can we know a pot is absent from a room?'),
        ],
        317: [
            paper(
                'p26',
                5,
                '8(b)',
                'Rāmānuja on spirit and matter',
                'How does the body–self analogy help explain dependence on Brahman?',
            ),
            paper(
                'p25',
                4,
                '6(b)',
                'Brahman as cause in Advaita',
                'How can a single principle be both material and efficient cause?',
            ),
        ],
    },
    Geography: {
        'plate tectonics': [
            paper(
                'g25',
                4,
                '16',
                'How plates reshape oceans and continents',
                'How can spreading widen one ocean while another shrinks?',
            ),
            paper(
                'g25',
                2,
                '7',
                'Tsunami origins and impacts',
                'Which movements of the sea floor can generate a tsunami?',
                true,
            ),
        ],
        'indian monsoon': [
            paper(
                'g17',
                3,
                '17',
                'Monsoon climate and food production in Asia',
                'How does rainfall timing shape the cropping calendar?',
            ),
            paper(
                'g24',
                2,
                '6',
                'Cloudbursts',
                'How does a short burst of rain differ from a wet season?',
                true,
            ),
        ],
        'river systems': [
            basin,
            paper(
                'g26',
                2,
                '7',
                'Water disputes in South Asia',
                'How could an upstream decision affect a downstream community?',
                true,
            ),
        ],
        'tropical cyclones': [
            paper(
                'g26',
                2,
                '4',
                'Fujiwhara effect and cyclone tracks',
                'How might two nearby tropical cyclones change each other’s paths?',
            ),
            paper(
                'g24',
                2,
                '4',
                'Ocean warming and cyclone formation',
                'Why does a warm sea help a cyclone develop?',
            ),
        ],
        'soils of india': [
            basin,
            paper(
                'g26',
                2,
                '6',
                'Wind erosion and land degradation',
                'What makes dry exposed soil vulnerable to wind erosion?',
                true,
            ),
        ],
        'industrial location': [
            paper(
                'g17',
                3,
                '15',
                'Refinery sites far from oil fields',
                'Why might a refinery locate near a port instead of an oil field?',
            ),
            paper(
                'g25',
                4,
                '15',
                'GIS in location planning',
                'Which map layers would help you compare two factory sites?',
                true,
            ),
        ],
    },
    'Art & Culture': {
        3: [
            paper(
                'g15',
                2,
                '2',
                'Mesolithic art, daily life and aesthetics',
                'What can a Mesolithic rock image reveal about daily life and artistic choices?',
            ),
            paper(
                'g25',
                2,
                '1',
                'Harappan architecture',
                'How does evidence from a rock shelter differ from evidence from a planned settlement?',
                true,
            ),
        ],
        14: [
            paper(
                'g26',
                3,
                '11',
                'Vijayanagara’s architectural influences',
                'Which two features show a blend of architectural traditions at Hampi?',
            ),
            paper(
                'g25',
                2,
                '1',
                'Harappan architecture',
                'What clues to urban planning survive in Harappan buildings?',
            ),
            paper(
                'g24',
                3,
                '11',
                'Chola art and architecture',
                'What distinguishes a Chola temple from its predecessors?',
            ),
        ],
        91: [paper('g25', 2, '3', 'Chandella sculpture', 'How does a sculptor suggest movement in stone?')],
        107: [
            paper(
                'g26',
                2,
                '1',
                'Ashokan inscriptions as sources',
                'What can an edict tell us about Mauryan rule?',
            ),
        ],
    },
    History: {
        248: [
            paper(
                'g25',
                3,
                '11',
                'Phule’s social reform work',
                'Which groups did Phule seek to reach and how?',
            ),
        ],
        368: [gandhi],
        392: [gandhi],
        437: [gandhi],
        525: [
            paper(
                'g24',
                2,
                '3',
                'Quit India’s origins and effects',
                'Which events made the Quit India call possible in 1942?',
            ),
            gandhi,
        ],
        650: [
            paper(
                'g24',
                3,
                '13',
                'Industrialisation and Indian crafts',
                'How did British mechanisation affect an Indian craft?',
            ),
        ],
        677: [
            paper(
                'g26',
                2,
                '2',
                'Macaulay on education and administration',
                'How did language policy serve the colonial administration?',
            ),
        ],
        719: [
            paper(
                'g25',
                3,
                '12',
                'Consolidation after independence',
                'How did an early policy decision support national integration?',
            ),
        ],
    },
    Polity: {
        131: [cabinet, executive],
        207: [executive, cabinet],
        213: [cabinet],
        309: [
            paper(
                'gov24',
                3,
                '14',
                'Growth of public interest litigation',
                'How could wider access to courts change the judiciary’s role?',
            ),
        ],
        313: [governor],
        329: [governor],
        334: [adjacent(governor)],
        303: [
            paper(
                'gov26',
                5,
                '12',
                'Judicial legislation',
                'When does interpreting a right begin to resemble making law?',
            ),
        ],
        383: [local],
        398: [local],
        436: [commissions],
        438: [commissions],
        419: [
            paper(
                'gov26',
                3,
                '4',
                'Voting rights and electoral rolls',
                'What must the Election Commission establish before revising an electoral roll?',
            ),
        ],
        444: [
            paper(
                'gov24',
                2,
                '4',
                'Scope of public audit',
                'Why might legal spending still warrant scrutiny?',
            ),
        ],
        450: [
            paper(
                'gov',
                2,
                '5',
                'Attorney General’s role and limits',
                'What distinguishes advising the government from holding executive power?',
            ),
        ],
        137: [
            paper(
                'gov26',
                5,
                '13',
                'Asymmetric federalism',
                'How might unequal powers for different states help preserve unity?',
            ),
            federal,
            paper(
                'gov',
                3,
                '14',
                'Fiscal federalism',
                'How can a change in financial transfers alter state autonomy?',
            ),
        ],
        144: [
            federal,
            paper(
                'gov',
                3,
                '14',
                'Union–state financial relations',
                'How have reforms changed the finances of states?',
            ),
        ],
        186: [
            paper(
                'gov',
                2,
                '3',
                'Presidential pardons in India and the US',
                'What limits the exercise of clemency in India?',
            ),
        ],
        222: [
            cabinet,
            paper(
                'gov26',
                2,
                '3',
                'Speaker neutrality and anti-defection',
                'How might the Speaker’s role in defections complicate neutrality?',
            ),
            paper(
                'gov',
                3,
                '12',
                'Limits on Parliament’s amending powers',
                'What is the difference between a procedural limit and a substantive one?',
            ),
        ],
        285: [
            paper(
                'gov',
                3,
                '13',
                'The collegium and judicial appointments',
                'How can a selection process balance independence and accountability?',
            ),
        ],
        365: [
            paper(
                'gov',
                2,
                '2',
                'Administrative tribunals and reforms',
                'Why create a tribunal when courts already exist?',
            ),
        ],
        409: [
            paper(
                'gov',
                2,
                '4',
                'Jammu and Kashmir’s Assembly',
                'What makes the powers of a union territory legislature distinctive?',
            ),
        ],
    },
    Economy: {
        1: [
            paper(
                'eco25',
                2,
                '1',
                'Inequality and human development',
                'Why adjust a development index for inequality?',
                true,
            ),
        ],
        9: [
            paper(
                'eco25',
                2,
                '1',
                'Inequality and human development',
                'What can an average income hide about development?',
                true,
            ),
        ],
        20: [paper('eco', 2, '2', 'Persistent food inflation', 'What makes a food price increase persist?')],
        29: [
            paper(
                'eco',
                2,
                '2',
                'Monetary policy and food inflation',
                'When might an interest rate rise struggle to reduce food prices?',
            ),
        ],
        37: [
            paper(
                'eco25',
                4,
                '11',
                'States’ fiscal health',
                'How can an index encourage sustainable state spending?',
            ),
            paper(
                'eco',
                2,
                '1',
                'Social spending and inclusive growth',
                'How would you check whether a spending increase reaches poorer households?',
            ),
        ],
        63: [
            paper(
                'eco25',
                2,
                '2',
                'Protectionism and Indian trade',
                'How could a shift to bilateral deals affect Indian exports?',
            ),
        ],
        83: [
            paper(
                'g26',
                3,
                '13',
                'Planning and regional imbalance',
                'Why might a development plan favour one region over another?',
            ),
        ],
    },
    Ethics: {
        7: [
            paper(
                'ethics',
                2,
                '1(a)',
                'Social media dilemmas',
                'When could sharing information harm someone despite good intentions?',
            ),
        ],
        45: [
            paper(
                'ethics',
                3,
                '3(b)',
                'William James on changing attitudes',
                'How can a shift in attitude change a public decision?',
            ),
        ],
        71: [
            paper(
                'ethics',
                3,
                '4(a)',
                'Ethical reasoning in welfare delivery',
                'How can critical thinking make a scheme fairer?',
            ),
        ],
        91: [
            paper(
                'ethics',
                3,
                '3(a)',
                'Composure in adversity',
                'How could managing your emotions change a crisis response?',
                true,
            ),
        ],
        99: [
            paper(
                'ethics',
                3,
                '4(b)',
                'Mahavira’s teachings today',
                'How could one teaching of Mahavira guide a difficult decision?',
            ),
        ],
        118: [
            paper(
                'ethics',
                2,
                '1(b)',
                'Constitutional morality in public service',
                'How can constitutional morality guide an officer under pressure?',
            ),
        ],
        162: [
            paper(
                'ethics',
                2,
                '1(b)',
                'Accountability in administration',
                'What makes a public servant’s decision accountable?',
                true,
            ),
        ],
    },
};

function chapterKey(t: Topic) {
    return t.subject === 'Geography' ? label(t).trim().toLowerCase().replace(/^the /, '') : String(t.start);
}
export function examTopics(t: Topic): ExamTopic[] {
    const key = chapterKey(t);
    const rows = topics[t.subject];
    return Object.hasOwn(rows, key) ? rows[key] : [];
}

const philosophy = [
    'Identify the premise that carries the argument.',
    'Test it with an objection and a possible reply.',
];
const methods: Record<Subject, string[]> = {
    'Western Philosophy': philosophy,
    'Indian Philosophy': philosophy,
    Geography: ['Trace the process on a sketch map.', 'Use an Indian location and a contrasting case.'],
    History: ['Trace the causes and one turning point.', 'Compare the effects on two groups using evidence.'],
    Polity: [
        'Find the constitutional rule and who applies it.',
        'Use a concrete case to show a limit on that power.',
    ],
    Economy: [
        'Follow the effect from a policy or shock to a household.',
        'Identify a delay or a group that experiences a different outcome.',
    ],
    Ethics: [
        'Name the competing duties and the people affected.',
        'Defend one decision against a serious alternative.',
    ],
    'Art & Culture': [
        'Connect a visible feature to a specific site.',
        'Separate your observation from the inference and consider an alternative.',
    ],
};
// A chapter-level starting point, not a claim about the contents of a particular page.
const anchors: Partial<Record<Subject, Record<string, string>>> = {
    Polity: {
        131: 'Start with collective responsibility. Use a confidence vote to see who can remove the government.',
        137: 'Compare one shared power with one reserved power before looking at fiscal transfers.',
        144: 'Separate lawmaking, administration and finance. Pick one point of friction.',
    },
    'Western Philosophy': {
        1: 'Follow one thinker from an observation to a first principle. This prepares you to compare explanations of change.',
        31: 'Start with one object. Ask whether its form exists separately or in the object itself.',
        193: 'Pick one of Bacon’s idols. Show how it could bias an observation, then test how induction might correct it.',
        199: 'Trace methodical doubt to the cogito. Mark the step that needs a further argument.',
        314: 'Distinguish repeated observation from necessity before reading Kant’s reply.',
        330: 'Separate how a judgement is justified from whether it adds knowledge.',
    },
    'Indian Philosophy': {
        1: 'Start with perception and inference. Use the same example across schools so you can compare their standards of proof.',
        52: 'Find the objection to universal rules. Test it on an everyday prediction.',
        149: 'Build the smoke and fire example. Look for a case that would break the inference.',
    },
    'Art & Culture': {
        3: 'Compare a tool and a rock image from named sites. Ask what each can tell you about daily life.',
    },
    Geography: {
        'plate tectonics': 'Sketch a ridge and a trench. Use them to explain why ocean basins change size.',
        'indian monsoon':
            'Trace moist air across the Western Ghats. Use the rain shadow to explain a cropping difference.',
        'river systems':
            'Start with a meander. Connect erosion and deposition to a settlement on a floodplain.',
        'tropical cyclones': 'Separate the conditions for formation from the forces that steer a storm.',
        'soils of india': 'Compare water retention in two soils before matching crops to regions.',
        'industrial location':
            'Compare a port and an inland site. Change one transport cost and reconsider the choice.',
    },
};
export function anchor(t: Topic, from: number) {
    const key = chapterKey(t);
    const list = anchors[t.subject];
    return from === t.start && list && Object.hasOwn(list, key) ? list[key] : method(t)[0];
}
export function method(t: Topic) {
    return methods[t.subject];
}

export function exercise(topic: Topic, from: number, cue?: string) {
    const base = guide(topic, from);
    const question = cue?.trim() || base[0];
    const selected = examTopics(topic).find((item) => item.cue === question);
    const [reason, test] = method(topic);
    return {
        question,
        selected,
        apply: selected || question !== base[0] ? question + ' ' + test : base[1],
        check: selected || question !== base[0] ? reason + ' ' + test : base[2],
    };
}
export function started(d: Draft) {
    return !!(
        d.step ||
        d.seconds.some(Boolean) ||
        d.note.trim() ||
        d.recall.trim() ||
        d.answer.trim() ||
        d.cue?.trim()
    );
}

// Only the PYQ picker broadens the search, always marked related.
export function availablePapers(t: Topic) {
    const mapped = examTopics(t);
    if (mapped.length) return mapped;
    const unique = new Map<string, ExamTopic>();
    for (const rows of Object.values(topics[t.subject]))
        for (const item of rows) {
            if (!unique.has(item.source)) unique.set(item.source, adjacent(item));
        }
    return [...unique.values()];
}
