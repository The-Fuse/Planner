import Foundation
import AVFoundation
import Capacitor

/// Plays the phase-change chimes and the ambient focus bed natively. The web
/// layer's WebAudio is the wrong tool inside a WKWebView: its context is
/// suspended after the app is backgrounded and its output is muted by the
/// ring/silent switch. AVAudioPlayer on a `.playback` session has neither
/// problem, and (with the audio background mode) the ambient loop survives a
/// locked screen mid-focus.
@objc(ChimePlugin)
public class ChimePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ChimePlugin"
    public let jsName = "Chime"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "play", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startAmbient", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopAmbient", returnType: CAPPluginReturnPromise),
    ]

    private var chime: AVAudioPlayer?
    private var ambient: AVAudioPlayer?

    /// One shared session for both sounds. `.playback` sounds through the
    /// silent switch (audio the user asked for is intentional); mixing keeps
    /// any study music going, ducking dips it only while a chime rings.
    private func activateSession(duck: Bool) throws {
        let session = AVAudioSession.sharedInstance()
        var options: AVAudioSession.CategoryOptions = [.mixWithOthers]
        if duck { options.insert(.duckOthers) }
        try session.setCategory(.playback, options: options)
        try session.setActive(true)
    }

    /// Hand the session back once nothing is playing, so ducked audio comes
    /// back up; while the ambient bed still runs, just stop ducking.
    private func settleSession() {
        if chime == nil && ambient == nil {
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        } else if chime == nil {
            try? AVAudioSession.sharedInstance().setCategory(.playback, options: [.mixWithOthers])
        }
    }

    @objc func play(_ call: CAPPluginCall) {
        let kind = call.getString("kind") ?? "focus"
        guard let url = Bundle.main.url(forResource: "chime-\(kind == "break" ? "break" : "focus")",
                                        withExtension: "caf") else {
            call.reject("chime sound missing from bundle")
            return
        }
        do {
            try activateSession(duck: true)
            let p = try AVAudioPlayer(contentsOf: url)
            p.volume = 1.0
            p.play()
            chime = p
            DispatchQueue.main.asyncAfter(deadline: .now() + p.duration + 0.1) { [weak self] in
                self?.chime = nil
                self?.settleSession()
            }
            call.resolve()
        } catch {
            call.reject("chime failed: \(error)")
        }
    }

    @objc func startAmbient(_ call: CAPPluginCall) {
        // Already have a player? The system pauses it when the app is
        // backgrounded without the session active — just kick it again.
        if let existing = ambient {
            if !existing.isPlaying {
                try? activateSession(duck: chime != nil)
                existing.play()
            }
            call.resolve()
            return
        }
        guard let url = Bundle.main.url(forResource: "ambient-noise", withExtension: "caf") else {
            call.reject("ambient sound missing from bundle")
            return
        }
        do {
            try activateSession(duck: chime != nil)
            let p = try AVAudioPlayer(contentsOf: url)
            p.numberOfLoops = -1
            p.volume = 0.1
            p.play()
            ambient = p
            call.resolve()
        } catch {
            call.reject("ambient failed: \(error)")
        }
    }

    @objc func stopAmbient(_ call: CAPPluginCall) {
        ambient?.stop()
        ambient = nil
        settleSession()
        call.resolve()
    }
}
