use serde_json::{json, Value};
use std::{
    env, fs,
    io::{self, Read, Write},
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
    time::{Duration, Instant, SystemTime},
};
use uuid::Uuid;

#[cfg(windows)]
pub mod discovery;
#[cfg(windows)]
mod wake;

#[cfg(windows)]
const HOST: &str = "net.insidemedia.abw.po_check";
const MAX_AGE: Duration = Duration::from_secs(120);
const PRISMA_WAIT: Duration = Duration::from_secs(300);

fn folder() -> io::Result<PathBuf> {
    env::var_os("LOCALAPPDATA")
        .map(|root| PathBuf::from(root).join("ABW").join("po-check"))
        .ok_or_else(|| io::Error::new(io::ErrorKind::NotFound, "LOCALAPPDATA unavailable"))
}

fn paired_origin_in(root: &Path) -> Option<String> {
    let config: Value =
        serde_json::from_slice(&fs::read(root.join("native-host.json")).ok()?).ok()?;
    Some(config.get("allowed_origins")?.get(0)?.as_str()?.to_owned())
}

fn paired_origin() -> Option<String> {
    paired_origin_in(&folder().ok()?)
}

pub fn is_paired() -> bool {
    paired_origin().is_some()
}

fn parse_verdict(raw: &str) -> &'static str {
    match raw {
        "\"checked\"" => "checked",
        "\"review\"" => "review",
        "\"signin\"" => "signin",
        _ => "unavailable",
    }
}

#[cfg(windows)]
pub fn register(extension_id: &str) -> Result<(), Box<dyn std::error::Error>> {
    if !discovery::valid_extension_id(extension_id) {
        return Err("Expected a 32-character Chrome extension ID".into());
    }
    let root = folder()?;
    let path = root.join("native-host.json");
    fs::create_dir_all(&root)?;
    let manifest = serde_json::to_vec(&json!({
        "name": HOST,
        "description": "ABW automatic PO checks for Ops Toolshed",
        "path": env::current_exe()?,
        "type": "stdio",
        "allowed_origins": [format!("chrome-extension://{extension_id}/")],
    }))?;
    if fs::read(&path).as_deref().ok() != Some(manifest.as_slice()) {
        let mut temp = tempfile::NamedTempFile::new_in(&root)?;
        temp.write_all(&manifest)?;
        temp.persist(&path).map_err(|error| error.error)?;
    }
    let (key, _) = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER).create_subkey(
        format!(r"Software\Google\Chrome\NativeMessagingHosts\{HOST}"),
    )?;
    key.set_value("", &path.to_string_lossy().to_string())?;
    Ok(())
}

fn fresh(path: &std::path::Path) -> bool {
    let max_age = if path.extension().is_some_and(|ext| ext == "job") {
        PRISMA_WAIT + MAX_AGE
    } else {
        MAX_AGE
    };
    fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|time| SystemTime::now().duration_since(time).ok())
        .is_some_and(|age| age <= max_age)
}

fn write_new(path: &std::path::Path, value: &Value) -> io::Result<()> {
    let mut temp =
        tempfile::NamedTempFile::new_in(path.parent().ok_or(io::ErrorKind::InvalidInput)?)?;
    serde_json::to_writer(&mut temp, value)?;
    temp.persist_noclobber(path).map_err(|error| error.error)?;
    Ok(())
}

