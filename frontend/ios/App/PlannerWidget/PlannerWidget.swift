import WidgetKit
import SwiftUI

// MARK: - API model

struct APISlot: Decodable {
    let name: String
    let subject: String
    let task: String
    let completed: Bool
    let minutes: Int?
    /// Day the mark was made — absent on marks older than the field. Lets the
    /// streak tell same-day work from catch-up, as the app does.
    let completedOn: String?
}

struct APIDay: Decodable {
    let date: String
    let day: String
    let slots: [APISlot]
    /// Frozen history from before a replan — its incomplete slots were folded
    /// into the live plan, so they are neither catch-up nor pending anywhere.
    let archived: Bool?
}

// MARK: - Palette (mirrors frontend subjectColors.ts)

extension Color {
    init(hex: UInt32) {
        self.init(
            red: Double((hex >> 16) & 0xff) / 255,
            green: Double((hex >> 8) & 0xff) / 255,
            blue: Double(hex & 0xff) / 255
        )
    }
}

let appBackground = Color(hex: 0x08090B)
let primaryAccent = Color(hex: 0xA9B6F0)
let catchUpAccent = Color(hex: 0xE9836B)
/// The "live now" accent — lime, same as the app's timeline now-line
let nowAccent = Color(hex: 0xD8E04A)

/// The app's pixel numerals — DotGothic16, bundled with the extension.
func pixelFont(_ size: CGFloat) -> Font {
    .custom("DotGothic16-Regular", size: size)
}

/// Ambient wash hues, mirroring `wash` in the frontend's subjectColors.ts.
/// Carried darker and less saturated than the accents: this is room light, and
/// every surface on the widget sits in it.
func washColors(for subject: String?) -> (near: UInt32, mid: UInt32) {
    switch subject {
    case "Western Philosophy", "Polity": return (0x3A3ECF, 0x1D1A8C)  // indigo
    case "Indian Philosophy", "History": return (0x5522D8, 0x2A0F86)  // violet
    case "Ethics", "Economy":            return (0x0F7BA8, 0x0A4870)  // teal
    case "Art & Culture":                return (0xA3155F, 0x6B0F44)  // magenta
    default:                             return (0x5522D8, 0x2A0F86)  // resting violet
    }
}

/// The app's page surface: near-black with a wash bleeding down from the top
/// edge, in the hue of the block the day is on — same rule as the app's page.
struct WashBackground: View {
    /// Subject of the active block; nil rests on violet
    var subject: String? = nil
    var body: some View {
        let c = washColors(for: subject)
        ZStack {
            appBackground
            RadialGradient(
                colors: [
                    Color(hex: c.near).opacity(0.55),
                    Color(hex: c.mid).opacity(0.32),
                    .clear,
                ],
                center: UnitPoint(x: 0.5, y: -0.4),
                startRadius: 0,
                endRadius: 240
            )
        }
    }
}

// MARK: - Block windows (mirrors the frontend's schedule.ts)

struct BlockWindow { let start: Double; let end: Double }

private let morningWindow = BlockWindow(start: 8, end: 10)
private let middayWindow  = BlockWindow(start: 11.5, end: 13.5)
private let eveningWindow = BlockWindow(start: 21, end: 23)

/// Weekday slots match by name; weekend "Block 1/2/3" fall back to position.
func defaultWindow(_ name: String, _ idx: Int) -> BlockWindow {
    let n = name.lowercased()
    if n.contains("morning") { return morningWindow }
    if n.contains("evening") || n.contains("night") { return eveningWindow }
    if n.contains("afternoon") || n.contains("noon") { return middayWindow }
    let order = [morningWindow, middayWindow, eveningWindow]
    return order[min(idx, order.count - 1)]
}

/// Which block the day is on: the one whose window holds this minute, then
/// anything **overdue**, then what's still to come. Completed blocks are
/// skipped, so finishing early hands the day over to what's next — but an
/// unfinished 8am block keeps the day until it's done rather than the widget
/// jumping to tonight's subject at 10am. Mirrors activeBlock() in schedule.ts.
/// nil once everything is done — the widget rests on violet, like the app.
func blockOnNow(slots: [APISlot], dateStr: String, nowH: Double, blockTimes: [String: Double]) -> String? {
    var open: [(subject: String, window: BlockWindow)] = []
    for (idx, slot) in slots.enumerated() where !slot.completed {
        let base = defaultWindow(slot.name, idx)
        let window: BlockWindow
        if let moved = blockTimes["\(dateStr)_\(slot.name)"] {
            window = BlockWindow(start: moved, end: moved + (base.end - base.start))
        } else {
            window = base
        }
        open.append((subject: slot.subject, window: window))
    }
    guard !open.isEmpty else { return nil }
    open.sort { $0.window.start < $1.window.start }
    // Planner hours: a block moved to 11:30pm runs to 25.5, but the wall clock
    // restarts at 0, so at 00:30 a raw 0.5 falls below every window. Anything
    // before the 06:00 rollover belongs to the day that's ending.
    let h = nowH < 6 ? nowH + 24 : nowH
    if let current = open.first(where: { h >= $0.window.start && h < $0.window.end }) {
        return current.subject
    }
    if let overdue = open.first(where: { $0.window.end <= h }) {   // earliest debt first
        return overdue.subject
    }
    return (open.first { $0.window.start > h } ?? open[0]).subject
}

