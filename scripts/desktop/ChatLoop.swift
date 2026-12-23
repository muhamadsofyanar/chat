import AppKit

@main
@MainActor
final class ChatLoop: NSObject, NSApplicationDelegate {
    private let child = Process()
    private let lifetime = Pipe()
    private var item: NSStatusItem?
    private var quitting = false

    static func main() {
        let app = NSApplication.shared
        let controller = ChatLoop()
        app.delegate = controller
        app.setActivationPolicy(.regular)
        withExtendedLifetime(controller) { app.run() }
    }

    private func actions() -> NSMenu {
        let menu = NSMenu(title: "ChatLoop")
        menu.addItem(withTitle: "Buka ChatLoop", action: #selector(openChat), keyEquivalent: "o").target = self
        menu.addItem(withTitle: "Pengaturan dan bantuan", action: #selector(settings), keyEquivalent: ",").target = self
        menu.addItem(.separator())
        menu.addItem(withTitle: "Tutup ChatLoop", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        return menu
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        let bar = NSMenu()
        let appMenu = NSMenuItem()
        bar.addItem(appMenu)
        appMenu.submenu = actions()
        NSApp.mainMenu = bar
        item = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        item?.button?.image = NSImage(systemSymbolName: "bubble.left.and.bubble.right.fill", accessibilityDescription: "ChatLoop")
        item?.button?.toolTip = "ChatLoop"
        item?.menu = actions()
        child.executableURL = Bundle.main.resourceURL!.appendingPathComponent("chatloop-launcher")
        child.standardInput = lifetime
        var environment = ProcessInfo.processInfo.environment
        environment["CHATLOOP_DESKTOP_PARENT"] = "1"
        child.environment = environment
        child.terminationHandler = { process in
            let code = process.terminationStatus
            DispatchQueue.main.async { [weak self] in self?.finished(code) }
        }
        do { try child.run() } catch { finished(1) }
    }

    private func finished(_ status: Int32) {
        if quitting {
            NSApp.reply(toApplicationShouldTerminate: true)
            return
        }
        if status != 0 {
            let alert = NSAlert()
            alert.messageText = "ChatLoop belum bisa dibuka"
            alert.informativeText = "Periksa izin folder data dan pastikan port 13330 tersedia."
            alert.runModal()
        }
        NSApp.terminate(nil)
    }

    @objc func openChat() { NSWorkspace.shared.open(URL(string: "http://127.0.0.1:13330/open")!) }
    @objc func settings() { NSWorkspace.shared.open(URL(string: "http://127.0.0.1:13330/")!) }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if child.isRunning && !quitting { openChat() }
        return false
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        if !child.isRunning { return .terminateNow }
        if !quitting {
            quitting = true
            item?.button?.isEnabled = false
            try? lifetime.fileHandleForWriting.close()
        }
        return .terminateLater
    }
}