pub fn run_job_for_tab(
    counter: &AtomicU64,
    generation: u64,
    requested_at: Instant,
    booking: Value,
    mut report_progress: impl FnMut(&'static str),
) -> Option<&'static str> {
    let lookup_budget = Duration::from_secs(25);
    // The compatibility alarm runs every 30 seconds when the watch is unavailable.
    let mut deadline = requested_at + Duration::from_secs(36);
    if counter.load(Ordering::SeqCst) != generation {
        return None;
    }
    if paired_origin().is_none() {
        return Some("unavailable");
    }
    let Ok(root) = folder() else {
        return Some("unavailable");
    };
    let id = Uuid::new_v4().to_string();
    let pending = root.join(format!("{id}.job"));
    let completed = root.join(format!("{id}.result"));
    let progress = root.join(format!("{id}.progress"));
    if write_new(&pending, &booking).is_err() {
        return Some("unavailable");
    }
    #[cfg(windows)]
    if let Ok(wake) = wake::Wake::open(&root) {
        wake.signal();
    }
    let mut last_progress = None;
    let mut verdict = Some("unavailable");
    loop {
        if counter.load(Ordering::SeqCst) != generation {
            verdict = None;
            break;
        }
        if let Ok(update) = fs::read_to_string(&progress) {
            let status = match update.as_str() {
                "\"checking\"" => Some("checking"),
                "\"needs_prisma\"" => Some("needs_prisma"),
                "\"signin\"" => Some("signin"),
                _ => None,
            };
            if status.is_some() && status != last_progress {
                last_progress = status;
                if let Some(status) = status {
                    deadline = if status == "checking" {
                        Instant::now() + lookup_budget
                    } else {
                        Instant::now() + PRISMA_WAIT
                    };
                    report_progress(status);
                }
            }
        }
        if let Ok(result) = fs::read_to_string(&completed) {
            verdict = Some(parse_verdict(&result));
            break;
        }
        let remaining = deadline.saturating_duration_since(Instant::now());
        if remaining.is_zero() {
            break;
        }
        let poll_interval = if matches!(last_progress, Some("needs_prisma" | "signin")) {
            Duration::from_secs(1)
        } else {
            Duration::from_millis(150)
        };
        std::thread::sleep(remaining.min(poll_interval));
    }
    let _ = fs::remove_file(pending);
    let _ = fs::remove_file(completed);
    let _ = fs::remove_file(progress);
    verdict
}

pub fn run_finance_job(kind: &str, payload: Value, timeout_secs: u64) -> Result<Value, String> {
    if paired_origin().is_none() {
        return Err("Ops Toolshed Chrome extension is not paired with ABW.".to_owned());
    }
    let root = folder().map_err(|e| format!("Native bridge folder unavailable: {e}"))?;
    fs::create_dir_all(&root).map_err(|e| format!("Could not prepare bridge folder: {e}"))?;
    let id = Uuid::new_v4().to_string();
    let pending = root.join(format!("{id}.finjob"));
    let completed = root.join(format!("{id}.finresult"));
    write_new(
        &pending,
        &json!({
            "kind": kind,
            "payload": payload,
        }),
    )
    .map_err(|e| format!("Could not queue Prisma job: {e}"))?;
    #[cfg(windows)]
    if let Ok(wake) = wake::Wake::open(&root) {
        wake.signal();
    }

    let mut result: Option<Result<Value, String>> = None;
    for _ in 0..timeout_secs.max(5) {
        if let Ok(raw) = fs::read_to_string(&completed) {
            result = Some(
                serde_json::from_str::<Value>(&raw)
                    .map_err(|e| format!("Invalid Prisma response from Ops Toolshed: {e}")),
            );
            break;
        }
        std::thread::sleep(Duration::from_secs(1));
    }
    let _ = fs::remove_file(pending);
    let _ = fs::remove_file(completed);
    result.unwrap_or_else(|| {
        Err("Timed out waiting for Ops Toolshed in Chrome. Ensure Chrome is open with Prisma signed in.".to_owned())
    })
}

