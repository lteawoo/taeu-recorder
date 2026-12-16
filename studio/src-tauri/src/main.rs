#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::collections::{HashMap, HashSet};
use std::ffi::OsString;
use std::fs;
use std::io::{BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc;
use std::sync::{Arc, Mutex};
#[cfg(target_os = "macos")]
use std::sync::OnceLock;
use std::thread;
use std::time::{Duration, Instant, UNIX_EPOCH};

use serde::Serialize;
use tauri::ipc::Channel;
use tauri::{Manager, State, WindowEvent};
use tauri_plugin_dialog::DialogExt;

#[cfg(windows)]
use std::os::windows::process::CommandExt;
#[cfg(unix)]
use std::os::unix::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Default)]
struct Runs(Arc<Mutex<HashMap<String, u32>>>);

#[derive(Clone, Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
enum RunEvent {
    Line { stream: &'static str, line: String },
    Exit { code: Option<i32> },
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DirEntry {
    name: String,
    is_dir: bool,
}

fn message(path: &str, error: std::io::Error) -> String {
    format!("{path}: {error}")
}

#[tauri::command]
async fn pick_folder(app: tauri::AppHandle) -> Option<String> {
    app.dialog()
        .file()
        .blocking_pick_folder()
        .and_then(|picked| picked.into_path().ok())
        .map(|path| path.to_string_lossy().into_owned())
}

#[tauri::command]
fn read_text(path: String) -> Result<String, String> {
    fs::read_to_string(&path).map_err(|error| message(&path, error))
}

#[tauri::command]
fn write_text(path: String, content: String) -> Result<(), String> {
    // 새 프로젝트를 만들 때는 scenes/ 같은 상위 폴더가 아직 없다
    if let Some(parent) = Path::new(&path).parent() {
        fs::create_dir_all(parent).map_err(|error| message(&path, error))?;
    }
    fs::write(&path, content).map_err(|error| message(&path, error))
}

#[tauri::command]
fn exists(path: String) -> bool {
    Path::new(&path).exists()
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct FileStamp {
    size: u64,
    modified_ms: u64,
}

#[tauri::command]
fn file_stamp(path: String) -> Option<FileStamp> {
    let file = fs::metadata(path).ok()?;
    if !file.is_file() {
        return None;
    }
    let modified_ms = file
        .modified()
        .ok()?
        .duration_since(UNIX_EPOCH)
        .ok()?
        .as_millis()
        .try_into()
        .ok()?;
    Some(FileStamp {
        size: file.len(),
        modified_ms,
    })
}

#[tauri::command]
fn list_dir(path: String) -> Result<Vec<DirEntry>, String> {
    let mut entries = Vec::new();
    for entry in fs::read_dir(&path).map_err(|error| message(&path, error))? {
        let entry = entry.map_err(|error| message(&path, error))?;
        entries.push(DirEntry {
            name: entry.file_name().to_string_lossy().into_owned(),
            is_dir: entry.file_type().map(|kind| kind.is_dir()).unwrap_or(false),
        });
    }
    entries.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(entries)
}

// Windows의 \\?\ 접두가 붙은 경로는 node가 읽지 못한다
fn plain(path: &Path) -> String {
    let text = path.to_string_lossy();
    text.strip_prefix(r"\\?\").unwrap_or(&text).to_string()
}

/// 설치본에 같이 넣은 폴더(engine, bin). 소스에서 띄운 개발 실행에는 없다
fn bundled(app: &tauri::AppHandle, name: &str) -> Option<PathBuf> {
    let path = app.path().resource_dir().ok()?.join(name);
    path.exists().then_some(path)
}

/// 설치본에 같이 넣은 node. 실행 파일 옆에 있다
fn bundled_node() -> Option<PathBuf> {
    let dir = std::env::current_exe().ok()?.parent()?.to_path_buf();
    let node = dir.join(if cfg!(windows) { "node.exe" } else { "node" });
    node.exists().then_some(node)
}

#[tauri::command]
fn engine_root(app: tauri::AppHandle) -> String {
    if let Ok(root) = std::env::var("TVR_ENGINE_ROOT") {
        return root;
    }
    if let Some(engine) = bundled(&app, "engine") {
        return plain(&engine);
    }
    // canonicalize는 Windows에서 \\?\ 접두를 붙여 node가 못 읽으므로 parent로만 올라간다
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .and_then(Path::parent)
        .unwrap_or(Path::new("."))
        .to_string_lossy()
        .into_owned()
}

#[tauri::command]
fn projects_dir(app: tauri::AppHandle) -> Result<String, String> {
    let documents = app.path().document_dir().map_err(|error| error.to_string())?;
    Ok(plain(&documents.join("taeu-recorder")))
}

#[cfg(any(target_os = "macos", test))]
const PATH_SENTINEL: &str = "__TVR_PATH__";

#[cfg(any(target_os = "macos", test))]
fn extract_delimited_path(output: &str) -> Option<&str> {
    let (_, after) = output.split_once(PATH_SENTINEL)?;
    let (value, _) = after.split_once(PATH_SENTINEL)?;
    let trimmed = value.trim();
    (!trimmed.is_empty()).then_some(trimmed)
}

fn push_unique_dir(dirs: &mut Vec<PathBuf>, seen: &mut HashSet<PathBuf>, dir: PathBuf) {
    if !dir.as_os_str().is_empty() && seen.insert(dir.clone()) {
        dirs.push(dir);
    }
}

/// macOS Finder·Spotlight에서 연 GUI 앱은 최소 PATH만 받으므로 로그인 셸의 PATH를 한 번 읽어 둔다
#[cfg(target_os = "macos")]
fn macos_login_path() -> Option<&'static OsString> {
    static CACHED: OnceLock<Option<OsString>> = OnceLock::new();
    CACHED
        .get_or_init(|| {
            let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".to_string());
            let script = format!("printf '{PATH_SENTINEL}%s{PATH_SENTINEL}' \"$PATH\"");
            let output = Command::new(shell)
                .args(["-ilc", &script])
                .stdin(Stdio::null())
                .stderr(Stdio::null())
                .output()
                .ok()?;
            if !output.status.success() {
                return None;
            }
            let stdout = String::from_utf8_lossy(&output.stdout);
            extract_delimited_path(&stdout).map(OsString::from)
        })
        .as_ref()
}

/// 자식 프로세스가 볼 PATH. 에이전트가 `tvr`와 `node`라는 이름만으로 앱의 것을 부르게 앞에 둔다
fn tool_path(app: &tauri::AppHandle) -> Result<OsString, String> {
    let mut dirs = Vec::new();
    let mut seen = HashSet::new();
    match bundled(app, "bin") {
        Some(bin) => push_unique_dir(&mut dirs, &mut seen, bin),
        None => push_unique_dir(
            &mut dirs,
            &mut seen,
            Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap_or(Path::new(".")).join("shims"),
        ),
    }
    if let Some(dir) = bundled_node().and_then(|node| node.parent().map(Path::to_path_buf)) {
        push_unique_dir(&mut dirs, &mut seen, dir);
    }
    for dir in std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default()) {
        push_unique_dir(&mut dirs, &mut seen, dir);
    }
    #[cfg(target_os = "macos")]
    {
        if let Some(login_path) = macos_login_path() {
            for dir in std::env::split_paths(login_path) {
                push_unique_dir(&mut dirs, &mut seen, dir);
            }
        }
        let mut fallback = vec![PathBuf::from("/opt/homebrew/bin"), PathBuf::from("/usr/local/bin")];
        if let Some(home) = std::env::var_os("HOME").map(PathBuf::from) {
            fallback.push(home.join(".local/bin"));
            fallback.push(home.join(".cargo/bin"));
            fallback.push(home.join(".npm-global/bin"));
        }
        for dir in fallback {
            if dir.is_dir() {
                push_unique_dir(&mut dirs, &mut seen, dir);
            }
        }
    }
    std::env::join_paths(dirs).map_err(|error| error.to_string())
}

const MAX_LINE_BYTES: usize = 64 * 1024;
const READER_GRACE: Duration = Duration::from_secs(2);
#[cfg(unix)]
const KILL_ESCALATION_DELAY: Duration = Duration::from_secs(3);

/// `\n`·`\r`·`\r\n` 모두 줄 경계로 나누고, 한 줄이 상한을 넘으면 잘라 버퍼가 커지지 않게 한다
fn read_lines_capped<R: Read, F: FnMut(String)>(source: R, max_line_bytes: usize, mut on_line: F) {
    let mut reader = BufReader::new(source);
    let mut line = Vec::new();
    let mut skip_lf = false;
    loop {
        let chunk = match reader.fill_buf() {
            Ok([]) | Err(_) => break,
            Ok(bytes) => bytes,
        };
        let mut consumed = 0;
        for &byte in chunk {
            consumed += 1;
            if skip_lf {
                skip_lf = false;
                if byte == b'\n' {
                    continue;
                }
            }
            if byte == b'\n' || byte == b'\r' {
                if byte == b'\r' {
                    skip_lf = true;
                }
                let text = String::from_utf8_lossy(&line).into_owned();
                line.clear();
                on_line(text);
            } else if line.len() < max_line_bytes {
                line.push(byte);
            }
        }
        reader.consume(consumed);
    }
    if !line.is_empty() {
        on_line(String::from_utf8_lossy(&line).into_owned());
    }
}

fn pump<R: Read + Send + 'static>(
    source: R,
    stream: &'static str,
    channel: Channel<RunEvent>,
    closed: Arc<AtomicBool>,
    done: mpsc::Sender<()>,
) {
    thread::spawn(move || {
        read_lines_capped(source, MAX_LINE_BYTES, |line| {
            if !closed.load(Ordering::Acquire) {
                let _ = channel.send(RunEvent::Line { stream, line });
            }
        });
        let _ = done.send(());
    });
}

#[tauri::command]
async fn run(
    id: String,
    program: String,
    live_id: Option<String>,
    args: Vec<String>,
    cwd: String,
    on_event: Channel<RunEvent>,
    runs: State<'_, Runs>,
    app: tauri::AppHandle,
) -> Result<(), String> {
    let registry = runs.0.clone();
    tauri::async_runtime::spawn_blocking(move || {
        // 설치본은 PC에 깔린 node가 아니라 같이 넣은 node로 엔진을 돌린다
        let node = if program == "node" { bundled_node() } else { None };
        let mut command = match &node {
            Some(path) => Command::new(path),
            None => Command::new(&program),
        };
        command
            .args(&args)
            .current_dir(&cwd)
            .env("PATH", tool_path(&app)?)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        #[cfg(windows)]
        command.creation_flags(CREATE_NO_WINDOW);
        // 그룹째 끝낼 수 있게 자식을 새 프로세스 그룹의 리더로 만든다
        #[cfg(unix)]
        command.process_group(0);

        if let Some(id) = live_id {
            command.env("TVR_LIVE_ID", id);
        } else {
            command.env_remove("TVR_LIVE_ID");
        }
        let mut child = command.spawn().map_err(|error| format!("{program}: {error}"))?;
        let pid = child.id();
        let stdout = child.stdout.take().ok_or("stdout pipe")?;
        let stderr = child.stderr.take().ok_or("stderr pipe")?;
        registry.lock().unwrap().insert(id.clone(), pid);

        thread::spawn(move || {
            let closed = Arc::new(AtomicBool::new(false));
            let (done_tx, done_rx) = mpsc::channel();
            pump(stdout, "stdout", on_event.clone(), closed.clone(), done_tx.clone());
            pump(stderr, "stderr", on_event.clone(), closed.clone(), done_tx);

            // 직계 자식이 끝나면 PID를 바로 지워 재사용된 PID를 잘못 종료하지 않게 한다
            let code = child.wait().ok().and_then(|status| status.code());
            {
                let mut map = registry.lock().unwrap();
                if map.get(&id).copied() == Some(pid) {
                    map.remove(&id);
                }
            }
            // 직계 자식이 이미 써 둔 출력을 끝까지 받도록 짧게 기다린 뒤 Exit를 보낸다
            let deadline = Instant::now() + READER_GRACE;
            for _ in 0..2 {
                let Some(remaining) = deadline.checked_duration_since(Instant::now()) else {
                    break;
                };
                if done_rx.recv_timeout(remaining).is_err() {
                    break;
                }
            }
            closed.store(true, Ordering::Release);
            let _ = on_event.send(RunEvent::Exit { code });
        });
        Ok(())
    })
    .await
    .map_err(|error| error.to_string())?
}

#[cfg(windows)]
fn kill_tree(pid: u32) {
    let _ = Command::new("taskkill")
        .args(["/PID", &pid.to_string(), "/T", "/F"])
        .creation_flags(CREATE_NO_WINDOW)
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();
}

#[cfg(unix)]
fn kill_tree(pid: u32) {
    let _ = Command::new("kill")
        .args(["-TERM", "--", &format!("-{pid}")])
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();
}

#[cfg(unix)]
fn force_kill_tree(pid: u32) {
    let _ = Command::new("kill")
        .args(["-KILL", "--", &format!("-{pid}")])
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();
}

#[tauri::command]
async fn kill(id: String, runs: State<'_, Runs>) -> Result<(), String> {
    let registry = runs.0.clone();
    let pid = registry.lock().unwrap().get(&id).copied();
    if let Some(pid) = pid {
        let _ = tauri::async_runtime::spawn_blocking(move || {
            kill_tree(pid);
            #[cfg(unix)]
            thread::spawn(move || {
                thread::sleep(KILL_ESCALATION_DELAY);
                let still_running = registry.lock().unwrap().get(&id).copied() == Some(pid);
                if still_running {
                    force_kill_tree(pid);
                }
            });
        })
        .await;
    }
    Ok(())
}

#[tauri::command]
fn update_channel(app: tauri::AppHandle) -> &'static str {
    if !app.config().plugins.0.contains_key("updater") {
        return "manual";
    }
    #[cfg(target_os = "macos")]
    {
        let mut prefixes = vec![PathBuf::from("/opt/homebrew"), PathBuf::from("/usr/local")];
        if let Some(prefix) = std::env::var_os("HOMEBREW_PREFIX") {
            prefixes.push(prefix.into());
        }
        if prefixes.iter().any(|dir| dir.join("Caskroom/taeu-recorder/.metadata").is_dir()) {
            return "brew";
        }
        if std::env::current_exe().map_or(true, |exe| !exe.starts_with("/Applications")
            && !app.path().home_dir().is_ok_and(|home| exe.starts_with(home.join("Applications")))) {
            return "manual";
        }
    }
    "direct"
}

