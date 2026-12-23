import AppKit
import Darwin

// Per-user installation. Never request admin rights or write in Application Support.
private let fm = FileManager.default
private let appID = "id.ngertikode.chatloop.desktop"
private let source = Bundle.main.resourceURL!.appendingPathComponent("ChatLoop.app")
private let home = fm.homeDirectoryForCurrentUser
private let apps = home.appendingPathComponent("Applications", isDirectory: true)
private let target = apps.appendingPathComponent("ChatLoop.app", isDirectory: true)

struct InstallProblem: LocalizedError {
    var errorDescription: String?
    init(_ message: String) { errorDescription = message }
}

func checkDestination() throws {
    if !NSRunningApplication.runningApplications(withBundleIdentifier: appID).isEmpty {
        throw InstallProblem("Tutup ChatLoop dari bar menu, lalu coba lagi.")
    }
    if let attrs = try? fm.attributesOfItem(atPath: target.path) {
        guard attrs[.type] as? FileAttributeType == .typeDirectory,
              Bundle(url: target)?.bundleIdentifier == appID else {
            throw InstallProblem("Folder tujuan berisi aplikasi lain. Isinya tetap utuh.")
        }
    }
}

func runSystemTool(_ file: String, _ args: [String]) throws {
    let cmd = Process()
    cmd.executableURL = URL(fileURLWithPath: file)
    cmd.arguments = args
    try cmd.run()
    cmd.waitUntilExit()
    if cmd.terminationStatus != 0 { throw InstallProblem("Berkas aplikasi belum lengkap. Unduh ulang paket ChatLoop.") }
}

func install() throws {
    try checkDestination()
    try fm.createDirectory(at: apps, withIntermediateDirectories: true)
    let staging = apps.appendingPathComponent(".chatloop-" + UUID().uuidString, isDirectory: true)
    try fm.createDirectory(at: staging, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700])
    defer { try? fm.removeItem(at: staging) }
    let copied = staging.appendingPathComponent("ChatLoop.app", isDirectory: true)
    try fm.copyItem(at: source, to: copied)
    guard Bundle(url: copied)?.bundleIdentifier == appID else { throw InstallProblem("Paket ChatLoop tidak sesuai.") }
    try runSystemTool("/usr/bin/codesign", ["--verify", "--deep", "--strict", copied.path])
    try checkDestination()
    // Swap the complete bundle on the same volume. A failed copy leaves the old app intact.
    let flags = fm.fileExists(atPath: target.path) ? RENAME_SWAP : RENAME_EXCL
    if renamex_np(copied.path, target.path, UInt32(flags)) != 0 {
        throw InstallProblem("ChatLoop belum terpasang. Periksa ruang penyimpanan dan izin folder Aplikasi.")
    }
}

@main
struct Installer {
    @MainActor static func main() {
        let unattended = CommandLine.arguments.contains("--install-only")
        if !unattended {
            let app = NSApplication.shared
            app.setActivationPolicy(.regular)
            app.activate(ignoringOtherApps: true)
            let prompt = NSAlert()
            let existing = fm.fileExists(atPath: target.path)
            prompt.messageText = existing ? "Perbarui ChatLoop" : "Selamat datang di ChatLoop"
            prompt.informativeText = existing
                ? "Aplikasi akan diperbarui di folder Aplikasi Anda. Akun dan percakapan tetap tersimpan."
                : "ChatLoop akan menyiapkan aplikasi dan database di Mac Anda. Siapkan kode lisensi dari area member."
            prompt.addButton(withTitle: existing ? "Perbarui ChatLoop" : "Instal ChatLoop")
            prompt.addButton(withTitle: "Batal")
            guard prompt.runModal() == .alertFirstButtonReturn else { return }
        }
        do {
            try install()
            if !unattended {
                try runSystemTool("/usr/bin/open", [target.path])
            }
        } catch {
            let detail = (error as? InstallProblem)?.errorDescription ?? "Periksa ruang penyimpanan dan izin folder Aplikasi."
            if unattended {
                FileHandle.standardError.write(Data((detail + "\n").utf8))
            } else {
                let alert = NSAlert()
                alert.messageText = "ChatLoop belum dapat dibuka"
                alert.informativeText = detail
                alert.alertStyle = .warning
                alert.runModal()
            }
            exit(1)
        }
    }
}
