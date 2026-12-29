// The one saved plan of this page. It lives apart from the screens, so editing a screen while the
// dev server runs can never leave a second copy that taps are saved to and nothing is drawn from.
import { useSyncExternalStore } from 'react';
import { API } from '../api';
import { StudySync, keepCopy, lastCopy } from './sync';

export const sync = new StudySync(API.replace(/\/$/, '') + '/api/study', lastCopy());
keepCopy(sync);
export const usePlan = () => useSyncExternalStore(sync.subscribe, sync.snapshot);
// When the saving code itself changes, start the page again.
import.meta.hot?.accept(() => location.reload());
