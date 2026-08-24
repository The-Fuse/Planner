import WidgetKit
import SwiftUI

// MARK: - API model

struct APISlot: Decodable {
    let name: String
    let subject: String
    let task: String
    let completed: Bool
    let minutes: Int?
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

/// The app's page surface: near-black with the violet wash bleeding down
/// from the top edge.
struct WashBackground: View {
    var body: some View {
        ZStack {
            appBackground
            RadialGradient(
                colors: [
                    Color(hex: 0x5522D8).opacity(0.55),
                    Color(hex: 0x2A0F86).opacity(0.32),
                    .clear,
                ],
                center: UnitPoint(x: 0.5, y: -0.4),
                startRadius: 0,
                endRadius: 240
            )
        }
    }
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
    var isError: Bool = false // fetch failed and no cache — not a rest day

    static let sample = PlannerEntry(
        date: .now, dayLabel: "WED · JUL 22",
        tasks: [
            TaskRow(id: "1", subject: "Western Philosophy", title: "Immanuel Kant", pages: "330–347", completed: true),
            TaskRow(id: "2", subject: "Ethics", title: "Moral Thinkers & Philosophers", pages: "108–117", completed: false),
        ],
        doneToday: 1, totalToday: 2, catchUp: 3, upcoming: 48,
        week: [.full, .partial, .none, .missed, .none, .future, .future], todayIndex: 2
    )

    static let unavailable = PlannerEntry(
        date: .now, dayLabel: "TODAY", tasks: [],
        doneToday: 0, totalToday: 0, catchUp: 0, upcoming: 0,
        week: Array(repeating: .none, count: 7), todayIndex: 0,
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
    static func build(from days: [APIDay]) -> PlannerEntry {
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

        let rows: [TaskRow] = slots.map { s in
            let d = digest(task: s.task)
            return TaskRow(id: s.name, subject: s.subject, title: d.title, pages: d.pages, completed: s.completed)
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
            todayIndex: weekday
        )
    }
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

        if let days = handedOver,
           Date().timeIntervalSince1970 - handedOverAt < Self.handoverTTL {
            completion(.build(from: days), true)
            return
        }

        // Handover is old or missing — refetch. Whatever snapshot exists is
        // still the safety net if the network (or a Render cold start) fails.
        guard let url = URL(string: "https://planner-936q.onrender.com/api/plan") else {
            if let days = handedOver { completion(.build(from: days), false) }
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
                completion(.build(from: days), true)
            } else if let days = handedOver {
                completion(.build(from: days), false)
            } else if let cached = UserDefaults.standard.data(forKey: Self.cacheKey),
                      let days = try? JSONDecoder().decode([APIDay].self, from: cached) {
                completion(.build(from: days), false)
            } else {
                completion(.unavailable, false)
            }
        }.resume()
    }
}

// MARK: - Building blocks

struct HeaderRow: View {
    let entry: PlannerEntry
    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            // Mono eyebrow, like the app's section labels
            Text(entry.dayLabel)
                .font(.system(size: 8.5, weight: .medium, design: .monospaced))
                .tracking(1.5)
                .foregroundStyle(.white.opacity(0.5))
            Spacer()
            if entry.totalToday > 0 {
                Text("\(entry.doneToday)/\(entry.totalToday)")
                    .font(pixelFont(13))
                    .foregroundStyle(entry.doneToday == entry.totalToday ? primaryAccent : .white.opacity(0.9))
            }
        }
    }
}

struct TaskLine: View {
    let task: TaskRow
    var showPages = true

    var body: some View {
        HStack(spacing: 7) {
            Circle()
                .fill(subjectColor(task.subject).opacity(task.completed ? 0.35 : 0.95))
                .frame(width: 5, height: 5)
            Text(task.title)
                .font(.system(size: 11.5, weight: .medium))
                .foregroundStyle(.white.opacity(task.completed ? 0.35 : 0.88))
                .strikethrough(task.completed, color: .white.opacity(0.3))
                .lineLimit(1)
            Spacer(minLength: 4)
            if showPages, let pages = task.pages {
                Text(pages)
                    .font(pixelFont(9))
                    .foregroundStyle(.white.opacity(task.completed ? 0.3 : 0.7))
                    .padding(.horizontal, 6).padding(.vertical, 2)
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

    var body: some View {
        VStack(alignment: alignment, spacing: 2.5) {
            Text("\(value)")
                .font(pixelFont(21))
                .foregroundStyle(accent)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
            Text(label)
                .font(.system(size: 7, weight: .medium, design: .monospaced))
                .tracking(1)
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
            HStack(alignment: .top, spacing: 0) {
                StatBlock(value: entry.catchUp, label: "CATCH UP", accent: entry.catchUp > 0 ? catchUpAccent : .white.opacity(0.55))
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
                StatBlock(value: entry.catchUp, label: "CATCH UP", accent: entry.catchUp > 0 ? catchUpAccent : .white.opacity(0.55))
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
            default: SmallView(entry: entry)
            }
        }
        .containerBackground(for: .widget) { WashBackground() }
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

@main
struct PlannerWidgetBundle: WidgetBundle {
    var body: some Widget {
        PlannerWidget()
        PomodoroLiveActivity()
    }
}
