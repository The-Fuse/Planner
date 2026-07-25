import Foundation
import AVFoundation
import Capacitor

/// Plays the phase-change chimes natively. The web layer's WebAudio is the
/// wrong tool inside a WKWebView: its context is suspended after the app is
/// backgrounded and its output is muted by the ring/silent switch. An
/// AVAudioPlayer on a `.playback` session has neither problem.
@objc(ChimePlugin)
public class ChimePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ChimePlugin"
    public let jsName = "Chime"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "play", returnType: CAPPluginReturnPromise),
    ]

    private var player: AVAudioPlayer?

    @objc func play(_ call: CAPPluginCall) {
        let kind = call.getString("kind") ?? "focus"
        guard let url = Bundle.main.url(forResource: "chime-\(kind == "break" ? "break" : "focus")",
                                        withExtension: "caf") else {
            call.reject("chime sound missing from bundle")
            return
        }
        do {
            // .playback sounds through the silent switch (a chime the user set
            // up is intentional audio); .duckOthers dips any study music
            // instead of cutting it off.
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playback, options: [.mixWithOthers, .duckOthers])
            try session.setActive(true)
            let p = try AVAudioPlayer(contentsOf: url)
            p.volume = 1.0
            p.play()
            player = p
            // Let go of the session once the chime is done so ducked audio
            // comes back up.
            DispatchQueue.main.asyncAfter(deadline: .now() + p.duration + 0.1) { [weak self] in
                self?.player = nil
                try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
            }
            call.resolve()
        } catch {
            call.reject("chime failed: \(error)")
        }
    }
}