/// Divider that doubles as a progress bar — the filled span is today's
/// completion, mirroring the app's list dividers.
struct ProgressHairline: View {
    let done: Int
    let total: Int
    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                Rectangle().fill(.white.opacity(0.08))
                if total > 0 && done > 0 {
                    Rectangle()
                        .fill(primaryAccent.opacity(0.9))
                        .frame(width: geo.size.width * CGFloat(done) / CGFloat(total))
                }
            }
        }
        .frame(height: 1.5)
        .clipShape(Capsule())
    }
}

func subjectColor(_ subject: String) -> Color {
    switch subject {
    case "Western Philosophy", "Polity": return Color(hex: 0xA9B6F0)
    case "Indian Philosophy", "History": return Color(hex: 0xB9A3F0)
    case "Ethics", "Economy":            return Color(hex: 0x7FD9F0)
    case "Art & Culture":                return Color(hex: 0xE9836B)
    default:                             return Color(hex: 0xA9B6F0)
    }
}

// MARK: - Entry

enum DayMark {
    case none, missed, partial, full, future
}

struct TaskRow: Identifiable {
    let id: String
    let subject: String
    let title: String
    let pages: String?
    let completed: Bool
    /// Planner hours — where this block sits on the day map (25.5 = 1:30am)
    var start: Double = 0
    var end: Double = 0
    /// Sitting somewhere other than its default window
    var moved: Bool = false
}

/// Two-letter subject code for the day map's pills, as in the app
func codeOf(_ subject: String) -> String {
    let initials = subject
        .split(whereSeparator: { $0 == " " || $0 == "&" })
        .compactMap { $0.first }
    if initials.count >= 2 { return String(initials.prefix(2)).uppercased() }
    return String(subject.prefix(2)).uppercased()
}

struct PlannerEntry: TimelineEntry {
    let date: Date
    let dayLabel: String      // "WED · JUL 22"
    let tasks: [TaskRow]
    let doneToday: Int
    let totalToday: Int
    let catchUp: Int
    let upcoming: Int
    let week: [DayMark]       // 7 entries, Monday first
    let todayIndex: Int
    /// Subject of the block the day is on — tints the wash. nil once done.
    var activeSubject: String? = nil
    /// Days cleared back-to-back on their own day
    var streak: Int = 0
    /// Wall clock in planner hours, for the day map's now-line
    var nowH: Double = 0
    /// The two pills that aren't plan slots. Handed over by the app, since the
    /// paper is a habit mark and the recall count comes from the SM-2 engine —
    /// the widget can derive neither from the plan.
    var newsDone: Bool = false
    var newsWindow = BlockWindow(start: 7, end: 8)
    var recallCount: Int = 0
    var recallWindow = BlockWindow(start: 15, end: 16)
    var isError: Bool = false // fetch failed and no cache — not a rest day

    static let sample = PlannerEntry(
        date: .now, dayLabel: "WED · JUL 22",
        tasks: [
            // Real windows, or the gallery preview draws both pills collapsed
            // at 6am with nothing between them
            TaskRow(id: "1", subject: "Western Philosophy", title: "Immanuel Kant",
                    pages: "330–347", completed: true, start: 8, end: 10),
            TaskRow(id: "2", subject: "Ethics", title: "Moral Thinkers & Philosophers",
                    pages: "108–117", completed: false, start: 15, end: 17),
        ],
        doneToday: 1, totalToday: 2, catchUp: 3, upcoming: 48,
        week: [.full, .partial, .none, .missed, .none, .future, .future], todayIndex: 2,
        activeSubject: "Ethics", streak: 6, nowH: 9.5,
        newsDone: true, recallCount: 4
    )

    static let unavailable = PlannerEntry(
        date: .now, dayLabel: "TODAY", tasks: [],
        doneToday: 0, totalToday: 0, catchUp: 0, upcoming: 0,
        week: Array(repeating: .none, count: 7), todayIndex: 0,
        activeSubject: nil,
        isError: true
    )
}

// MARK: - Plan digestion

private func localDateString(_ date: Date) -> String {
    let f = DateFormatter()
    f.dateFormat = "yyyy-MM-dd"
    f.calendar = Calendar(identifier: .gregorian)
    f.locale = Locale(identifier: "en_US_POSIX")
    return f.string(from: date)
}

/// "2. Greek System (...) (pp.87-104), 3. ..." → first reading title + joined page ranges
private func digest(task: String) -> (title: String, pages: String?) {
    let pageRegex = try? NSRegularExpression(pattern: "\\(pp\\.(\\d+)\\s*-\\s*(\\d+)\\)")
    var ranges: [String] = []
    if let re = pageRegex {
        let ns = task as NSString
        re.enumerateMatches(in: task, range: NSRange(location: 0, length: ns.length)) { m, _, _ in
            guard let m = m else { return }
            let a = ns.substring(with: m.range(at: 1)), b = ns.substring(with: m.range(at: 2))
            ranges.append(a == b ? a : "\(a)–\(b)")
        }
    }
    var title = task
    if let re = pageRegex {
        title = re.stringByReplacingMatches(in: title, range: NSRange(location: 0, length: (title as NSString).length), withTemplate: "")
    }
    title = title.components(separatedBy: ",").first ?? title
    if let r = title.range(of: "^\\s*\\d+[.:]\\s*", options: .regularExpression) {
        title.removeSubrange(r)
    }
    title = title.trimmingCharacters(in: .whitespacesAndNewlines)
    return (title, ranges.isEmpty ? nil : ranges.joined(separator: ", "))
}

