import { Capacitor, registerPlugin } from '@capacitor/core';
import { DayPlan } from './interfaces';
import { localToday } from './day';
import { loadBlockTimesDoc } from './schedule';

// Native-only bridge: hands the fetched plan to the home-screen widget
const WidgetBridge = registerPlugin<{
    setPlan(opts: { json: string; blockTimes?: string }): Promise<void>;
}>('WidgetBridge');

/** Hand the plan to the home-screen widget. The widget only ever shows pending
    work — archived days are stripped to their completed slots so replanned
    backlog doesn't resurface. Block times ride along so the widget knows which
    block is on, and so which hue to wash itself in.

    Called on every fetch, every mark, and every block move, so the widget
    never lags behind the app. */
export function pushPlanToWidget(plan: DayPlan[]) {
    if (!Capacitor.isNativePlatform()) return;
    const widgetPlan = plan.map(d =>
        d.archived ? { ...d, slots: d.slots.filter(s => s.completed) } : d);
    WidgetBridge.setPlan({
        json: JSON.stringify(widgetPlan),
        // The stamped document, not the bare map: the widget compares this
        // stamp against the server's to decide which copy is newer.
        blockTimes: JSON.stringify(loadBlockTimesDoc(localToday())),
    }).catch(() => { /* widget bridge unavailable */ });
}