fn process_in(root: &Path, request: Value) -> io::Result<Value> {
    match request["action"].as_str() {
        Some("poll") => {
            let mut jobs = Vec::new();
            let mut finance_jobs = Vec::new();
            for entry in fs::read_dir(root)?.flatten() {
                let path = entry.path();
                let ext = path.extension().and_then(|part| part.to_str());
                if !matches!(
                    ext,
                    Some("job" | "result" | "progress" | "finjob" | "finresult")
                ) {
                    continue;
                }
                let Some(id) = path
                    .file_stem()
                    .and_then(|part| part.to_str())
                    .and_then(|id| Uuid::parse_str(id).ok())
                else {
                    continue;
                };
                if !fresh(&path) {
                    let _ = fs::remove_file(&path);
                    continue;
                }
                if ext == Some("job")
                    && !root.join(format!("{id}.result")).exists()
                    && jobs.len() < 8
                {
                    if let Ok(bytes) = fs::read(&path) {
                        if let Ok(booking) = serde_json::from_slice::<Value>(&bytes) {
                            jobs.push(json!({ "id": id.to_string(), "booking": booking }));
                        }
                    }
                } else if ext == Some("finjob")
                    && !root.join(format!("{id}.finresult")).exists()
                    && finance_jobs.len() < 4
                {
                    if let Ok(bytes) = fs::read(&path) {
                        if let Ok(job) = serde_json::from_slice::<Value>(&bytes) {
                            finance_jobs.push(json!({
                                "id": id.to_string(),
                                "kind": job["kind"],
                                "payload": job["payload"],
                            }));
                        }
                    }
                }
            }
            let mut reply = json!({ "jobs": jobs });
            if !finance_jobs.is_empty() {
                reply["financeJobs"] = json!(finance_jobs);
            }
            if request["poProgress"] == true {
                reply["poProgress"] = json!(true);
            }
            Ok(reply)
        }
        Some("progress") => {
            let id = request["id"]
                .as_str()
                .and_then(|id| Uuid::parse_str(id).ok())
                .ok_or(io::ErrorKind::InvalidInput)?;
            let status = request["status"]
                .as_str()
                .filter(|status| matches!(*status, "checking" | "needs_prisma" | "signin"))
                .ok_or(io::ErrorKind::InvalidInput)?;
            if fresh(&root.join(format!("{id}.job"))) {
                let path = root.join(format!("{id}.progress"));
                let payload = serde_json::to_vec(status)?;
                if fs::read(&path).as_deref().ok() != Some(payload.as_slice()) {
                    let mut temp = tempfile::NamedTempFile::new_in(root)?;
                    temp.write_all(&payload)?;
                    temp.persist(path).map_err(|error| error.error)?;
                }
            }
            Ok(json!({ "ok": true }))
        }
        Some("complete") => {
            let id = request["id"]
                .as_str()
                .and_then(|id| Uuid::parse_str(id).ok())
                .ok_or(io::ErrorKind::InvalidInput)?;
            let status = request["status"]
                .as_str()
                .filter(|status| matches!(*status, "checked" | "review" | "signin" | "unavailable"))
                .ok_or(io::ErrorKind::InvalidInput)?;
            if fresh(&root.join(format!("{id}.job"))) {
                let _ = write_new(&root.join(format!("{id}.result")), &json!(status));
            }
            Ok(json!({ "ok": true }))
        }
        Some("complete_finance") => {
            let id = request["id"]
                .as_str()
                .and_then(|id| Uuid::parse_str(id).ok())
                .ok_or(io::ErrorKind::InvalidInput)?;
            if fresh(&root.join(format!("{id}.finjob"))) {
                let _ = write_new(&root.join(format!("{id}.finresult")), &request["result"]);
            }
            Ok(json!({ "ok": true }))
        }
        _ => Err(io::ErrorKind::InvalidInput.into()),
    }
}

pub fn serve(origin: &str) -> io::Result<()> {
    let root = folder()?;
    if paired_origin_in(&root).as_deref() != Some(origin) {
        return Err(io::ErrorKind::PermissionDenied.into());
    }
    let mut input = io::stdin().lock();
    let mut output = io::stdout().lock();
    #[cfg(windows)]
    let mut wake = None;
    loop {
        let Some(request) = read_message(&mut input)? else {
            return Ok(());
        };
        if paired_origin_in(&root).as_deref() != Some(origin) {
            return Err(io::ErrorKind::PermissionDenied.into());
        }
        #[cfg(windows)]
        let reply = if request["action"] == "watch" {
            let changed = if let Some(event) = &wake {
                wake::Wake::wait(event, 25_000)?
            } else {
                wake = Some(wake::Wake::open(&root)?);
                true
            };
            let mut reply = json!({ "watch": true, "rpc": true, "changed": changed });
            if changed && request["includeJobs"] == true {
                if let Ok(poll_reply) = process_in(
                    &root,
                    json!({ "action": "poll", "poProgress": request["poProgress"] == true }),
                ) {
                    if let (Some(target), Some(source)) =
                        (reply.as_object_mut(), poll_reply.as_object())
                    {
                        for (key, value) in source {
                            target.insert(key.clone(), value.clone());
                        }
                    }
                }
            }
            reply
        } else {
            process_in(&root, request).unwrap_or_else(|_| json!({ "ok": false }))
        };
        #[cfg(not(windows))]
        let reply = process_in(&root, request).unwrap_or_else(|_| json!({ "ok": false }));
        let bytes = serde_json::to_vec(&reply)?;
        output.write_all(&(bytes.len() as u32).to_le_bytes())?;
        output.write_all(&bytes)?;
        output.flush()?;
    }
}

