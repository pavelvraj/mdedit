#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]

use fs2::FileExt;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::BTreeMap,
    fs,
    io::{Read, Seek, SeekFrom, Write},
    net::{Shutdown, TcpListener, TcpStream},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
    thread,
    time::Duration,
};
use tao::{
    dpi::{LogicalSize, PhysicalPosition, PhysicalSize},
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoopBuilder, EventLoopProxy},
    window::WindowBuilder,
};
use wry::WebViewBuilder;

const VERSION: &str = env!("CARGO_PKG_VERSION");

#[derive(Clone, Serialize, Deserialize)]
#[serde(default)]
struct State {
    x: Option<i32>,
    y: Option<i32>,
    width: u32,
    height: u32,
    preferences: Value,
    paths: Vec<String>,
}

impl Default for State {
    fn default() -> Self {
        Self {
            x: None,
            y: None,
            width: 1100,
            height: 760,
            preferences: json!({}),
            paths: vec![],
        }
    }
}

fn config_dir() -> PathBuf {
    #[cfg(target_os = "linux")]
    if let Some(path) = std::env::var_os("XDG_CONFIG_HOME").filter(|p| !p.is_empty()) {
        return PathBuf::from(path).join("MDedit");
    }
    std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(|p| PathBuf::from(p).join(".config")))
        .unwrap_or_else(std::env::temp_dir)
        .join("MDedit")
}

fn load_state() -> State {
    fs::read(config_dir().join("state.json"))
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default()
}

fn save_state(state: &State) -> Result<(), String> {
    fs::create_dir_all(config_dir()).map_err(|e| e.to_string())?;
    let bytes = serde_json::to_vec_pretty(state).map_err(|e| e.to_string())?;
    fs::write(config_dir().join("state.json"), bytes).map_err(|e| e.to_string())
}

fn read_document(path: &Path) -> Result<Value, String> {
    let bytes = fs::read(path).map_err(|e| format!("{}: {e}", path.display()))?;
    let bom = bytes.starts_with(&[0xef, 0xbb, 0xbf]);
    let text = std::str::from_utf8(if bom { &bytes[3..] } else { &bytes })
        .map_err(|e| format!("{}: UTF-8: {e}", path.display()))?;
    let eol = if text.contains("\r\n") { "crlf" } else { "lf" };
    let path = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    Ok(
        json!({"path": path.to_string_lossy(), "text": text.replace("\r\n", "\n"), "bom": bom, "eol": eol}),
    )
}

fn write_document(path: &Path, text: &str, bom: bool, eol: &str) -> Result<(), String> {
    let normalized = text.replace("\r\n", "\n");
    let normalized = if eol == "crlf" {
        normalized.replace('\n', "\r\n")
    } else {
        normalized
    };
    let mut bytes = if bom { vec![0xef, 0xbb, 0xbf] } else { vec![] };
    bytes.extend_from_slice(normalized.as_bytes());
    fs::write(path, bytes).map_err(|e| format!("{}: {e}", path.display()))
}

fn image_data(document: &Path, relative: &str) -> Result<String, String> {
    let path = document
        .parent()
        .ok_or("Document has no directory")?
        .join(relative);
    let mime = match path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase()
        .as_str()
    {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "bmp" => "image/bmp",
        "ico" => "image/x-icon",
        _ => return Err("Unsupported image type".into()),
    };
    if fs::metadata(&path).map_err(|e| e.to_string())?.len() > 8 * 1024 * 1024 {
        return Err("Image exceeds 8 MB".into());
    }
    let bytes = fs::read(path).map_err(|e| e.to_string())?;
    let alphabet = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut encoded = String::new();
    for c in bytes.chunks(3) {
        let n = ((c[0] as u32) << 16)
            | ((*c.get(1).unwrap_or(&0) as u32) << 8)
            | *c.get(2).unwrap_or(&0) as u32;
        encoded.push(alphabet[((n >> 18) & 63) as usize] as char);
        encoded.push(alphabet[((n >> 12) & 63) as usize] as char);
        encoded.push(if c.len() > 1 {
            alphabet[((n >> 6) & 63) as usize] as char
        } else {
            '='
        });
        encoded.push(if c.len() > 2 {
            alphabet[(n & 63) as usize] as char
        } else {
            '='
        });
    }
    Ok(format!("data:{mime};base64,{encoded}"))
}