#[tauri::command]
fn update_idle(runs: State<'_, Runs>) -> bool {
    runs.0.lock().unwrap().is_empty()
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            if app.config().plugins.0.contains_key("updater") {
                app.handle().plugin(tauri_plugin_updater::Builder::new().build())?;
            }
            Ok(())
        })
        .manage(Runs::default())
        .invoke_handler(tauri::generate_handler![
            update_channel,
            update_idle,
            pick_folder,
            read_text,
            write_text,
            exists,
            file_stamp,
            list_dir,
            engine_root,
            projects_dir,
            run,
            kill
        ])
        .on_window_event(|window, event| {
            if let WindowEvent::Destroyed = event {
                let pids: Vec<u32> = window.state::<Runs>().0.lock().unwrap().values().copied().collect();
                for pid in pids {
                    kill_tree(pid);
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("failed to start studio");
}

#[cfg(test)]
mod tests {
    use super::{extract_delimited_path, push_unique_dir, read_lines_capped, PATH_SENTINEL};
    use std::collections::HashSet;
    use std::path::PathBuf;

    #[test]
    fn extracts_path_between_sentinels_ignoring_shell_noise() {
        let noisy = format!("Welcome banner\n{PATH_SENTINEL}/opt/homebrew/bin:/Users/me/.local/bin{PATH_SENTINEL}\nbye");
        assert_eq!(extract_delimited_path(&noisy), Some("/opt/homebrew/bin:/Users/me/.local/bin"));
        assert_eq!(extract_delimited_path("no sentinel here"), None);
        assert_eq!(extract_delimited_path(&format!("{PATH_SENTINEL}   {PATH_SENTINEL}")), None);
    }

    #[test]
    fn deduplicates_dirs_preserving_first_order() {
        let mut dirs = Vec::new();
        let mut seen = HashSet::new();
        push_unique_dir(&mut dirs, &mut seen, PathBuf::from("/a"));
        push_unique_dir(&mut dirs, &mut seen, PathBuf::from("/b"));
        push_unique_dir(&mut dirs, &mut seen, PathBuf::from("/a"));
        push_unique_dir(&mut dirs, &mut seen, PathBuf::from(""));
        assert_eq!(dirs, vec![PathBuf::from("/a"), PathBuf::from("/b")]);
    }

    #[test]
    fn splits_crlf_lf_and_cr_and_caps_line_length() {
        let input = b"first\r\nsecond\n10%\r50%\r100%\nabcdefghij\ntail";
        let mut lines = Vec::new();
        read_lines_capped(&input[..], 6, |line| lines.push(line));
        assert_eq!(lines, vec!["first", "second", "10%", "50%", "100%", "abcdef", "tail"]);
    }
}