fn read_message(input: &mut impl Read) -> io::Result<Option<Value>> {
    let mut length = [0; 4];
    if input.read(&mut length[..1])? == 0 {
        return Ok(None);
    }
    input.read_exact(&mut length[1..])?;
    let length = u32::from_le_bytes(length) as usize;
    if length == 0 || length > 8192 {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let mut bytes = vec![0; length];
    input.read_exact(&mut bytes)?;
    Ok(Some(serde_json::from_slice(&bytes).unwrap_or(Value::Null)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn paired_origin_in_reads_first_allowed_origin() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(paired_origin_in(dir.path()), None);

        fs::write(
            dir.path().join("native-host.json"),
            br#"{"allowed_origins":["chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/"]}"#,
        )
        .unwrap();
        assert_eq!(
            paired_origin_in(dir.path()).as_deref(),
            Some("chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/")
        );
    }

    #[test]
    fn parse_verdict_maps_known_and_unknown_values() {
        assert_eq!(parse_verdict("\"checked\""), "checked");
        assert_eq!(parse_verdict("\"review\""), "review");
        assert_eq!(parse_verdict("\"signin\""), "signin");
        assert_eq!(parse_verdict("\"other\""), "unavailable");
        assert_eq!(parse_verdict(""), "unavailable");
    }

    #[cfg(windows)]
    #[test]
    fn request_wake_reaches_a_waiting_native_host() {
        let dir = tempfile::tempdir().unwrap();
        let listening = wake::Wake::open(dir.path()).unwrap();
        assert!(!listening.wait(0).unwrap());
        let root = dir.path().to_owned();
        let signal = std::thread::spawn(move || wake::Wake::open(&root).unwrap().signal());
        assert!(listening.wait(2000).unwrap());
        signal.join().unwrap();
        assert!(
            !listening.wait(0).unwrap(),
            "The event should reset after a wake."
        );
    }

    #[test]
    fn progress_preserves_the_booking_until_prisma_is_ready() {
        let dir = tempfile::tempdir().unwrap();
        let id = Uuid::new_v4();
        write_new(
            &dir.path().join(format!("{id}.job")),
            &json!({ "po": "61507" }),
        )
        .unwrap();
        for status in ["needs_prisma", "checking", "signin", "checking"] {
            process_in(
                dir.path(),
                json!({ "action": "progress", "id": id, "status": status }),
            )
            .unwrap();
            let stored = fs::read_to_string(dir.path().join(format!("{id}.progress"))).unwrap();
            assert_eq!(serde_json::from_str::<Value>(&stored).unwrap(), status);
        }
        let pending =
            process_in(dir.path(), json!({ "action": "poll", "poProgress": true })).unwrap();
        assert_eq!(pending["poProgress"], true);
        assert_eq!(pending["jobs"][0]["id"], id.to_string());
        process_in(
            dir.path(),
            json!({ "action": "complete", "id": id, "status": "checked" }),
        )
        .unwrap();
        assert_eq!(
            process_in(dir.path(), json!({"action":"poll"})).unwrap()["jobs"],
            json!([])
        );
    }

    #[test]
    fn process_in_polls_and_completes_jobs_and_rejects_invalid_inputs() {
        let dir = tempfile::tempdir().unwrap();
        let id = Uuid::new_v4().to_string();
        let job_path = dir.path().join(format!("{id}.job"));
        write_new(&job_path, &json!({ "po": "61507" })).unwrap();
        fs::write(dir.path().join("ignored.txt"), b"ignore").unwrap();

        let polled = process_in(dir.path(), json!({ "action": "poll" })).unwrap();
        assert_eq!(
            polled,
            json!({ "jobs": [{ "id": id, "booking": { "po": "61507" } }] })
        );

        let completed = process_in(
            dir.path(),
            json!({ "action": "complete", "id": id, "status": "checked" }),
        )
        .unwrap();
        assert_eq!(completed, json!({ "ok": true }));
        assert_eq!(
            fs::read_to_string(dir.path().join(format!("{id}.result"))).unwrap(),
            "\"checked\""
        );

        let polled_after = process_in(dir.path(), json!({ "action": "poll" })).unwrap();
        assert_eq!(polled_after, json!({ "jobs": [] }));

        assert!(process_in(dir.path(), json!({ "action": "unknown" })).is_err());
        assert!(process_in(
            dir.path(),
            json!({ "action": "complete", "id": "not-a-uuid", "status": "checked" })
        )
        .is_err());
        assert!(process_in(
            dir.path(),
            json!({ "action": "complete", "id": id, "status": "bogus" })
        )
        .is_err());
    }
}