fn locale() -> String {
    #[cfg(windows)]
    {
        use winreg::{enums::HKEY_CURRENT_USER, RegKey};
        if let Ok(key) =
            RegKey::predef(HKEY_CURRENT_USER).open_subkey("Control Panel\\International")
        {
            if let Ok(name) = key.get_value::<String, _>("LocaleName") {
                return name;
            }
        }
    }
    std::env::var("LANG").unwrap_or_else(|_| "en".into())
}

fn languages() -> Value {
    let mut map: BTreeMap<String, Value> = BTreeMap::new();
    map.insert(
        "en".into(),
        serde_json::from_str(include_str!("../ui/en.json")).unwrap(),
    );
    map.insert(
        "cs".into(),
        serde_json::from_str(include_str!("../ui/cs.json")).unwrap(),
    );
    let mut dirs = vec![config_dir().join("languages")];
    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            dirs.push(parent.join("languages"));
        }
    }
    for dir in dirs {
        if let Ok(entries) = fs::read_dir(dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.extension().and_then(|x| x.to_str()) != Some("json") {
                    continue;
                }
                if let (Some(name), Ok(bytes)) =
                    (path.file_stem().and_then(|x| x.to_str()), fs::read(&path))
                {
                    if let Ok(value) = serde_json::from_slice::<Value>(&bytes) {
                        if value.is_object() && name != "en" && name != "cs" {
                            map.insert(name.to_lowercase(), value);
                        }
                    }
                }
            }
        }
    }
    json!(map)
}

#[cfg(windows)]
fn register_association() -> Result<(), String> {
    use winreg::{enums::HKEY_CURRENT_USER, RegKey};
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let root = RegKey::predef(HKEY_CURRENT_USER);
    let create = |path: &str| {
        root.create_subkey(path)
            .map(|p| p.0)
            .map_err(|e| e.to_string())
    };
    let prog = create("Software\\Classes\\MDedit.Markdown")?;
    prog.set_value("", &"Markdown document")
        .map_err(|e| e.to_string())?;
    let command = format!("\"{}\" \"%1\"", exe.display());
    create("Software\\Classes\\MDedit.Markdown\\shell\\open\\command")?
        .set_value("", &command)
        .map_err(|e| e.to_string())?;
    for ext in [".md", ".markdown"] {
        create(&format!("Software\\Classes\\{ext}\\OpenWithProgids"))?
            .set_value("MDedit.Markdown", &"")
            .map_err(|e| e.to_string())?;
        create("Software\\MDedit\\Capabilities\\FileAssociations")?
            .set_value(ext, &"MDedit.Markdown")
            .map_err(|e| e.to_string())?;
    }
    create("Software\\MDedit\\Capabilities")?
        .set_value("ApplicationName", &"MDedit")
        .map_err(|e| e.to_string())?;
    create("Software\\MDedit\\Capabilities")?
        .set_value("ApplicationDescription", &"Markdown editor")
        .map_err(|e| e.to_string())?;
    create("Software\\RegisteredApplications")?
        .set_value("MDedit", &"Software\\MDedit\\Capabilities")
        .map_err(|e| e.to_string())?;
    std::process::Command::new("cmd")
        .args(["/C", "start", "", "ms-settings:defaultapps"])
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(())
}
#[cfg(target_os = "linux")]
fn register_association() -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let data = std::env::var_os("XDG_DATA_HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            std::env::var_os("HOME")
                .map(PathBuf::from)
                .unwrap_or_else(std::env::temp_dir)
                .join(".local/share")
        });
    let applications = data.join("applications");
    let icons = data.join("icons/hicolor/scalable/apps");
    fs::create_dir_all(&applications).map_err(|e| e.to_string())?;
    fs::create_dir_all(&icons).map_err(|e| e.to_string())?;
    let executable = exe
        .to_string_lossy()
        .replace('\\', "\\\\")
        .replace('"', "\\\"")
        .replace('$', "\\$")
        .replace(char::from(96), &format!("\\{}", char::from(96)))
        .replace('%', "%%");
    let entry = format!(
        "[Desktop Entry]\nType=Application\nName=MDedit\nComment=Markdown editor\nExec=\"{executable}\" %F\nIcon=mdedit\nTerminal=false\nCategories=Office;TextEditor;\nMimeType=text/markdown;text/x-markdown;\n"
    );
    fs::write(applications.join("mdedit.desktop"), entry).map_err(|e| e.to_string())?;
    fs::write(
        icons.join("mdedit.svg"),
        include_str!("../assets/mdedit.svg"),
    )
    .map_err(|e| e.to_string())?;
    let _ = std::process::Command::new("update-desktop-database")
        .arg(applications)
        .status();
    Ok(())
}
#[cfg(not(any(windows, target_os = "linux")))]
fn register_association() -> Result<(), String> {
    Err("File association registration is unavailable on this platform.".into())
}