extension PlannerEntry {
    static func build(from days: [APIDay], blockTimes: [String: Double] = [:],
                      extras: DayExtras = DayExtras()) -> PlannerEntry {
        let now = Date()
        // The planner day rolls over at 06:00, matching the app — before dawn
        // the widget keeps showing the previous day's plan.
        let planNow = now.addingTimeInterval(-6 * 3600)
        let todayStr = localDateString(planNow)

        let today = days.first { $0.date == todayStr }
        // On the day a replan runs, today is frozen history: its incomplete
        // slots moved to tomorrow, so only what was done still belongs here.
        let slots = (today?.archived ?? false)
            ? (today?.slots ?? []).filter { $0.completed }
            : (today?.slots ?? [])
        let done = slots.filter { $0.completed }.count

        let rows: [TaskRow] = slots.enumerated().map { idx, s in
            let d = digest(task: s.task)
            let base = defaultWindow(s.name, idx)
            let w: BlockWindow = blockTimes["\(todayStr)_\(s.name)"].map {
                BlockWindow(start: $0, end: $0 + (base.end - base.start))
            } ?? base
            return TaskRow(id: s.name, subject: s.subject, title: d.title, pages: d.pages,
                           completed: s.completed, start: w.start, end: w.end,
                           moved: w.start != base.start)
        }

        var catchUp = 0
        for d in days where d.date < todayStr && d.archived != true {
            catchUp += d.slots.filter { !$0.completed && $0.task != "Revision" }.count
        }
        var upcoming = 0
        for d in days where d.date > todayStr {
            upcoming += d.slots.filter { !$0.completed }.count
        }

        var cal = Calendar(identifier: .gregorian)
        cal.firstWeekday = 2
        let weekday = (cal.component(.weekday, from: planNow) + 5) % 7 // Mon = 0
        let monday = cal.date(byAdding: .day, value: -weekday, to: cal.startOfDay(for: planNow))!
        let byDate = Dictionary(uniqueKeysWithValues: days.map { ($0.date, $0) })

        var week: [DayMark] = []
        for i in 0..<7 {
            let d = cal.date(byAdding: .day, value: i, to: monday)!
            let ds = localDateString(d)
            guard let day = byDate[ds], !day.slots.isEmpty else { week.append(.none); continue }
            if ds > todayStr { week.append(.future); continue }
            let c = day.slots.filter { $0.completed }.count
            if c == day.slots.count { week.append(.full) }
            else if c > 0 { week.append(.partial) }
            else { week.append(ds == todayStr ? .none : .missed) }
        }

        // Streak: days cleared back-to-back, counting back from today, and only
        // ON their own day — catch-up fills the calendar but earns no streak.
        // An unfinished today doesn't break it; the day isn't over yet. Same
        // rule as the app, so the two never disagree.
        var streak = 0
        for d in days.filter({ !$0.slots.isEmpty && $0.date <= todayStr })
                     .sorted(by: { $0.date > $1.date }) {
            let full = d.slots.allSatisfy { $0.completed }
                && d.slots.allSatisfy { ($0.completedOn ?? d.date) <= d.date }
            if d.date == todayStr {
                if full { streak += 1 }
                continue
            }
            if full { streak += 1 } else { break }
        }

        // The two non-slot blocks honour a hand-picked time like any other
        func moved(_ name: String, _ base: BlockWindow) -> BlockWindow {
            guard let m = blockTimes["\(todayStr)_\(name)"] else { return base }
            return BlockWindow(start: m, end: m + (base.end - base.start))
        }

        // Wall clock, not planNow: block windows are real appointments, and the
        // 06:00 rollover only decides which date they belong to
        let wallCal = Calendar(identifier: .gregorian)
        let nowH = Double(wallCal.component(.hour, from: now))
            + Double(wallCal.component(.minute, from: now)) / 60

        let df = DateFormatter()
        df.dateFormat = "EEE · MMM d"
        return PlannerEntry(
            date: now,
            dayLabel: df.string(from: planNow).uppercased(),
            tasks: rows,
            doneToday: done,
            totalToday: slots.count,
            catchUp: catchUp,
            upcoming: upcoming,
            week: week,
            todayIndex: weekday,
            activeSubject: blockOnNow(slots: slots, dateStr: todayStr, nowH: nowH, blockTimes: blockTimes),
            streak: streak,
            nowH: nowH < 6 ? nowH + 24 : nowH,
            // Stale extras from an earlier day say nothing about this one
            newsDone: extras.date == todayStr ? (extras.newsDone ?? false) : false,
            newsWindow: moved("Newspaper", BlockWindow(start: 7, end: 8)),
            recallCount: extras.date == todayStr ? (extras.recallCount ?? 0) : 0,
            recallWindow: moved("Recall", BlockWindow(start: 15, end: 16))
        )
    }
}

/// Block times as the app stores them: a stamped document, or (from an older
/// build) a bare map. The stamp is what lets the widget tell its handed-over
/// copy from the server's — a block moved on the iPad reaches the phone's
/// widget only through the server, and a block moved on *this* phone reaches
/// it through the app group first.
struct DayExtras: Decodable {
    var date: String?
    var newsDone: Bool?
    var recallCount: Int?
}

