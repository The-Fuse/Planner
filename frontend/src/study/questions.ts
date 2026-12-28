import { Topic, label } from './model';

type Guide = [question: string, apply: string, check: string];
const guides: Record<string, Guide> = {
    'Art & Culture/3': [
        'What can a stone tool tell us about how its makers lived?',
        'Use two types of archaeological evidence to explain the shift from foraging to farming.',
        'Link a specific find to a site and an inference. What alternative explanation could fit the same evidence?',
    ],
    'Art & Culture/14': [
        'How does the layout of a monument reflect its purpose?',
        'Compare two structures using their plans, materials and patronage.',
        'Name each site and show how a visible feature supports your comparison.',
    ],
    'Art & Culture/91': [
        'How would you identify a sculpture’s tradition without its label?',
        'Compare two schools through their materials, treatment of figures and examples.',
        'Check your examples against the book. Separate what you can observe from what you infer.',
    ],
    'Western Philosophy/114': [
        'What makes a life good according to one school in this section?',
        'Compare the roles of pleasure and self-control in two accounts of the good life.',
        'Define each school’s end, trace the route to it and apply both accounts to the same difficult choice.',
    ],
    'Western Philosophy/141': [
        'Can reason alone settle a question of faith?',
        'Reconstruct one argument about God and identify its most vulnerable premise.',
        'Distinguish the conclusion from what a believer already assumes. Consider what a sceptic would accept.',
    ],
    'Western Philosophy/179': [
        'Where do two of the thinkers you studied disagree?',
        'Give each thinker a chance to answer the same objection.',
        'Compare their definitions first, then the premises. Does the disagreement survive a shared vocabulary?',
    ],
    'Western Philosophy/193': [
        'Why does Bacon worry about biases in inquiry?',
        'Show how a prejudice can distort an observation. What would a better method change?',
        'Name the relevant idol, identify the source of bias and give a corrective step.',
    ],
    'Western Philosophy/219': [
        'How can Spinoza relate mind and body within one substance?',
        'Does causal necessity leave room for freedom?',
        'Distinguish substance, attribute and mode. Explain why understanding necessity matters to this account of freedom.',
    ],
    'Western Philosophy/245': [
        'How could mind and body agree without causal interaction?',
        'Compare pre-established harmony with interactionism.',
        'Explain what a monad is and why coordinated states pose a problem. Specify what each theory posits to solve it.',
    ],
    'Western Philosophy/265': [
        'How does Locke trace ideas to experience?',
        'Does the distinction between primary and secondary qualities survive a change of observer?',
        'Distinguish sensation and reflection. Separate a power in the object from an idea experienced by the observer.',
    ],
    'Western Philosophy/290': [
        'What would it mean for a tree to exist unperceived?',
        'Test Berkeley’s idealism against the persistence of an empty room.',
        'Distinguish ideas from perceiving spirits. Explain how Berkeley accounts for continuity and identify a cost.',
    ],
    'Western Philosophy/400': [
        'How does an internal tension drive a dialectical transition?',
        'Reconstruct a transition and explain what the later concept preserves.',
        'Name the starting concept, a limit it encounters on its own terms and what changes in the next concept.',
    ],
    'Western Philosophy/453': [
        'Why does Bradley question the reality of relations?',
        'Use the relation between two objects to explain a possible regress.',
        'State what needs connecting and why adding a relation may reproduce the problem. Test whether the regress is damaging.',
    ],
    'Indian Philosophy/211': [
        'How does the Vaiśeṣika system classify what exists?',
        'Classify a clay pot, its colour and its movement. Why distinguish them?',
        'Separate substance, quality and motion. Explain how the qualities are related to their bearer.',
    ],
    'Indian Philosophy/237': [
        'Why does Sāṅkhya distinguish consciousness from nature?',
        'How could an inactive witness appear to act?',
        'Explain the roles of puruṣa and prakṛti. Distinguish mental activity from awareness and connect this to liberation.',
    ],
    'Indian Philosophy/271': [
        'What does Yoga seek to change about mental activity?',
        'Explain how a practice could address an obstacle to concentration.',
        'Identify the mental modification, the practice and how it helps distinguish the seer from the seen.',
    ],
    'Indian Philosophy/290': [
        'How can a duty be known if its result is not observable?',
        'Assess the role of testimony in knowledge of dharma.',
        'Explain why perception is limited here. Identify a reason advanced for authority and a possible objection.',
    ],
    'Indian Philosophy/317': [
        'How do Vedānta schools understand the relation of self and ultimate reality?',
        'Compare two schools on the status of the world and what liberation means.',
        'Give each school its own account of difference and dependence. Explain one consequence for practice.',
    ],
    'Western Philosophy/1': [
        'How did early Greek thinkers explain nature through reason?',
        'Was the search for a single underlying principle a break from myth? Defend your view with a thinker and one objection.',
        'Name a thinker and a proposed principle, such as water for Thales. Explain what the principle accounts for and what would count against it. Avoid treating every Greek thinker as holding the same view.',
    ],
    'Western Philosophy/31': [
        'How can we know something stable in a world of change?',
        'Use two imperfectly equal sticks to explain Plato’s argument for Forms. Could abstraction explain the same judgement?',
        'Distinguish visible examples from the standard used to judge them. Give a reason for positing a separate Form, then ask whether that separation explains how particulars share it.',
    ],
    'Western Philosophy/199': [
        'What survives Descartes’ method of doubt?',
        'Does the cogito establish a permanent self?',
        'Separate doubting the senses from doubting the act of thinking. Defend or challenge the leap from a present thought to an enduring substance.',
    ],
    'Western Philosophy/314': [
        'Why does Hume question necessary connection?',
        'Is habit enough to justify a prediction?',
        'Distinguish observed succession from a necessary link. Explain how repeated experience produces expectation.',
    ],
    'Western Philosophy/330': [
        'How can a judgement extend knowledge yet be a priori?',
        'Test Kant’s account with an example from mathematics.',
        'Keep analytic versus synthetic separate from a priori versus a posteriori. Explain why your example belongs on both axes.',
    ],
    'Indian Philosophy/1': [
        'What counts as a reliable source of knowledge?',
        'Compare how two schools would justify belief in a fire behind a hill.',
        'Separate perception of smoke from inference of fire. Identify the premise connecting them and a possible source of error.',
    ],
    'Indian Philosophy/52': [
        'Why might a Cārvāka distrust inference?',
        'Can a critic of inference consistently argue against it?',
        'Distinguish practical expectation from certainty about an exceptionless relation. Consider whether the criticism itself relies on inference.',
    ],
    'Indian Philosophy/68': [
        'How can two conflicting descriptions both be defensible?',
        'Apply the Jaina account of standpoints to a changing object.',
        'Specify the standpoint and respect in which each claim holds. Explain why this is different from accepting every claim.',
    ],
    'Indian Philosophy/106': [
        'How can continuity be explained without a permanent self?',
        'Use a concrete example to discuss responsibility across time.',
        'Explain causal continuity, distinguish it from strict identity and state the strongest objection you can find.',
    ],
    'Indian Philosophy/149': [
        'What makes a Nyāya inference reliable?',
        'Build the five parts of an argument from smoke to fire.',
        'Check the thesis, reason, example, application and conclusion. Test the relation with a counterexample.',
    ],
    'Polity/131': [
        'Why is the Council of Ministers answerable to the Lok Sabha?',
        'What happens if the government loses a no-confidence vote?',
        'Article 75(3) places collective responsibility with the House of the People. Distinguish Lok Sabha confidence from scrutiny in either House.',
    ],
    'Polity/137': [
        'Which features make India federal?',
        'How would you respond to the claim that a strong Union rules out federalism?',
        'Contrast a constitutional division of powers with one centralising provision. Give an example for each.',
    ],
    'Polity/144': [
        'How are legislative and administrative powers divided?',
        'Trace a practical dispute from one List to the relevant constitutional rule.',
        'Check the Seventh Schedule. Distinguish a conflict of legislative competence from a conflict between two valid laws.',
    ],
    'History/145': [
        'Why did tribal communities resist colonial rule?',
        'Compare two uprisings through land, leadership and local grievances.',
        'For each uprising verify the location, community, trigger and outcome. Separate a long-term cause from the immediate trigger.',
    ],
    'History/203': [
        'Why did the revolt of 1857 spread unevenly?',
        'How far does a military explanation account for civilian participation?',
        'Name two regions and identify distinct grievances. Test your account against a region where participation was limited.',
    ],
    'History/227': [
        'Why did social and religious reform overlap?',
        'Compare the methods of two reform movements.',
        'Identify a social practice, a reformer, the argument made and the limits of the change.',
    ],
    'Economy/1': [
        'How does scarcity create an opportunity cost?',
        'What is the opportunity cost of spending an hour studying after work?',
        'Identify the most valuable alternative you actually give up. Avoid adding the values of every forgone option.',
    ],
    'Economy/9': [
        'Can nominal GDP rise while real output stays flat?',
        'Show this with two years of prices and quantities.',
        'Hold quantities constant and raise prices. Current-price output rises while output valued at base-year prices stays flat.',
    ],
    'Economy/20': [
        'Why can prices keep rising as inflation falls?',
        'Use a two-year price index to explain disinflation.',
        'An index rising from 100 to 110 and then 115.5 implies 10% followed by 5% inflation. The price level rises in both years.',
    ],
    'Economy/29': [
        'How does a policy rate change reach households?',
        'Trace the transmission to a borrower and explain a possible delay.',
        'Connect funding costs to lending rates, demand and inflation. Consider loan reset dates or a fixed rate.',
    ],
    'Plate Tectonics': [
        'Why are the Himalayas still rising?',
        'Sketch the Indian and Eurasian plates and connect convergence to earthquake risk.',
        'Show convergence, crustal shortening and thickening. Explain strain accumulating along a fault and its sudden release.',
    ],
    'The Indian Monsoon': [
        'Why does monsoon rainfall vary across the Western Ghats?',
        'Sketch a west-to-east transect and mark the rain shadow.',
        'Trace moisture-bearing winds, uplift, cooling and condensation on the windward side. Explain the drier descending air.',
    ],
    'River Systems': [
        'Why do rivers change course on a floodplain?',
        'Draw a meander and explain how an oxbow lake forms.',
        'Label outer-bank erosion, inner-bank deposition and eventual cutoff. Add a real river example.',
    ],
    'Tropical Cyclones': [
        'Why do tropical cyclones rarely form near the equator?',
        'Draw a cyclone and explain the effects of landfall.',
        'Connect weak Coriolis deflection near the equator with rotation. Explain the loss of ocean heat and moisture over land.',
    ],
    'Soils of India': [
        'How does climate shape soil formation?',
        'Compare two soil regions and their agricultural constraints.',
        'Link parent material, weathering, drainage and water retention to a crop in each region.',
    ],
    'Industrial Location': [
        'How do transport costs shape industrial location?',
        'Compare an inland plant with a coastal one.',
        'Weigh inputs, markets, labour and transport. Include an example where a single factor gives the wrong prediction.',
    ],
};
export function guide(t: Topic, from = t.start): Guide {
    const title = label(t);
    const base = guides[t.starter ? title : t.subject + '/' + t.start];
    if (base && from === t.start) return base;
    if (from > t.start && t.subject.includes('Philosophy')) {
        const followUps: Guide[] = [
            [
                'How does this argument build on your last reading?',
                'Connect two claims from different sections. Does one really imply the other?',
                'Write out the unstated premise that connects them. Check it against the text.',
            ],
            [
                'Which assumption would a critic challenge first?',
                'Give the strongest objection, then defend the position in the author’s terms.',
                'Identify what each side must accept and where the disagreement begins.',
            ],
            [
                'Can you explain this distinction to someone new to philosophy?',
                'Invent an example and an apparent counterexample. Which part of the distinction does each test?',
                'Use the original definitions to check whether your counterexample really qualifies.',
            ],
        ];
        return followUps[(from - t.start) % followUps.length];
    }
    const angle = t.subject.includes('Philosophy')
        ? [
              'Which argument is most important in this section?',
              'Reconstruct the premises and conclusion. Give a counterexample and the strongest reply.',
              'Check the thinker’s terms, the inference from premises to conclusion and whether the objection targets that inference.',
          ]
        : t.subject === 'Geography'
          ? [
                'Which process explains the pattern in this section?',
                'Sketch a map or diagram and predict what changes if one factor is removed.',
                'Check the location, direction of causation and a contrasting region.',
            ]
          : t.subject === 'History'
            ? [
                  'What changed, why and for whom?',
                  'Rank two causes of the change. Use a counterexample to test your choice.',
                  'Check names, dates, causes and whose experience your account leaves out.',
              ]
            : [
                  'What is the central idea and how does it work?',
                  'Apply the idea to an Indian example. What might limit its usefulness?',
                  'Verify the definition and the steps in your explanation. Check the example against the text and identify an exception.',
              ];
    return [angle[0], angle[1], angle[2]];
}
export const papers = 'https://www.upsc.gov.in/exam-documents/question-papers/';
export const syllabus =
    'https://upsc.gov.in/uploads/2026/05/Civil-Services-Preliminary-Examination-2026-Notice-E.pdf#page=32';