fn process(request: &Value, state: &mut State, args: &mut Vec<String>) -> Result<Value, String> {
    let op = request["op"].as_str().unwrap_or("");
    match op {
        "init" => {
            let mut paths = std::mem::take(args);
            if paths.is_empty() && state.preferences["restore"].as_bool().unwrap_or(false) {
                paths = state.paths.clone();
            }
            let mut docs = vec![];
            let mut errors = vec![];
            for path in paths {
                match read_document(Path::new(&path)) {
                    Ok(d) => docs.push(d),
                    Err(e) => errors.push(e),
                }
            }
            Ok(
                json!({"preferences":state.preferences, "documents":docs, "errors":errors, "locale":locale(), "languages":languages(), "version":VERSION, "platform":std::env::consts::OS}),
            )
        }
        "open" => {
            let paths = rfd::FileDialog::new()
                .add_filter("Markdown and text", &["md", "markdown", "mdown", "txt"])
                .add_filter("HTML and RTF", &["html", "htm", "xhtml", "rtf"])
                .add_filter(
                    "Code and configuration",
                    &[
                        "rs",
                        "js",
                        "mjs",
                        "cjs",
                        "jsx",
                        "ts",
                        "tsx",
                        "py",
                        "pyw",
                        "c",
                        "h",
                        "cc",
                        "cpp",
                        "cxx",
                        "hpp",
                        "cs",
                        "go",
                        "java",
                        "kt",
                        "kts",
                        "swift",
                        "rb",
                        "php",
                        "sh",
                        "bash",
                        "zsh",
                        "ps1",
                        "psm1",
                        "bat",
                        "cmd",
                        "sql",
                        "lua",
                        "pl",
                        "r",
                        "scala",
                        "xml",
                        "svg",
                        "css",
                        "scss",
                        "less",
                        "json",
                        "jsonc",
                        "yaml",
                        "yml",
                        "toml",
                        "ini",
                        "cfg",
                        "conf",
                        "properties",
                        "env",
                        "diff",
                        "patch",
                        "mk",
                        "gradle",
                        "vue",
                        "svelte",
                    ],
                )
                .add_filter("All files", &["*"])
                .pick_files()
                .unwrap_or_default();
            let mut docs = vec![];
            let mut errors = vec![];
            for path in paths {
                match read_document(&path) {
                    Ok(d) => docs.push(d),
                    Err(e) => errors.push(e),
                }
            }
            Ok(json!({"documents":docs,"errors":errors}))
        }
        "save" => {
            let mut path = request["path"]
                .as_str()
                .filter(|s| !s.is_empty())
                .map(PathBuf::from);
            if path.is_none() || request["as"].as_bool().unwrap_or(false) {
                let mut dialog = rfd::FileDialog::new()
                    .add_filter("Markdown", &["md"])
                    .add_filter("HTML and RTF", &["html", "rtf"])
                    .add_filter(
                        "Code and configuration",
                        &["rs", "js", "py", "ini", "json", "yaml", "toml", "sh", "ps1"],
                    )
                    .add_filter("All files", &["*"])
                    .set_file_name("document.md");
                if let Some(ref p) = path {
                    if let Some(parent) = p.parent() {
                        dialog = dialog.set_directory(parent);
                    }
                    if let Some(name) = p.file_name() {
                        dialog = dialog.set_file_name(name.to_string_lossy());
                    }
                }
                path = dialog.save_file();
            }
            let Some(path) = path else {
                return Ok(Value::Null);
            };
            write_document(
                &path,
                request["text"].as_str().unwrap_or(""),
                request["bom"].as_bool().unwrap_or(false),
                request["eol"].as_str().unwrap_or("lf"),
            )?;
            Ok(json!({"path":fs::canonicalize(&path).unwrap_or(path).to_string_lossy()}))
        }
        "state" => {
            if request["preferences"].is_object() {
                state.preferences = request["preferences"].clone();
            }
            if let Some(paths) = request["paths"].as_array() {
                state.paths = paths
                    .iter()
                    .filter_map(|p| p.as_str().map(str::to_owned))
                    .collect();
            }
            save_state(state)?;
            Ok(Value::Null)
        }
        "clipboardGet" => {
            let text = arboard::Clipboard::new()
                .and_then(|mut c| c.get_text())
                .map_err(|e| e.to_string())?;
            Ok(json!(text))
        }
        "image" => {
            let document = request["path"].as_str().ok_or("Missing document path")?;
            let relative = request["src"].as_str().ok_or("Missing image path")?;
            Ok(json!(image_data(Path::new(document), relative)?))
        }
        "clipboardSet" => {
            arboard::Clipboard::new()
                .and_then(|mut c| c.set_text(request["text"].as_str().unwrap_or("").to_owned()))
                .map_err(|e| e.to_string())?;
            Ok(Value::Null)
        }
        "associate" => {
            register_association()?;
            Ok(Value::Null)
        }
        "sourcePage" => {
            #[cfg(windows)]
            std::process::Command::new("cmd")
                .args(["/C", "start", "", "https://github.com/pavelvraj/mdedit"])
                .spawn()
                .map_err(|e| e.to_string())?;
            #[cfg(not(windows))]
            std::process::Command::new("xdg-open")
                .arg("https://github.com/pavelvraj/mdedit")
                .spawn()
                .map_err(|e| e.to_string())?;
            Ok(Value::Null)
        }
        _ => Err(format!("Unknown operation: {op}")),
    }
}