struct StampedTimes {
    var v: [String: Double] = [:]
    var t: Double = 0
}

private struct _StampedDoc: Decodable { let v: [String: Double]; let t: Double }

func decodeBlockTimes(_ json: String?) -> StampedTimes {
    guard let data = json?.data(using: .utf8) else { return StampedTimes() }
    if let doc = try? JSONDecoder().decode(_StampedDoc.self, from: data) {
        return StampedTimes(v: doc.v, t: doc.t)
    }
    if let bare = try? JSONDecoder().decode([String: Double].self, from: data) {
        return StampedTimes(v: bare, t: 0)   // pre-stamp copies lose every tie
    }
    return StampedTimes()
}

// MARK: - Provider

struct Provider: TimelineProvider {
    private static let cacheKey = "planCache"

    func placeholder(in context: Context) -> PlannerEntry { .sample }

    func getSnapshot(in context: Context, completion: @escaping (PlannerEntry) -> Void) {
        if context.isPreview { completion(.sample); return }
        fetch { entry, _ in completion(entry) }
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<PlannerEntry>) -> Void) {
        fetch { entry, fresh in
            // Fresh data: refresh in 30 min. Failure (Render cold start):
            // retry in 5 — the failed request itself wakes the backend.
            let minutes = fresh ? 30 : 5
            let next = Calendar.current.date(byAdding: .minute, value: minutes, to: Date())!
            completion(Timeline(entries: [entry], policy: .after(next)))
        }
    }

    /// The app's handover is trusted outright for this long; older snapshots
    /// still render, but only after a refetch attempt, so a plan changed
    /// server-side (a replan, a mark from another device) reaches the widget
    /// without waiting for the next app open. 20 min: short enough that a
    /// server-side change lands within one tick or two, long enough that an
    /// actively-used app (which refreshes the handover on every open/mark)
    /// almost never triggers a widget-initiated network fetch.
    private static let handoverTTL: TimeInterval = 1200

    private func fetch(completion: @escaping (PlannerEntry, Bool) -> Void) {
        // Primary source: the plan the app itself fetched, handed over through
        // the app group. Instant, offline-proof, immune to backend cold starts.
        let shared = UserDefaults(suiteName: "group.com.kr1da.planner")
        let handedOver: [APIDay]? = shared?.string(forKey: "planJSON")
            .flatMap { $0.data(using: .utf8) }
            .flatMap { try? JSONDecoder().decode([APIDay].self, from: $0) }
        let handedOverAt = shared?.double(forKey: "planJSONUpdated") ?? 0
        // Blocks the user moved for today, handed over the same way. Absent on
        // an older app build, in which case every block sits at its default.
        let handedTimes = decodeBlockTimes(shared?.string(forKey: "blockTimesJSON"))
        let handedExtras: DayExtras = shared?.string(forKey: "dayExtrasJSON")
            .flatMap { $0.data(using: .utf8) }
            .flatMap { try? JSONDecoder().decode(DayExtras.self, from: $0) } ?? DayExtras()

        // The schedule is asked for on EVERY refresh, not only when the plan
        // itself is stale. The handed-over copy is whatever *this* device's app
        // last wrote; a block moved on the other device reaches this widget
        // only through the server, so short-circuiting on a fresh handover left
        // the two permanently out of step. It's a tiny request, and failure
        // just falls back to the handover.
        fetchShared { serverTimes, serverExtras in
            let times = (serverTimes.t > handedTimes.t ? serverTimes : handedTimes).v
            // The server's copy is whichever device last looked at the day;
            // the handed-over one is this device's. Either is only usable if
            // it's actually about today.
            let extras = serverExtras.date != nil ? serverExtras : handedExtras

            if let days = handedOver,
               Date().timeIntervalSince1970 - handedOverAt < Self.handoverTTL {
                completion(.build(from: days, blockTimes: times, extras: extras), true)
                return
            }
            self.refetch(handedOver: handedOver, shared: shared, times: times,
                         extras: extras, completion: completion)
        }
    }

    private func refetch(handedOver: [APIDay]?,
                         shared: UserDefaults?,
                         times: [String: Double],
                         extras: DayExtras,
                         completion: @escaping (PlannerEntry, Bool) -> Void) {

        // Handover is old or missing — refetch. Whatever snapshot exists is
        // still the safety net if the network (or a Render cold start) fails.
        guard let url = URL(string: "https://planner-936q.onrender.com/api/plan") else {
            if let days = handedOver { completion(.build(from: days, blockTimes: times, extras: extras), false) }
            else { completion(.unavailable, false) }
            return
        }
        var req = URLRequest(url: url)
        req.timeoutInterval = 45
        URLSession.shared.dataTask(with: req) { data, _, _ in
            if let data, let days = try? JSONDecoder().decode([APIDay].self, from: data) {
                UserDefaults.standard.set(data, forKey: Self.cacheKey)
                // Refresh the shared snapshot too, so a string of quiet hours
                // doesn't refetch on every timeline tick.
                shared?.set(String(data: data, encoding: .utf8), forKey: "planJSON")
                shared?.set(Date().timeIntervalSince1970, forKey: "planJSONUpdated")
                completion(.build(from: days, blockTimes: times, extras: extras), true)
            } else if let days = handedOver {
                completion(.build(from: days, blockTimes: times, extras: extras), false)
            } else if let cached = UserDefaults.standard.data(forKey: Self.cacheKey),
                      let days = try? JSONDecoder().decode([APIDay].self, from: cached) {
                completion(.build(from: days, blockTimes: times, extras: extras), false)
            } else {
                completion(.unavailable, false)
            }
        }.resume()
    }

    /// The schedule and the day's extras as the server has them — the only
    /// route by which the OTHER device's edits reach this widget. Failure is
    /// fine: the handed-over copies stand, as they did before this existed.
    private func fetchShared(_ done: @escaping (StampedTimes, DayExtras) -> Void) {
        let group = DispatchGroup()
        var times = StampedTimes()
        var extras = DayExtras()

        group.enter()
        pref("block_times") { value in
            times = decodeBlockTimes(value); group.leave()
        }
        group.enter()
        pref("day_extras") { value in
            extras = value.flatMap { $0.data(using: .utf8) }
                .flatMap { try? JSONDecoder().decode(DayExtras.self, from: $0) } ?? DayExtras()
            group.leave()
        }
        group.notify(queue: .main) { done(times, extras) }
    }

    private func pref(_ key: String, _ done: @escaping (String?) -> Void) {
        guard let url = URL(string: "https://planner-936q.onrender.com/api/preferences/\(key)") else {
            done(nil); return
        }
        var req = URLRequest(url: url)
        req.timeoutInterval = 20
        URLSession.shared.dataTask(with: req) { data, _, _ in
            struct Pref: Decodable { let value: String? }
            done(data.flatMap { try? JSONDecoder().decode(Pref.self, from: $0) }?.value)
        }.resume()
    }
}

