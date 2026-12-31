# MDedit

An open-source desktop Markdown editor for Windows and Linux, built with Rust, Tao and Wry. The interface uses WebView2 on Windows and WebKitGTK on Linux.

## Downloads

The [Releases page](https://github.com/pavelvraj/mdedit/releases) contains a complete source ZIP and separate Windows and Linux x86-64 application ZIPs. Each application ZIP includes license notices and runtime instructions. Verify downloads using `SHA256SUMS.txt`.

## Features

- Source, split and rich-text editing with a shared formatting toolbar.
- Headings, emphasis, links, images, lists, quotations, code, thematic breaks, line breaks and HTML. Tables, task lists and strikethrough are also supported.
- Mermaid flowcharts render in the rich-text preview in all editor modes. Their source remains as a Markdown fenced block.
- Syntax highlighting for source, configuration and script files, including Rust, JavaScript, Python, PowerShell, shell, JSON, YAML, TOML and INI.
- Rich and split modes for Markdown, HTML and RTF documents. Other files stay in the source editor.
- Multiple tabs, find and replace, undo and redo, configurable shortcuts and save prompts.
- Basic, regular-expression and multiline find-and-replace modes. Tab labels can be limited to a configurable maximum width.
- System, light and dark themes. Czech and English JSON translations.
- Per-user Markdown file association registration in Settings on Windows and Linux.
- Window position, size, mode and preferences are saved in the user configuration directory. Reopening files is optional and disabled by default.
- About dialog with version, credits, license and source link.

Rich-text edits retain the document format for Markdown, HTML and RTF. Unchanged Markdown blocks are retained where possible. Complex HTML and RTF structures may be normalized during rich editing. Source mode preserves the original syntax.

## Build on Windows

Install Rust with the MSVC toolchain, Visual Studio C++ Build Tools, and Microsoft Edge WebView2 Runtime. PowerShell builds use `C:\Temp\MDedit-Build` by default, keeping generated files outside OneDrive.

```powershell
.\build.ps1
.\build.ps1 -Release
```

The first command runs tests. The release command increments the patch version, builds `MDedit.exe` and writes its SHA-256 checksum under the build root's `artifacts` directory. Use `.uild.ps1 -Release -Version 0.2.0` to choose a specific release number. Copy the executable to a permanent location before registering file associations. Windows requires the user to select the default application in Default apps.

## Build on Linux

On Ubuntu 24.04, install Rust, `libgtk-3-dev` and `libwebkit2gtk-4.1-dev`. Build outside the source tree when it is synchronized by a cloud service.

```bash
sudo apt install build-essential pkg-config libgtk-3-dev libwebkit2gtk-4.1-dev
CARGO_TARGET_DIR=/tmp/mdedit-build cargo test --locked
CARGO_TARGET_DIR=/tmp/mdedit-build cargo build --release --locked
```

The executable is `/tmp/mdedit-build/release/mdedit`. Register it in Settings after moving it to a permanent location. Linux registration creates a per-user desktop entry and icon. Select MDedit in the desktop environment's default application settings.

## Publishing

The release workflow runs on a version tag such as `v0.2.0`. Its version must match `Cargo.toml`. It builds and tests both platforms, archives the tagged source and publishes all ZIPs and checksums to GitHub Releases after both builds succeed. The Windows application in the ZIP is always named `MDedit.exe`.

## Usage

Open files with the Open button or pass paths to `mdedit.exe`. Escape closes the application after prompting for each modified tab. The default save choice is focused. Shortcut assignments can be changed in Settings.

Additional translations can be placed as `<language-code>.json` in the `languages` directory beside the executable or in `%APPDATA%\MDedit\languages`. Use `ui/en.json` as the template. Missing keys fall back to English.

## Credits and license

Created for Pavel Vraj. MDedit is distributed under the MIT license. Bundled JavaScript libraries and their licenses are in `ui/vendor`. Rust dependencies are listed in `Cargo.lock`.

The Markdown renderer is markdown-it. Turndown and its GFM plugin convert rich text to Markdown. DOMPurify sanitizes rendered HTML. Highlight.js provides offline source syntax highlighting.