fn html() -> String {
    include_str!("../ui/index.html").replace("/*ICON*/", include_str!("../assets/mdedit.svg"))
}

fn asset(path: &str) -> Option<(&'static str, &'static [u8])> {
    let (mime, contents): (&str, &[u8]) = match path {
        "/style.css" => ("text/css; charset=utf-8", include_bytes!("../ui/style.css")),
        "/app.js" => (
            "text/javascript; charset=utf-8",
            include_bytes!("../ui/app.js"),
        ),
        "/vendor/markdown-it.min.js" => (
            "text/javascript; charset=utf-8",
            include_bytes!("../ui/vendor/markdown-it.min.js"),
        ),
        "/vendor/turndown.js" => (
            "text/javascript; charset=utf-8",
            include_bytes!("../ui/vendor/turndown.js"),
        ),
        "/vendor/turndown-plugin-gfm.js" => (
            "text/javascript; charset=utf-8",
            include_bytes!("../ui/vendor/turndown-plugin-gfm.js"),
        ),
        "/vendor/purify.min.js" => (
            "text/javascript; charset=utf-8",
            include_bytes!("../ui/vendor/purify.min.js"),
        ),
        "/vendor/mermaid.min.js" => (
            "text/javascript; charset=utf-8",
            include_bytes!("../ui/vendor/mermaid.min.js"),
        ),
        "/vendor/highlight.min.js" => (
            "text/javascript; charset=utf-8",
            include_bytes!("../ui/vendor/highlight.min.js"),
        ),
        "/vendor/highlight-powershell.min.js" => (
            "text/javascript; charset=utf-8",
            include_bytes!("../ui/vendor/highlight-powershell.min.js"),
        ),
        "/vendor/highlight-dos.min.js" => (
            "text/javascript; charset=utf-8",
            include_bytes!("../ui/vendor/highlight-dos.min.js"),
        ),
        "/vendor/highlight-scala.min.js" => (
            "text/javascript; charset=utf-8",
            include_bytes!("../ui/vendor/highlight-scala.min.js"),
        ),
        "/vendor/highlight-groovy.min.js" => (
            "text/javascript; charset=utf-8",
            include_bytes!("../ui/vendor/highlight-groovy.min.js"),
        ),
        "/vendor/highlight-dockerfile.min.js" => (
            "text/javascript; charset=utf-8",
            include_bytes!("../ui/vendor/highlight-dockerfile.min.js"),
        ),
        "/vendor/highlight-github.min.css" => (
            "text/css; charset=utf-8",
            include_bytes!("../ui/vendor/highlight-github.min.css"),
        ),
        "/vendor/highlight-github-dark.min.css" => (
            "text/css; charset=utf-8",
            include_bytes!("../ui/vendor/highlight-github-dark.min.css"),
        ),
        _ => return None,
    };
    Some((mime, contents))
}

