# Changelog

## 0.2.7

- Add a persistent hidden-character toggle after Find and Replace, with visible spaces, tabs and paragraph markers in the text and RichText editors.

## 0.2.6

- Keep Mermaid node identity and source labels synchronized while editing RichText, including empty labels, so the final node stays editable and changes survive mode switches.
- Move the connection helper beside the lower-right edge of a node to avoid extending the flowchart scroll area; change the default transparency to 20%.
- Add a configurable startup view for RichText files: source, split, RichText or last used.

## 0.2.5

- Move the Mermaid connection helper to the lower right edge of its node, shrink it and prevent it from receiving editable text.
- Add a persistent arrow transparency setting, defaulting to 80%.
- Match multiline Find and Replace fields to the other inputs, including their focus outline.

## 0.2.4

- Add persistent editor text zoom with Ctrl+Plus, Ctrl+Minus and Ctrl+mouse wheel.
- Print plain text as a full page and print only the RichText view from split mode.
- Add an optional single-instance mode that routes files opened by later launches into tabs in the running window.
- Confirm Mermaid block deletion when it would remove connected nodes; add RichText node focus, connection creation and connection removal controls.
- Keep blank paragraphs around Mermaid diagrams and preserve empty Markdown tables when switching editor modes.
- Persist the Find and Replace "all open files" setting and move the inline-code toolbar button next to code blocks.
- Improve RichText table arrow-key navigation.

## 0.2.3

- Turn off code formatting for the current line while preserving the rest of the code block, and insert RichText code newlines on the first Enter.
- Keep RichText table row and column changes as valid Markdown tables with a header and separator row.
- Escape Markdown punctuation in the selection and explain the Escape character action in its tooltip.

## 0.2.2

- Keep Mermaid code fences valid while adding flowchart blocks and place new diagrams at the active cursor.
- Add cross-file Find and Replace, keyboard mode switching and wider search fields.
- Keep RichText tables roomy and show the active cell; toggle code, quotes, lists and task lists off from the current block.
- Preserve edited RichText code blocks and remove decorative borders from headings.
- Update Open, Print and Close toolbar icons.

## 0.2.1

- Create a Mermaid flowchart with its first node when Add Block is used outside an existing diagram.
- Show visual previews for flowchart node types and add database, subroutine, ellipse, parallelogram and trapezoid shapes.

## 0.2.0

- Add offline syntax highlighting for source, configuration and script files.
- Keep source, split and rich-text modes available for Markdown, HTML and RTF files.
- Add basic, regex and multiline modes to Find and Replace.
- Wrap toolbars when the window is too narrow and make New, Settings and table controls icon-only.
- Add a configurable maximum width for file tabs.

## 0.1.6

- Focus the editor after opening or switching files, and exit after closing the final file.
- Rebuild the toolbar with text, document, mode, table and flowchart controls.
- Preserve the cursor when changing the current line's Markdown style or inserting HTML.
- Add table row and column actions and Mermaid node type, predecessor, successor and delete actions.
- Keep Mermaid diagram colors in sync with light, dark and system themes.

## 0.1.5

- Render fenced Mermaid flowcharts in rich-text previews and keep their Markdown source intact.
- Match flowchart colors to light, dark and system themes.
- Serve large bundled editor resources locally.

## 0.1.4

- Add Linux desktop support using WebKitGTK and GTK.
- Register Markdown file associations through a Linux desktop entry.
- Publish source, Windows and Linux ZIPs with checksums through GitHub Releases.

## 0.1.3

- Synchronize scrolling in both directions in split mode using Markdown block positions.
- Account for wrapped source lines and differing rendered block heights.
- Always name the release executable `MDedit.exe`.

## 0.1.2

- Add the desktop Markdown editor with source, split and rich-text modes.
- Add formatting, configurable shortcuts, multiple tabs, themes and translations.
- Add Windows file association registration, window state restoration and save prompts.
- Add the application icon and About dialog.