// MARK: - Building blocks

struct HeaderRow: View {
    let entry: PlannerEntry
    /// 1 on the iPhone tiles; the iPad-sized Day Map tile scales up, where
    /// type set for a 155pt square reads as fine print on a 380pt one
    var scale: CGFloat = 1
    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            // Mono eyebrow, like the app's section labels
            Text(entry.dayLabel)
                .font(.system(size: 8.5 * scale, weight: .medium, design: .monospaced))
                .tracking(1.5 * scale)
                .foregroundStyle(.white.opacity(0.5))
            Spacer()
            if entry.totalToday > 0 {
                Text("\(entry.doneToday)/\(entry.totalToday)")
                    .font(pixelFont(13 * scale))
                    .foregroundStyle(entry.doneToday == entry.totalToday ? primaryAccent : .white.opacity(0.9))
            }
        }
    }
}

struct TaskLine: View {
    let task: TaskRow
    var showPages = true
    var scale: CGFloat = 1

    var body: some View {
        HStack(spacing: 7 * scale) {
            Circle()
                .fill(subjectColor(task.subject).opacity(task.completed ? 0.35 : 0.95))
                .frame(width: 5 * scale, height: 5 * scale)
            Text(task.title)
                .font(.system(size: 11.5 * scale, weight: .medium))
                .foregroundStyle(.white.opacity(task.completed ? 0.35 : 0.88))
                .strikethrough(task.completed, color: .white.opacity(0.3))
                .lineLimit(1)
            Spacer(minLength: 4)
            if showPages, let pages = task.pages {
                Text(pages)
                    .font(pixelFont(9 * scale))
                    .foregroundStyle(.white.opacity(task.completed ? 0.3 : 0.7))
                    .padding(.horizontal, 6 * scale).padding(.vertical, 2 * scale)
                    .background(Capsule().fill(.white.opacity(task.completed ? 0.04 : 0.08)))
            }
        }
    }
}

private let weekLetters = ["M", "T", "W", "T", "F", "S", "S"]

struct WeekStrip: View {
    let week: [DayMark]
    let todayIndex: Int
    var withLetters = true

    func dotColor(_ m: DayMark) -> Color {
        switch m {
        case .full:    return primaryAccent
        case .partial: return primaryAccent.opacity(0.4)
        case .missed:  return .white.opacity(0.16)
        case .none:    return .white.opacity(0.07)
        case .future:  return .white.opacity(0.05)
        }
    }

    var body: some View {
        HStack(spacing: 6) {
            ForEach(0..<7, id: \.self) { i in
                VStack(spacing: 2.5) {
                    if withLetters {
                        Text(weekLetters[i])
                            .font(.system(size: 7, weight: .medium, design: .monospaced))
                            .foregroundStyle(i == todayIndex ? nowAccent : .white.opacity(0.3))
                    }
                    Circle()
                        .fill(dotColor(week[i]))
                        .frame(width: 5.5, height: 5.5)
                        .overlay {
                            if i == todayIndex {
                                // Lime = "now", same accent as the app's timeline marker
                                Circle()
                                    .strokeBorder(nowAccent.opacity(0.8), lineWidth: 1)
                                    .frame(width: 9.5, height: 9.5)
                            }
                        }
                        .frame(width: 9.5, height: 9.5)
                }
            }
        }
    }
}

/// Big pixel numeral over a mono micro-label — the app's stat language
/// ("80 / Catch up · Jul 20" on the azure card).
struct StatBlock: View {
    let value: Int
    let label: String
    var accent: Color = .white
    var alignment: HorizontalAlignment = .leading
    var scale: CGFloat = 1

