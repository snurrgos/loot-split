/* LOOT SPLIT ON A MAC: a window around Loot Split's own page, as windows/program/LootSplit is on Windows. It has no special rights.
   Closing the window closes the program and its listener. While a split is open it asks first, and can go on without its window. */
import AppKit
import WebKit

let env = ProcessInfo.processInfo.environment
let PORT = Int(env["PORT"] ?? "") ?? 4500, PAGE = "http://127.0.0.1:\(PORT)/"
let PARTS = env["LOOT_SPLIT_PARTS"] ?? "/Library/Application Support/Loot Split"   // the program itself, where only an administrator can change it
let DATA = env["DATA"] ?? NSHomeDirectory() + "/LootSplit"

/// The program behind the window: loot-split.js on Node.js. It keeps the split.
enum Server {
    static let web: URLSession = { let c = URLSessionConfiguration.ephemeral; c.timeoutIntervalForRequest = 3; c.connectionProxyDictionary = [:]; return URLSession(configuration: c) }()

    static func status() async -> String? {
        guard let (d, _) = try? await web.data(from: URL(string: PAGE + "status")!), let s = String(data: d, encoding: .utf8), s.contains("\"app\":\"loot-split\"") else { return nil }
        return s
    }
    /// A split or a party page is open, so closing asks first.
    static func busy() async -> Bool { await status()?.contains("\"open\":true") ?? false }
    static func pause(_ ms: UInt64) async { try? await Task.sleep(nanoseconds: ms * 1_000_000) }

    static func start() async -> Bool {
        if await status() != nil { return true }
        let p = Process(); p.executableURL = URL(fileURLWithPath: PARTS + "/node")
        p.arguments = [PARTS + "/loot-split.js", "--no-window"] + CommandLine.arguments.dropFirst().filter { $0 == "--demo" }
        var e = env; e["LOOT_SPLIT_SHELL"] = Bundle.main.bundlePath
        for k in ["NODE_OPTIONS", "NODE_PATH", "NODE_EXTRA_CA_CERTS"] { e.removeValue(forKey: k) }   // nobody else's settings for Node.js count here
        p.environment = e; p.currentDirectoryURL = URL(fileURLWithPath: PARTS); p.standardInput = FileHandle.nullDevice; p.standardOutput = FileHandle.nullDevice; p.standardError = FileHandle.nullDevice
        do { try p.run() } catch { return false }
        for _ in 0..<60 { if await status() != nil { return true }; await pause(250) }
        return false
    }

    static func quit(_ why: String = "quit", by: String = "") async {
        guard await status() != nil else { return }
        let key = ((try? String(contentsOfFile: DATA + "/key.txt", encoding: .utf8)) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        var r = URLRequest(url: URL(string: PAGE + "quit")!); r.httpMethod = "POST"; r.httpBody = Data("{\"why\":\"\(why)\",\"by\":\"\(by)\"}".utf8)
        r.setValue("application/json", forHTTPHeaderField: "Content-Type"); r.setValue(key, forHTTPHeaderField: "X-Loot-Split-Key"); r.setValue("LootSplit for Mac", forHTTPHeaderField: "User-Agent")
        _ = try? await web.data(for: r)
        for _ in 0..<40 { if await status() == nil { return }; await pause(250) }
    }
}

@MainActor final class App: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate {
    var window: NSWindow!, view: WKWebView!, titles: NSKeyValueObservation?, watch: Timer?
    var ending = false, asking = false, ready = false, silent = 0

