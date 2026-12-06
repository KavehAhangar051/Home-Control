import AVFoundation
import Capacitor
import Speech
import UIKit

@objc(IOSSpeechRecognitionPlugin)
public class IOSSpeechRecognitionPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "IOSSpeechRecognitionPlugin"
    public let jsName = "IOSSpeechRecognition"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "checkVoicePermissions", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestVoicePermissions", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openAppSettings", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "isSpeechRecognitionAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startSpeechRecognition", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopSpeechRecognition", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancelSpeechRecognition", returnType: CAPPluginReturnPromise)
    ]

    private let audioEngine = AVAudioEngine()
    private var speechRecognizer: SFSpeechRecognizer?
    private var recognitionRequest: SFSpeechAudioBufferRecognitionRequest?
    private var recognitionTask: SFSpeechRecognitionTask?
    private var activeSessionId: Int?
    private var generation = 0
    private var lastFinalTranscript = ""
    private var pendingStartCall: CAPPluginCall?
    private var pendingStopCall: CAPPluginCall?
    private var inputTapInstalled = false

    @objc public func checkVoicePermissions(_ call: CAPPluginCall) {
        call.resolve([
            "microphone": microphonePermissionStatus(),
            "speechRecognition": speechRecognitionPermissionStatus()
        ])
    }

    @objc public func requestVoicePermissions(_ call: CAPPluginCall) {
        requestSpeechAuthorization { [weak self] _ in
            DispatchQueue.main.async {
                guard let self else { return }
                self.requestMicrophonePermission { _ in
                    DispatchQueue.main.async {
                        call.resolve([
                            "microphone": self.microphonePermissionStatus(),
                            "speechRecognition": self.speechRecognitionPermissionStatus()
                        ])
                    }
                }
            }
        }
    }

    @objc public func openAppSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let settingsURL = URL(string: UIApplication.openSettingsURLString) else {
                call.resolve(["opened": false])
                return
            }

            UIApplication.shared.open(settingsURL, options: [:]) { opened in
                DispatchQueue.main.async {
                    call.resolve(["opened": opened])
                }
            }
        }
    }

    @objc public func isSpeechRecognitionAvailable(_ call: CAPPluginCall) {
        let language = call.getString("language") ?? "fa-IR"
        let locale = makeSpeechLocale(language: language)
        call.resolve(["available": locale != nil])
    }

    @objc public func startSpeechRecognition(_ call: CAPPluginCall) {
        let requestedSessionId = call.getInt("sessionId") ?? 0
        guard requestedSessionId > 0 else {
            call.reject("شناسه نشست تشخیص گفتار معتبر نیست.")
            return
        }

        let language = call.getString("language") ?? "fa-IR"
        guard let locale = makeSpeechLocale(language: language) else {
            call.reject("تشخیص گفتار فارسی توسط سرویس iOS این دستگاه پشتیبانی نمی‌شود.")
            return
        }

        cancelActiveRecognition()
        generation += 1
        let currentGeneration = generation
        activeSessionId = requestedSessionId
        lastFinalTranscript = ""
        pendingStartCall = call

        requestSpeechAuthorization { [weak self] speechAuthorized in
            DispatchQueue.main.async {
                guard let self, self.isCurrentSession(requestedSessionId, generation: currentGeneration) else {
                    return
                }

                guard speechAuthorized else {
                    self.rejectStart("مجوز تشخیص گفتار داده نشده است.")
                    return
                }

                self.requestMicrophonePermission { microphoneAuthorized in
                    DispatchQueue.main.async {
                        guard self.isCurrentSession(requestedSessionId, generation: currentGeneration) else {
                            return
                        }

                        guard microphoneAuthorized else {
                            self.rejectStart("دسترسی به میکروفون داده نشده است.")
                            return
                        }

                        guard let recognizer = SFSpeechRecognizer(locale: locale) else {
                            self.rejectStart("ساخت سرویس تشخیص گفتار iOS ناموفق بود.")
                            return
                        }

                        self.speechRecognizer = recognizer
                        self.beginRecognition(
                            call: call,
                            recognizer: recognizer,
                            sessionId: requestedSessionId,
                            generation: currentGeneration
                        )
                    }
                }
            }
        }
    }

    @objc public func stopSpeechRecognition(_ call: CAPPluginCall) {
        guard activeSessionId != nil else {
            call.resolve(["transcript": lastFinalTranscript])
            return
        }

        guard pendingStopCall == nil else {
            call.reject("درخواست توقف ضبط صدا از قبل در حال اجرا است.")
            return
        }

        pendingStopCall = call
        recognitionRequest?.endAudio()
        audioEngine.stop()
        removeInputTap()
        recognitionTask?.finish()
    }

    @objc public func cancelSpeechRecognition(_ call: CAPPluginCall) {
        cancelActiveRecognition()
        call.resolve(["cancelled": true])
    }

    private func makeSpeechLocale(language: String) -> Locale? {
        let requestedIdentifier = language.replacingOccurrences(of: "_", with: "-").lowercased()
        let supportedLocales = SFSpeechRecognizer.supportedLocales()
        let exactLocale = supportedLocales.first {
            $0.identifier.replacingOccurrences(of: "_", with: "-").lowercased() == requestedIdentifier
        }
        let persianFallback = supportedLocales.first {
            $0.identifier.lowercased().hasPrefix("fa")
        }

        return exactLocale ?? persianFallback
    }

    private func microphonePermissionStatus() -> String {
        if #available(iOS 17.0, *) {
            switch AVAudioApplication.shared.recordPermission {
            case .granted: return "granted"
            case .denied: return "denied"
            case .undetermined: return "prompt"
            @unknown default: return "unsupported"
            }
        }

        switch AVAudioSession.sharedInstance().recordPermission {
        case .granted: return "granted"
        case .denied: return "denied"
        case .undetermined: return "prompt"
        @unknown default: return "unsupported"
        }
    }

    private func speechRecognitionPermissionStatus() -> String {
        switch SFSpeechRecognizer.authorizationStatus() {
        case .authorized: return "granted"
        case .notDetermined: return "prompt"
        case .denied, .restricted: return "denied"
        @unknown default: return "unsupported"
        }
    }

    private func requestSpeechAuthorization(completion: @escaping (Bool) -> Void) {
        switch SFSpeechRecognizer.authorizationStatus() {
        case .authorized:
            completion(true)
        case .notDetermined:
            SFSpeechRecognizer.requestAuthorization { status in
                completion(status == .authorized)
            }
        case .denied, .restricted:
            completion(false)
        @unknown default:
            completion(false)
        }
    }

    private func requestMicrophonePermission(completion: @escaping (Bool) -> Void) {
        if #available(iOS 17.0, *) {
            AVAudioApplication.requestRecordPermission(completionHandler: completion)
            return
        }

        let audioSession = AVAudioSession.sharedInstance()
        switch audioSession.recordPermission {
        case .granted:
            completion(true)
        case .denied:
            completion(false)
        case .undetermined:
            audioSession.requestRecordPermission(completion)
        @unknown default:
            completion(false)
        }
    }

    private func beginRecognition(
        call: CAPPluginCall,
        recognizer: SFSpeechRecognizer,
        sessionId: Int,
        generation currentGeneration: Int
    ) {
        guard recognizer.isAvailable else {
            rejectStart("سرویس تشخیص گفتار iOS در حال حاضر در دسترس نیست.")
            return
        }

        let audioSession = AVAudioSession.sharedInstance()
        let request = SFSpeechAudioBufferRecognitionRequest()
        request.shouldReportPartialResults = true
        request.taskHint = .search
        request.contextualStrings = call.getArray("contextualPhrases", String.self) ?? []
        request.requiresOnDeviceRecognition = recognizer.supportsOnDeviceRecognition

        do {
            try audioSession.setCategory(.record, mode: .measurement, options: [.duckOthers])
            try audioSession.setActive(true, options: .notifyOthersOnDeactivation)

            let inputNode = audioEngine.inputNode
            let inputFormat = inputNode.outputFormat(forBus: 0)
            guard inputFormat.channelCount > 0, inputFormat.sampleRate > 0 else {
                rejectStart("ورودی میکروفون iOS در دسترس نیست.")
                return
            }

            inputNode.installTap(onBus: 0, bufferSize: 1024, format: inputFormat) { buffer, _ in
                request.append(buffer)
            }
            inputTapInstalled = true
            recognitionRequest = request

            recognitionTask = recognizer.recognitionTask(with: request) { [weak self] result, error in
                DispatchQueue.main.async {
                    guard let self, self.isCurrentSession(sessionId, generation: currentGeneration) else {
                        return
                    }

                    if let result {
                        let transcript = result.bestTranscription.formattedString.trimmingCharacters(in: .whitespacesAndNewlines)

                        if result.isFinal {
                            self.lastFinalTranscript = transcript
                            if !transcript.isEmpty {
                                self.notifyTranscript(
                                    "speechRecognitionResult",
                                    transcript: transcript,
                                    sessionId: sessionId
                                )
                            }
                            self.finishRecognition(transcript: transcript)
                            return
                        }

                        if !transcript.isEmpty {
                            self.notifyTranscript(
                                "speechRecognitionPartialResult",
                                transcript: transcript,
                                sessionId: sessionId
                            )
                        }
                    }

                    if error != nil {
                        self.failRecognition("تشخیص فرمان صوتی در iOS ناموفق بود. دوباره تلاش کنید.", sessionId: sessionId)
                    }
                }
            }

            audioEngine.prepare()
            try audioEngine.start()

            pendingStartCall = nil
            call.resolve(["started": true, "sessionId": sessionId])
        } catch {
            rejectStart("شروع ضبط صدا در iOS ناموفق بود.")
        }
    }

    private func notifyTranscript(_ eventName: String, transcript: String, sessionId: Int) {
        notifyListeners(eventName, data: [
            "transcript": transcript,
            "sessionId": sessionId
        ])
    }

    private func finishRecognition(transcript: String) {
        cleanupAudio()
        activeSessionId = nil
        speechRecognizer = nil
        lastFinalTranscript = transcript
        pendingStopCall?.resolve(["transcript": transcript])
        pendingStopCall = nil
    }

    private func failRecognition(_ message: String, sessionId: Int) {
        notifyListeners("speechRecognitionError", data: [
            "code": 1,
            "error": message.isEmpty ? "تشخیص فرمان صوتی ناموفق بود." : message,
            "sessionId": sessionId
        ])
        pendingStopCall?.reject(message)
        pendingStopCall = nil
        recognitionTask?.cancel()
        generation += 1
        activeSessionId = nil
        speechRecognizer = nil
        cleanupAudio()
    }

    private func rejectStart(_ message: String) {
        recognitionTask?.cancel()
        cleanupAudio()
        activeSessionId = nil
        speechRecognizer = nil
        let call = pendingStartCall
        pendingStartCall = nil
        call?.reject(message)
    }

    private func isCurrentSession(_ sessionId: Int, generation currentGeneration: Int) -> Bool {
        activeSessionId == sessionId && generation == currentGeneration
    }

    private func cancelActiveRecognition() {
        generation += 1
        activeSessionId = nil

        let startCall = pendingStartCall
        pendingStartCall = nil
        startCall?.reject("شروع تشخیص گفتار لغو شد.")

        let stopCall = pendingStopCall
        pendingStopCall = nil
        stopCall?.reject("توقف تشخیص گفتار لغو شد.")

        recognitionTask?.cancel()
        recognitionTask = nil
        speechRecognizer = nil
        lastFinalTranscript = ""
        cleanupAudio()
    }

    private func cleanupAudio() {
        if audioEngine.isRunning {
            audioEngine.stop()
        }

        removeInputTap()
        audioEngine.reset()
        recognitionRequest?.endAudio()
        recognitionRequest = nil
        recognitionTask = nil

        try? AVAudioSession.sharedInstance().setActive(
            false,
            options: .notifyOthersOnDeactivation
        )
    }

    private func removeInputTap() {
        guard inputTapInstalled else {
            return
        }

        audioEngine.inputNode.removeTap(onBus: 0)
        inputTapInstalled = false
    }

    deinit {
        recognitionTask?.cancel()
        if audioEngine.isRunning {
            audioEngine.stop()
        }
        if inputTapInstalled {
            audioEngine.inputNode.removeTap(onBus: 0)
        }
    }
}