enum UserEvent {
    Ipc(String),
    OpenPaths(Vec<String>),
}

struct InstanceService {
    _lock: fs::File,
    stop: Arc<AtomicBool>,
    worker: Option<thread::JoinHandle<()>>,
}

impl Drop for InstanceService {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Release);
        if let Some(worker) = self.worker.take() {
            let _ = worker.join();
        }
    }
}

fn primary_instance(
    lock: fs::File,
    proxy: &EventLoopProxy<UserEvent>,
) -> Result<InstanceService, String> {
    let listener = TcpListener::bind("127.0.0.1:0").map_err(|error| error.to_string())?;
    let port = listener
        .local_addr()
        .map_err(|error| error.to_string())?
        .port();
    let mut lock = lock;
    lock.set_len(0).map_err(|error| error.to_string())?;
    lock.seek(SeekFrom::Start(0))
        .map_err(|error| error.to_string())?;
    write!(lock, "{port}").map_err(|error| error.to_string())?;
    lock.sync_all().map_err(|error| error.to_string())?;
    listener
        .set_nonblocking(true)
        .map_err(|error| error.to_string())?;
    let stop = Arc::new(AtomicBool::new(false));
    let thread_stop = Arc::clone(&stop);
    let proxy = proxy.clone();
    let worker = thread::spawn(move || {
        while !thread_stop.load(Ordering::Acquire) {
            match listener.accept() {
                Ok((stream, _)) => {
                    let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
                    let mut request = Vec::new();
                    if stream
                        .take(4 * 1024 * 1024)
                        .read_to_end(&mut request)
                        .is_ok()
                    {
                        if let Ok(paths) = serde_json::from_slice::<Vec<String>>(&request) {
                            let _ = proxy.send_event(UserEvent::OpenPaths(paths));
                        }
                    }
                }
                Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                    thread::sleep(Duration::from_millis(60));
                }
                Err(_) => break,
            }
        }
    });
    Ok(InstanceService {
        _lock: lock,
        stop,
        worker: Some(worker),
    })
}