    func applicationDidFinishLaunching(_ n: Notification) {
        menu()
        let c = WKWebViewConfiguration(); c.mediaTypesRequiringUserActionForPlayback = []   // so "your turn" is heard before the first press too
        view = WKWebView(frame: .zero, configuration: c); view.navigationDelegate = self; view.uiDelegate = self; view.allowsLinkPreview = false; view.underPageBackgroundColor = NSColor(red: 0.07, green: 0.06, blue: 0.05, alpha: 1)
        let room = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1280, height: 932)   // a small screen, such as a MacBook Air's
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: min(1280, room.width), height: min(900, room.height - 32)), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "Loot Split"; window.contentView = view; window.contentMinSize = NSSize(width: 420, height: 500); window.isReleasedWhenClosed = false; window.delegate = self; window.tabbingMode = .disallowed; window.appearance = NSAppearance(named: .darkAqua)
        window.center(); window.setFrameAutosaveName("Loot Split"); window.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps: true)
        titles = view.observe(\.title) { [weak self] v, _ in Task { @MainActor in self?.titled(v.title ?? "") } }
        Task { await begin() }
    }

    func begin() async {
        guard await Server.start() else {
            tell("Loot Split could not start", "Another program may use the same port (\(PORT)), or a part of it is missing. Then install Loot Split again.\n\nWhat happened is in log.txt, in the folder LootSplit in your home folder."); finish(); return
        }
        load(); ready = true
        watch = Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { [weak self] _ in Task { @MainActor in await self?.look() } }
    }
    func load() { view.load(URLRequest(url: URL(string: PAGE)!)) }
    func look() async { silent = await Server.status() != nil ? 0 : silent + 1; if silent >= 8 && !window.isVisible && !ending { finish() } }

    /// Quit in the menu of the page: the program behind it is gone, so no window stays that says so. The words are OVER in app/pages/app.js
    func titled(_ t: String) { if !t.isEmpty { window.title = t }; if t == "Loot Split is closed" || t == "Loot Split is uninstalled" { finish() } }

    // MARK: opening and closing
    func open() async {
        if ready && silent > 0, await Server.status() == nil { _ = await Server.start(); silent = 0; load() }
        window.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps: true)
    }
    func applicationShouldHandleReopen(_ a: NSApplication, hasVisibleWindows v: Bool) -> Bool { if !ending { Task { await open() } }; return false }
    func windowShouldClose(_ w: NSWindow) -> Bool { if ending { return true }; Task { await askToClose(true) }; return false }
    func applicationShouldTerminate(_ a: NSApplication) -> NSApplication.TerminateReply {
        if ending { return .terminateNow }
        if NSAppleEventManager.shared().currentAppleEvent?.attributeDescriptor(forKeyword: AEKeyword(kAEQuitReason)) != nil {   // logging out or shutting down: never in the way. The split is kept
            ending = true; Task { await Server.quit(); a.reply(toApplicationShouldTerminate: true) }; return .terminateLater
        }
        Task { await askToClose(false) }; return .terminateCancel
    }
    func applicationSupportsSecureRestorableState(_ a: NSApplication) -> Bool { true }

    /// Nothing open: it closes, and the program with it. Something open: asked first. The split is kept either way.
    func askToClose(_ canStay: Bool) async {
        if asking || ending { return }; asking = true; defer { asking = false }
        if await Server.busy() {
            let a = NSAlert(); a.messageText = "Close Loot Split?"; a.informativeText = "A split or your party page is still open.\n\nYour split is saved either way. If you close Loot Split, it stops hearing the game, and the party page closes."
            a.addButton(withTitle: "Close Loot Split"); if canStay { a.addButton(withTitle: "Keep it running without its window") }; a.addButton(withTitle: "Go back").keyEquivalent = "\u{1b}"
            window.makeKeyAndOrderFront(nil); let said = await a.beginSheetModal(for: window)
            if canStay && said == .alertSecondButtonReturn { window.orderOut(nil); return }   // the icon in the Dock brings it back
            if said != .alertFirstButtonReturn { return }
        }
        ending = true; window.orderOut(nil); await Server.quit(by: canStay ? "window" : "menu"); finish()   // canStay: the red button. For the log
    }
    func finish() { ending = true; watch?.invalidate(); NSApp.terminate(nil) }
    func tell(_ a: String, _ b: String) { let x = NSAlert(); x.messageText = a; x.informativeText = b; x.runModal() }

    // MARK: this window shows Loot Split and nothing else. Links go to the normal browser
    func own(_ u: URL?) -> Bool { u?.absoluteString.hasPrefix(PAGE) ?? false }
    func outside(_ u: URL?) { if let u, u.scheme == "https" || own(u) { NSWorkspace.shared.open(u) } }
    func webView(_ v: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler done: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        if a.targetFrame == nil { return done(.allow) }   // a new window: asked below
        if own(a.request.url) && !a.shouldPerformDownload { return done(.allow) }; done(.cancel); outside(a.request.url)
    }
    func webView(_ v: WKWebView, decidePolicyFor r: WKNavigationResponse, decisionHandler done: @escaping @MainActor (WKNavigationResponsePolicy) -> Void) { done(r.canShowMIMEType ? .allow : .cancel) }
    func webView(_ v: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures f: WKWindowFeatures) -> WKWebView? { outside(a.request.url); return nil }
    func webView(_ v: WKWebView, requestMediaCapturePermissionFor o: WKSecurityOrigin, initiatedByFrame f: WKFrameInfo, type t: WKMediaCaptureType, decisionHandler done: @escaping @MainActor (WKPermissionDecision) -> Void) { done(.deny) }
    func webViewWebContentProcessDidTerminate(_ v: WKWebView) { load() }

    // MARK: the menu at the top of the screen
    func menu() {
        let bar = NSMenu()
        func add(_ title: String, _ items: [(String, Selector?, String)]) -> NSMenu {
            let m = NSMenu(title: title); for (t, s, k) in items { m.addItem(t == "-" ? .separator() : NSMenuItem(title: t, action: s, keyEquivalent: k)) }
            let i = NSMenuItem(); i.submenu = m; bar.addItem(i); return m
        }
        _ = add("Loot Split", [("About Loot Split", #selector(about), ""), ("-", nil, ""), ("Uninstall Loot Split…", #selector(uninstall), ""), ("-", nil, ""), ("Hide Loot Split", #selector(NSApplication.hide(_:)), "h"), ("Quit Loot Split", #selector(NSApplication.terminate(_:)), "q")])
        _ = add("Edit", [("Undo", Selector(("undo:")), "z"), ("Redo", Selector(("redo:")), "Z"), ("-", nil, ""), ("Cut", #selector(NSText.cut(_:)), "x"), ("Copy", #selector(NSText.copy(_:)), "c"), ("Paste", #selector(NSText.paste(_:)), "v"), ("Select All", #selector(NSText.selectAll(_:)), "a")])
        NSApp.windowsMenu = add("Window", [("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"), ("Zoom", #selector(NSWindow.performZoom(_:)), ""), ("Close", #selector(NSWindow.performClose(_:)), "w")])
        NSApp.mainMenu = bar
    }

    @objc func about() {
        let words = (try? String(contentsOfFile: PARTS + "/notice.txt", encoding: .utf8))?.components(separatedBy: "\n\n").prefix(2).joined(separator: "\n\n") ?? ""
        NSApp.orderFrontStandardAboutPanel(options: [.version: "", .credits: NSAttributedString(string: words, attributes: [.font: NSFont.systemFont(ofSize: 11), .foregroundColor: NSColor.labelColor])])
    }

    // MARK: uninstall. The script lies where only an administrator can change it, and macOS asks for the password
    @objc func uninstall() {
        if asking || ending { return }; asking = true
        Task {
            defer { asking = false }
            let a = NSAlert(); a.messageText = "Uninstall Loot Split?"; a.informativeText = "Your Mac asks for your password, because the part that hears the game goes too."
            let box = NSButton(checkboxWithTitle: "Also delete my saved splits and settings", target: nil, action: nil); a.accessoryView = box
            a.addButton(withTitle: "Uninstall"); a.addButton(withTitle: "Go back").keyEquivalent = "\u{1b}"
            window.makeKeyAndOrderFront(nil); guard await a.beginSheetModal(for: window) == .alertFirstButtonReturn else { return }
            guard FileManager.default.fileExists(atPath: PARTS + "/uninstall.sh") else { tell("Nothing to uninstall", "Loot Split was not put here by its installer."); return }
            var e: NSDictionary?; NSAppleScript(source: "do shell script quoted form of \"\(PARTS)/uninstall.sh\" with administrator privileges")?.executeAndReturnError(&e)
            if let e { if e[NSAppleScript.errorNumber] as? Int != -128 { tell("Loot Split is still installed", e[NSAppleScript.errorMessage] as? String ?? "It could not be removed.") }; return }
            ending = true; await Server.quit("removed"); let f = FileManager.default
            if box.state == .on { for n in ["settings", "split", "history", "key", "items", "restart", "log", "log-before"] { for x in ["json", "txt"] { try? f.removeItem(atPath: DATA + "/\(n).\(x)") } }; rmdir(DATA) }
            let lib = NSHomeDirectory() + "/Library/", id = Bundle.main.bundleIdentifier ?? "io.github.snurrgos.lootsplit"
            for p in ["WebKit/", "Caches/", "HTTPStorages/"] { try? f.removeItem(atPath: lib + p + id) }; UserDefaults.standard.removePersistentDomain(forName: id)
            finish()
        }
    }
}

MainActor.assumeIsolated {
    let app = NSApplication.shared, delegate = App()
    app.setActivationPolicy(.regular); app.delegate = delegate; withExtendedLifetime(delegate) { app.run() }
}