    var body: some View {
        VStack(alignment: alignment, spacing: 2.5 * scale) {
            Text("\(value)")
                .font(pixelFont(21 * scale))
                .foregroundStyle(accent)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
            Text(label)
                .font(.system(size: 7 * scale, weight: .medium, design: .monospaced))
                .tracking(1 * scale)
                .lineLimit(1)
                .fixedSize()
                .foregroundStyle(.white.opacity(0.5))
        }
    }
}

/// The streak, worn as a burning flame beside its count — the app's header
/// badge, shrunk to widget scale.
struct StreakBlock: View {
    let streak: Int
    var alignment: HorizontalAlignment = .leading
    var scale: CGFloat = 1

    var body: some View {
        VStack(alignment: alignment, spacing: 2.5 * scale) {
            HStack(spacing: 2 * scale) {
                Image(systemName: "flame.fill")
                    .font(.system(size: 13 * scale))
                    .foregroundStyle(
                        LinearGradient(colors: [Color(hex: 0xFFC489), Color(hex: 0xFF6A2C)],
                                       startPoint: .top, endPoint: .bottom)
                    )
                Text("\(streak)")
                    .font(pixelFont(21 * scale))
                    .foregroundStyle(Color(hex: 0xFFD7B0))
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
            }
            Text("STREAK")
                .font(.system(size: 7 * scale, weight: .medium, design: .monospaced))
                .tracking(1 * scale)
                .lineLimit(1)
                .fixedSize()
                .foregroundStyle(.white.opacity(0.5))
        }
    }
}

struct Hairline: View {
    var body: some View {
        Rectangle().fill(.white.opacity(0.08)).frame(height: 0.5)
    }
}


/// The app's day map, at widget scale: 6am → midnight, subject-coloured pills
/// at their real windows, a lime line at the current minute. Same reading as
/// the phone's Day map card, so the home screen and the app agree.
struct DayMapStrip: View {
    let entry: PlannerEntry
    var height: CGFloat = 22
    var scale: CGFloat = 1

    private var tasks: [TaskRow] { entry.tasks }
    private var nowH: Double { entry.nowH }

    /// The app's hatched newspaper fill — diagonal isn't worth a shader here,
    /// so it's the same alternating stripe read vertically
    private var hatch: LinearGradient {
        LinearGradient(stops: (0..<10).map { i in
            Gradient.Stop(color: .white.opacity(i % 2 == 0 ? 0.16 : 0.05),
                          location: Double(i) / 10)
        }, startPoint: .topLeading, endPoint: .bottomTrailing)
    }

    private let start = 6.0
    private let end = 24.0
    private let ticks: [Double] = [6, 10, 14, 18, 24]

