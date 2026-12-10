#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::collections::HashMap;
use std::fs;
use std::io::{BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};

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

/// 자식 프로세스가 볼 PATH. 에이전트가 `tvr`와 `node`라는 이름만으로 앱의 것을 부르게 앞에 둔다
fn tool_path(app: &tauri::AppHandle) -> Result<std::ffi::OsString, String> {
    let mut dirs = Vec::new();
    match bundled(app, "bin") {
        Some(bin) => dirs.push(bin),
        None => dirs.push(Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap_or(Path::new(".")).join("shims")),
    }
    if let Some(dir) = bundled_node().and_then(|node| node.parent().map(Path::to_path_buf)) {
        dirs.push(dir);
    }
    dirs.extend(std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default()));
    std::env::join_paths(dirs).map_err(|error| error.to_string())
}

fn pump<R: Read + Send + 'static>(source: R, stream: &'static str, channel: Channel<RunEvent>) -> JoinHandle<()> {
    thread::spawn(move || {
        let mut reader = BufReader::new(source);
        let mut buffer = Vec::new();
        loop {
            buffer.clear();
            match reader.read_until(b'\n', &mut buffer) {
                Ok(0) | Err(_) => {
                    break;
                }
                Ok(_) => {
                    let line = String::from_utf8_lossy(&buffer).trim_end_matches(['\r', '\n']).to_string();
                    let _ = channel.send(RunEvent::Line { stream, line });
                }
            }
        }
    })
}

#[tauri::command]
fn run(
    id: String,
    program: String,
    args: Vec<String>,
    cwd: String,
    on_event: Channel<RunEvent>,
    runs: State<'_, Runs>,
    app: tauri::AppHandle,
) -> Result<(), String> {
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

    let mut child = command.spawn().map_err(|error| format!("{program}: {error}"))?;
    let stdout = child.stdout.take().ok_or("stdout pipe")?;
    let stderr = child.stderr.take().ok_or("stderr pipe")?;
    let registry = runs.0.clone();
    registry.lock().unwrap().insert(id.clone(), child.id());

    thread::spawn(move || {
        let readers = [pump(stdout, "stdout", on_event.clone()), pump(stderr, "stderr", on_event.clone())];
        for reader in readers {
            let _ = reader.join();
        }
        let code = child.wait().ok().and_then(|status| status.code());
        registry.lock().unwrap().remove(&id);
        let _ = on_event.send(RunEvent::Exit { code });
    });
    Ok(())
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

#[tauri::command]
fn kill(id: String, runs: State<'_, Runs>) {
    let pid = runs.0.lock().unwrap().get(&id).copied();
    if let Some(pid) = pid {
        kill_tree(pid);
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(Runs::default())
        .invoke_handler(tauri::generate_handler![
            pick_folder,
            read_text,
            write_text,
            exists,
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
