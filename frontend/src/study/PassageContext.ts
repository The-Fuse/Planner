import { createContext } from 'react';
import type { Passage } from './model';

export const PassageContext = createContext<{
    passages: Passage[];
    selected?: Passage;
    select: (id: string) => void;
}>({ passages: [], select: () => {} });