    private func label(_ h: Double) -> String {
        let h24 = Int(h) % 24
        let h12 = h24 % 12 == 0 ? 12 : h24 % 12
        return "\(h12)\(h24 >= 12 ? "pm" : "am")"
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            GeometryReader { geo in
                let w = geo.size.width
                let x = { (h: Double) in CGFloat((min(max(h, self.start), self.end) - self.start) / (self.end - self.start)) * w }
                ZStack(alignment: .topLeading) {
                    // hour labels
                    ForEach(ticks, id: \.self) { h in
                        Text(label(h))
                            .font(.system(size: 8 * scale, weight: .medium, design: .monospaced))
                            .foregroundStyle(.white.opacity(h == ticks.first || h == ticks.last ? 0.55 : 0.35))
                            .fixedSize()
                            // the last label hangs off the right edge otherwise
                            .offset(x: min(max(x(h) - (h == ticks.first ? 0 : 11 * scale), 0), w - 26 * scale))
                    }
                }
            }
            .frame(height: 10 * scale)

            GeometryReader { geo in
                let w = geo.size.width
                let h = geo.size.height
                let x = { (v: Double) in CGFloat((min(max(v, self.start), self.end) - self.start) / (self.end - self.start)) * w }
                ZStack(alignment: .topLeading) {
                    Rectangle().fill(.white.opacity(0.07))
                        .frame(width: w, height: 1)
                        .offset(y: h / 2)
                    ForEach(ticks, id: \.self) { t in
                        Rectangle().fill(.white.opacity(0.05))
                            .frame(width: 1, height: h)
                            .offset(x: min(x(t), w - 1))
                    }
                    // Newspaper — hatched, like the app's
                    let nw = max(x(entry.newsWindow.end) - x(entry.newsWindow.start) - 2, 18)
                    RoundedRectangle(cornerRadius: 5, style: .continuous)
                        .fill(hatch)
                        .frame(width: nw, height: h)
                        .overlay(
                            Group {
                                if entry.newsDone {
                                    Image(systemName: "checkmark")
                                        .font(.system(size: 9 * scale, weight: .bold))
                                        .foregroundStyle(.white.opacity(0.85))
                                }
                            }
                        )
                        .opacity(entry.newsDone ? 0.4 : 1)
                        .offset(x: min(x(entry.newsWindow.start), w - nw))

                    // Recall — a quiet pill, holding its place even when
                    // nothing is due, exactly as the app draws it
                    let rw = max(x(entry.recallWindow.end) - x(entry.recallWindow.start) - 2, 18)
                    RoundedRectangle(cornerRadius: 5, style: .continuous)
                        .fill(.white.opacity(0.09))
                        .frame(width: rw, height: h)
                        .overlay(
                            Text(entry.recallCount > 0 ? "R\(entry.recallCount)" : "R")
                                .font(.system(size: 9 * scale, weight: .semibold))
                                .foregroundStyle(.white.opacity(0.8))
                        )
                        .opacity(entry.recallCount > 0 ? 1 : 0.4)
                        .offset(x: min(x(entry.recallWindow.start), w - rw))

                    ForEach(tasks) { t in
                        // A pill near midnight has little width left inside the
                        // map, so its left edge is pulled back by its own width
                        let pw = max(x(t.end) - x(t.start) - 2, 18)
                        RoundedRectangle(cornerRadius: 5, style: .continuous)
                            .fill(subjectColor(t.subject))
                            .frame(width: pw, height: h)
                            .overlay(
                                Group {
                                    if t.completed {
                                        Image(systemName: "checkmark")
                                            .font(.system(size: 9 * scale, weight: .bold))
                                            .foregroundStyle(Color(hex: 0x111426))
                                    } else if pw >= 26 {
                                        Text(codeOf(t.subject))
                                            .font(.system(size: 9 * scale, weight: .semibold))
                                            .foregroundStyle(Color(hex: 0x111426))
                                    }
                                }
                            )
                            .overlay(
                                // Deliberately placed, not mis-drawn — the
                                // app marks a moved block the same way
                                RoundedRectangle(cornerRadius: 5, style: .continuous)
                                    .strokeBorder(nowAccent, lineWidth: t.moved ? 1.5 : 0)
                            )
                            .opacity(t.completed ? 0.4 : 1)
                            .offset(x: min(x(t.start), w - pw))
                    }
                    if nowH >= start && nowH <= end {
                        // A dashed rule, drawn as a gradient rather than a
                        // stroked border — same call as the web map
                        Rectangle()
                            .fill(LinearGradient(
                                stops: (0..<8).map { i in
                                    Gradient.Stop(color: i % 2 == 0 ? nowAccent : .clear,
                                                  location: Double(i) / 8)
                                },
                                startPoint: .top, endPoint: .bottom))
                            .frame(width: 1.5, height: h + 6)
                            .offset(x: min(max(x(nowH) - 0.75, 0), w - 1.5), y: -3)
                        Circle().fill(nowAccent)
                            .frame(width: 5, height: 5)
                            .offset(x: min(max(x(nowH) - 2.5, 0), w - 5), y: -6)
                    }
                }
            }
            .frame(height: height)
        }
    }
}

/// The Day Map widget's view: the whole day at once — the map, every block,
/// and the week. Roomy enough for what the small and medium tiles leave out,
/// which is what makes it worth its own tile on an iPad home screen.
struct DayMapView: View {
    let entry: PlannerEntry
    /// systemExtraLarge is twice as wide; it can hold more of the list
    var taskLimit = 5
    /// The medium tile is a third the height — the map earns its space there,
    /// the week strip doesn't
    var compact = false
    /// One factor for the whole tile. The iPhone sizes were drawn for a 155pt
    /// square and read as fine print at 380pt — but a straight 1.35 overshot
    /// the other way. Just enough to be comfortable, with the spacing moved
    /// with it so the tile doesn't get crowded as the type grows.
    var scale: CGFloat = 1.18

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HeaderRow(entry: entry, scale: scale)
            if entry.totalToday > 0 {
                ProgressHairline(done: entry.doneToday, total: entry.totalToday)
                    .padding(.top, 7)
            }

            if !entry.tasks.isEmpty {
                Text("DAY MAP")
                    .font(.system(size: 8 * scale, weight: .medium, design: .monospaced))
                    .tracking(1.4 * scale)
                    .foregroundStyle(.white.opacity(0.45))
                    .padding(.top, compact ? 9 : 15)
                DayMapStrip(entry: entry, height: (compact ? 18 : 23) * scale, scale: scale)
                    .padding(.top, 8)
            }

            Spacer(minLength: 10)

            if entry.tasks.isEmpty {
                Text(entry.isError ? "Loading plan — retrying shortly…" : "Rest day — nothing scheduled")
                    .font(.system(size: 12 * scale, weight: .semibold))
                    .foregroundStyle(.white.opacity(0.6))
                Spacer(minLength: 10)
            } else {
                VStack(alignment: .leading, spacing: 8.5 * scale) {
                    ForEach(entry.tasks.prefix(taskLimit)) { t in
                        TaskLine(task: t, scale: scale)
                    }
                    if entry.tasks.count > taskLimit {
                        Text("+\(entry.tasks.count - taskLimit) more")
                            .font(.system(size: 9 * scale, weight: .medium))
                            .foregroundStyle(.white.opacity(0.35))
                            .padding(.leading, 12)
                    }
                }
                Spacer(minLength: 10)
            }

            Hairline().padding(.bottom, 9)
            HStack(alignment: .center, spacing: 17 * scale) {
                if entry.catchUp > 0 {
                    StatBlock(value: entry.catchUp, label: "CATCH UP", accent: catchUpAccent, scale: scale)
                }
                if entry.streak > 0 {
                    StreakBlock(streak: entry.streak, scale: scale)
                }
                StatBlock(value: entry.upcoming, label: "UPCOMING", scale: scale)
                Spacer(minLength: 6)
                if !compact {
                    WeekStrip(week: entry.week, todayIndex: entry.todayIndex)
                        .fixedSize()
                        .layoutPriority(1)
                }
            }
        }
    }
}

