# MDedit

An open-source desktop Markdown editor for Windows, built with Rust, Tao and Wry. The interface uses the locally installed WebView2 runtime and works offline.

## Features

- Source, split and rich-text editing with a shared formatting toolbar.
- Headings, emphasis, links, images, lists, quotations, code, thematic breaks, line breaks and HTML. Tables, task lists and strikethrough are also supported.
- Multiple tabs, find and replace, undo and redo, configurable shortcuts and save prompts.
- System, light and dark themes. Czech and English JSON translations.
- Per-user Windows Markdown association registration in Settings.
- Window position, size, mode and preferences are saved in the user configuration directory. Reopening files is optional and disabled by default.
- About dialog with version, credits, license and source link.

Rich-text edits are converted back to Markdown. Unchanged top-level blocks are retained where possible. Complex HTML and Markdown extensions may be normalized during rich editing. Source mode preserves the original syntax.

## Build on Windows

Install Rust with the MSVC toolchain, Visual Studio C++ Build Tools, and Microsoft Edge WebView2 Runtime. PowerShell builds use `C:\Temp\MDedit-Build` by default, keeping generated files outside OneDrive.

```powershell
.\build.ps1
.\build.ps1 -Release
```

The first command runs tests. The release command increments the patch version, builds the executable and writes its SHA-256 checksum under the build root's `artifacts` directory. Copy the executable to a permanent location before registering file associations. Windows requires the user to select the default application in Default apps.

## Usage

Open files with the Open button or pass paths to `mdedit.exe`. Escape closes the application after prompting for each modified tab. The default save choice is focused. Shortcut assignments can be changed in Settings.

Additional translations can be placed as `<language-code>.json` in the `languages` directory beside the executable or in `%APPDATA%\MDedit\languages`. Use `ui/en.json` as the template. Missing keys fall back to English.

## Credits and license

Created for Pavel Vraj. MDedit is distributed under the MIT license. Bundled JavaScript libraries and their licenses are in `ui/vendor`. Rust dependencies are listed in `Cargo.lock`.

The Markdown renderer is markdown-it. Turndown and its GFM plugin convert rich text to Markdown. DOMPurify sanitizes rendered HTML.