fn start_instance_service(
    proxy: &EventLoopProxy<UserEvent>,
    paths: &[String],
) -> Result<Option<InstanceService>, String> {
    fs::create_dir_all(config_dir()).map_err(|error| error.to_string())?;
    let lock_path = config_dir().join("instance.lock");
    let lock = fs::OpenOptions::new()
        .create(true)
        .read(true)
        .write(true)
        .open(lock_path)
        .map_err(|error| error.to_string())?;
    if FileExt::try_lock_exclusive(&lock).is_ok() {
        return primary_instance(lock, proxy).map(Some);
    }
    for _ in 0..50 {
        if let Ok(port) = fs::read_to_string(config_dir().join("instance.lock")) {
            if let Ok(port) = port.trim().parse::<u16>() {
                if let Ok(mut stream) = TcpStream::connect_timeout(
                    &format!("127.0.0.1:{port}")
                        .parse()
                        .map_err(|error: std::net::AddrParseError| error.to_string())?,
                    Duration::from_millis(150),
                ) {
                    let request = serde_json::to_vec(paths).map_err(|error| error.to_string())?;
                    stream
                        .write_all(&request)
                        .map_err(|error| error.to_string())?;
                    stream
                        .shutdown(Shutdown::Write)
                        .map_err(|error| error.to_string())?;
                    return Ok(None);
                }
            }
        }
        if FileExt::try_lock_exclusive(&lock).is_ok() {
            return primary_instance(lock, proxy).map(Some);
        }
        thread::sleep(Duration::from_millis(100));
    }
    Err("Could not reach the running MDedit instance.".into())
}

fn documents_from_paths(paths: &[String]) -> Value {
    let mut documents = Vec::new();
    let mut errors = Vec::new();
    for path in paths {
        match read_document(Path::new(path)) {
            Ok(document) => documents.push(document),
            Err(error) => errors.push(error),
        }
    }
    json!({"documents":documents,"errors":errors})
}