// MARK: - Widget views

struct SmallView: View {
    let entry: PlannerEntry

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HeaderRow(entry: entry)
            if entry.totalToday > 0 {
                ProgressHairline(done: entry.doneToday, total: entry.totalToday)
                    .padding(.top, 5)
            }
            Spacer(minLength: 5)
            if entry.tasks.isEmpty {
                Text(entry.isError ? "Loading plan…" : "Rest day")
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(.white.opacity(0.6))
                Spacer(minLength: 5)
            } else {
                VStack(alignment: .leading, spacing: 6) {
                    ForEach(entry.tasks.prefix(2)) { t in
                        TaskLine(task: t, showPages: false)
                    }
                }
                Spacer(minLength: 6)
            }
            Hairline().padding(.bottom, 7)
            // The backlog at a glance — pixel numerals, like the azure card
            // A zero catch-up is not news — the slot goes to the streak, or to
            // upcoming when there's no streak either
            HStack(alignment: .top, spacing: 0) {
                if entry.catchUp > 0 {
                    StatBlock(value: entry.catchUp, label: "CATCH UP", accent: catchUpAccent)
                } else if entry.streak > 0 {
                    StreakBlock(streak: entry.streak)
                }
                Spacer(minLength: 8)
                StatBlock(value: entry.upcoming, label: "UPCOMING", alignment: .trailing)
            }
        }
    }
}

struct MediumView: View {
    let entry: PlannerEntry

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HeaderRow(entry: entry)
            if entry.totalToday > 0 {
                ProgressHairline(done: entry.doneToday, total: entry.totalToday)
                    .padding(.top, 5)
            }
            Spacer(minLength: 6)
            if entry.tasks.isEmpty {
                Text(entry.isError ? "Loading plan — retrying shortly…" : "Rest day — nothing scheduled")
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(.white.opacity(0.6))
                Spacer(minLength: 6)
            } else {
                VStack(alignment: .leading, spacing: 6.5) {
                    ForEach(entry.tasks.prefix(3)) { t in
                        TaskLine(task: t)
                    }
                    if entry.tasks.count > 3 {
                        Text("+\(entry.tasks.count - 3) more")
                            .font(.system(size: 8.5, weight: .medium))
                            .foregroundStyle(.white.opacity(0.35))
                            .padding(.leading, 12)
                    }
                }
                Spacer(minLength: 7)
            }
            Hairline().padding(.bottom, 7)
            HStack(alignment: .center, spacing: 14) {
                if entry.catchUp > 0 {
                    StatBlock(value: entry.catchUp, label: "CATCH UP", accent: catchUpAccent)
                }
                if entry.streak > 0 {
                    StreakBlock(streak: entry.streak)
                }
                StatBlock(value: entry.upcoming, label: "UPCOMING")
                Spacer(minLength: 6)
                // Never compress the strip — squeezing it clips the trailing days
                WeekStrip(week: entry.week, todayIndex: entry.todayIndex)
                    .fixedSize()
                    .layoutPriority(1)
            }
        }
    }
}

struct PlannerWidgetView: View {
    @Environment(\.widgetFamily) var family
    let entry: PlannerEntry

    var body: some View {
        Group {
            switch family {
            case .systemMedium: MediumView(entry: entry)
            default:            SmallView(entry: entry)
            }
        }
        .containerBackground(for: .widget) { WashBackground(subject: entry.activeSubject) }
    }
}


// MARK: - Widget

struct PlannerWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "PlannerWidget", provider: Provider()) { entry in
            PlannerWidgetView(entry: entry)
        }
        .configurationDisplayName("Today's Plan")
        .description("Today's tasks, catch-up and weekly consistency.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

/// A second tile, for the iPad-sized slots: the day drawn as a calendar,
/// with the same tasks and stats underneath. Separate from "Today's Plan" so
/// both can sit on a home screen at once, at their own sizes.
struct DayMapWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "PlannerDayMapWidget", provider: Provider()) { entry in
            DayMapWidgetView(entry: entry)
        }
        .configurationDisplayName("Day Map")
        .description("The day laid out on a timeline — blocks at their real hours, with a live now-line.")
        .supportedFamilies([.systemMedium, .systemLarge, .systemExtraLarge])
    }
}

struct DayMapWidgetView: View {
    @Environment(\.widgetFamily) var family
    let entry: PlannerEntry

    var body: some View {
        Group {
            switch family {
            // Twice the width — room for more of the list
            case .systemExtraLarge: DayMapView(entry: entry, taskLimit: 8, scale: 1.28)
            case .systemMedium:     DayMapView(entry: entry, taskLimit: 2, compact: true, scale: 1.02)
            default:                DayMapView(entry: entry, scale: 1.18)
            }
        }
        .containerBackground(for: .widget) { WashBackground(subject: entry.activeSubject) }
    }
}

@main
struct PlannerWidgetBundle: WidgetBundle {
    var body: some Widget {
        PlannerWidget()
        DayMapWidget()
        PomodoroLiveActivity()
    }
}