fn main() {
    let mut state = load_state();
    let mut args: Vec<String> = std::env::args_os()
        .skip(1)
        .map(|s| s.to_string_lossy().into_owned())
        .collect();
    let event_loop = EventLoopBuilder::<UserEvent>::with_user_event().build();
    let proxy = event_loop.create_proxy();
    let mut instance_service = None;
    if state.preferences["singleInstance"]
        .as_bool()
        .unwrap_or(false)
    {
        match start_instance_service(&proxy, &args) {
            Ok(Some(service)) => instance_service = Some(service),
            Ok(None) => return,
            Err(error) => {
                eprintln!("{error}");
                return;
            }
        }
    }
    let mut builder = WindowBuilder::new()
        .with_title("MDedit")
        .with_window_icon(
            tao::window::Icon::from_rgba(
                include_bytes!(concat!(env!("OUT_DIR"), "/icon.rgba")).to_vec(),
                64,
                64,
            )
            .ok(),
        )
        .with_inner_size(PhysicalSize::new(
            state.width.clamp(500, 10000),
            state.height.clamp(350, 10000),
        ))
        .with_min_inner_size(LogicalSize::new(500, 350));
    if let (Some(x), Some(y)) = (state.x, state.y) {
        builder = builder.with_position(PhysicalPosition::new(x, y));
    }
    let window = builder.build(&event_loop).expect("Cannot create window");
    let ipc_proxy = proxy.clone();
    let webview_builder = WebViewBuilder::new()
        .with_custom_protocol("mdedit".into(), |_webview_id, request| {
            let path = request.uri().path();
            if path == "/" || path == "/index.html" {
                return wry::http::Response::builder()
                    .header(wry::http::header::CONTENT_TYPE, "text/html; charset=utf-8")
                    .body(html().into_bytes())
                    .unwrap()
                    .map(Into::into);
            }
            match asset(path) {
                Some((mime, contents)) => wry::http::Response::builder()
                    .header(wry::http::header::CONTENT_TYPE, mime)
                    .body(contents.to_vec())
                    .unwrap()
                    .map(Into::into),
                None => wry::http::Response::builder()
                    .status(404)
                    .header(wry::http::header::CONTENT_TYPE, "text/plain; charset=utf-8")
                    .body(b"Not found".to_vec())
                    .unwrap()
                    .map(Into::into),
            }
        })
        .with_url("mdedit://localhost/")
        .with_ipc_handler(move |req| {
            let _ = ipc_proxy.send_event(UserEvent::Ipc(req.body().clone()));
        });
    #[cfg(target_os = "linux")]
    let webview = {
        use tao::platform::unix::WindowExtUnix;
        use wry::WebViewBuilderExtUnix;
        webview_builder
            .build_gtk(window.default_vbox().expect("Missing GTK container"))
            .expect("Cannot create WebView (Linux requires WebKitGTK)")
    };
    #[cfg(not(target_os = "linux"))]
    let webview = webview_builder
        .build(&window)
        .expect("Cannot create WebView (Windows requires WebView2 Runtime)");
    let mut ui_ready = false;
    let mut pending_paths = Vec::new();
    event_loop.run(move |event, _, control| {
        *control = ControlFlow::Wait;
        match event {
            Event::UserEvent(UserEvent::OpenPaths(paths)) => {
                if window.is_minimized() {
                    window.set_minimized(false);
                }
                window.set_visible(true);
                window.set_focus();
                if ui_ready {
                    let data = documents_from_paths(&paths);
                    let _ = webview.evaluate_script(&format!("window.openDocuments({data});"));
                } else {
                    pending_paths.extend(paths);
                }
            }
            Event::UserEvent(UserEvent::Ipc(body)) => {
                if let Ok(req) = serde_json::from_str::<Value>(&body) {
                    if req["op"] == "ready" {
                        ui_ready = true;
                        if !pending_paths.is_empty() {
                            let data = documents_from_paths(&pending_paths);
                            pending_paths.clear();
                            let _ =
                                webview.evaluate_script(&format!("window.openDocuments({data});"));
                        }
                        return;
                    }
                    if req["op"] == "quit" {
                        let _ = save_state(&state);
                        *control = ControlFlow::Exit;
                        return;
                    }
                    if req["op"] == "title" {
                        if let Some(title) = req["title"].as_str() {
                            window.set_title(title);
                        }
                        return;
                    }
                    let result = process(&req, &mut state, &mut args);
                    if req["op"] == "state" {
                        if state.preferences["singleInstance"]
                            .as_bool()
                            .unwrap_or(false)
                        {
                            if instance_service.is_none() {
                                if let Ok(service) = start_instance_service(&proxy, &[]) {
                                    instance_service = service;
                                }
                            }
                        } else {
                            instance_service = None;
                        }
                    }
                    let response = match result {
                        Ok(data) => json!({"id":req["id"],"ok":true,"data":data}),
                        Err(error) => json!({"id":req["id"],"ok":false,"error":error}),
                    };
                    let _ = webview.evaluate_script(&format!("window.receive({});", response));
                }
            }
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            } => {
                let _ = webview.evaluate_script("window.requestClose();");
            }
            Event::WindowEvent {
                event: WindowEvent::Moved(pos),
                ..
            } => {
                state.x = Some(pos.x);
                state.y = Some(pos.y);
            }
            Event::WindowEvent {
                event: WindowEvent::Resized(size),
                ..
            } if size.width > 0 && size.height > 0 => {
                if !window.is_maximized() && !window.is_minimized() {
                    state.width = size.width;
                    state.height = size.height;
                }
            }
            _ => {}
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn locale_files_are_valid() {
        for language in [include_str!("../ui/en.json"), include_str!("../ui/cs.json")] {
            assert!(serde_json::from_str::<Value>(language).unwrap().is_object());
        }
    }

    #[test]
    fn bundled_assets_include_offline_mermaid() {
        assert!(asset("/vendor/mermaid.min.js").unwrap().1.len() > 2_000_000);
        assert!(html().contains("src=\"/vendor/mermaid.min.js\""));
        assert!(asset("/app.js").is_some());
        assert!(asset("/not-an-application-file").is_none());
    }
    #[test]
    fn document_roundtrip() {
        let path = std::env::temp_dir().join(format!("mdedit-test-{}.md", std::process::id()));
        write_document(&path, "# Hello\nWorld", true, "crlf").unwrap();
        let doc = read_document(&path).unwrap();
        assert_eq!(doc["text"], "# Hello\nWorld");
        assert_eq!(doc["bom"], true);
        assert_eq!(doc["eol"], "crlf");
        fs::remove_file(path).unwrap();
    }
}
