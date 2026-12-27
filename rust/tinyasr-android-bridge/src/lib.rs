use std::panic::{catch_unwind, AssertUnwindSafe};
use std::sync::{Arc, Mutex};

use jni::objects::{JByteArray, JClass, JFloatArray, JObject, JObjectArray, JString};
use jni::sys::{jboolean, jfloat, jint, jlong, jsize, jstring};
use jni::JNIEnv;
use tinyasr::{Event, Files, Models, Options, Session, Vad, VadState};

pub const VAD_CHUNK_SAMPLES: usize = 512;

pub struct StandaloneVad {
    vad: Vad,
    state: VadState,
}

impl StandaloneVad {
    pub fn from_onnx(bytes: &[u8]) -> Result<Self, &'static str> {
        if bytes.is_empty() {
            return Err("silero_vad.onnx payload is empty");
        }
        let vad = Vad::from_onnx(bytes)?;
        Ok(Self {
            vad,
            state: VadState::new(),
        })
    }

    pub fn chunk(&mut self, samples: &[f32]) -> Result<f32, &'static str> {
        if samples.len() != VAD_CHUNK_SAMPLES {
            return Err("VAD chunk must contain exactly 512 samples");
        }
        let prob = self.vad.chunk(&mut self.state, samples);
        if !prob.is_finite() {
            return Err("Silero VAD returned non-finite probability");
        }
        Ok(prob.clamp(0.0, 1.0))
    }

    pub fn reset(&mut self) {
        self.state = VadState::new();
    }
}

fn throw_java(env: &mut JNIEnv, class_name: &str, message: &str) {
    let _ = env.throw_new(class_name, message);
}

#[no_mangle]
pub extern "system" fn Java_com_homecontrol_dashboard_TinyAsrVadBridge_nativeChunkSize(
    _env: JNIEnv,
    _class: JClass,
) -> jint {
    VAD_CHUNK_SAMPLES as jint
}

/// Reads a model file directly in Rust so the JVM never holds or copies the payload over JNI.
fn read_non_empty_file(path: &str, label: &str) -> Result<Vec<u8>, String> {
    if path.trim().is_empty() {
        return Err(format!("{} path is empty", label));
    }
    let bytes = std::fs::read(path).map_err(|err| format!("failed to read {}: {}", label, err))?;
    if bytes.is_empty() {
        return Err(format!("{} file is empty", label));
    }
    Ok(bytes)
}

#[no_mangle]
pub extern "system" fn Java_com_homecontrol_dashboard_TinyAsrVadBridge_nativeLoad<'local>(
    mut env: JNIEnv<'local>,
    _class: JClass<'local>,
    onnx_bytes: JByteArray<'local>,
) -> jlong {
    let bytes = match env.convert_byte_array(&onnx_bytes) {
        Ok(v) => v,
        Err(err) => {
            throw_java(&mut env, "java/lang/IllegalArgumentException", &err.to_string());
            return 0;
        }
    };

    let result = catch_unwind(AssertUnwindSafe(|| StandaloneVad::from_onnx(&bytes)));
    match result {
        Ok(Ok(instance)) => Box::into_raw(Box::new(Mutex::new(instance))) as jlong,
        Ok(Err(reason)) => {
            throw_java(&mut env, "java/lang/IllegalStateException", reason);
            0
        }
        Err(_) => {
            throw_java(
                &mut env,
                "java/lang/IllegalStateException",
                "panic while loading Silero VAD model",
            );
            0
        }
    }
}

#[no_mangle]
pub extern "system" fn Java_com_homecontrol_dashboard_TinyAsrVadBridge_nativeLoadFromPath<'local>(
    mut env: JNIEnv<'local>,
    _class: JClass<'local>,
    onnx_path: JString<'local>,
) -> jlong {
    if onnx_path.is_null() {
        throw_java(&mut env, "java/lang/IllegalArgumentException", "Silero VAD path must not be null");
        return 0;
    }
    let path = read_jstring(&mut env, &onnx_path);
    let result = catch_unwind(AssertUnwindSafe(|| {
        let bytes = read_non_empty_file(&path, "silero_vad.onnx")?;
        StandaloneVad::from_onnx(&bytes).map_err(|reason| reason.to_string())
    }));
    match result {
        Ok(Ok(instance)) => Box::into_raw(Box::new(Mutex::new(instance))) as jlong,
        Ok(Err(reason)) => {
            throw_java(&mut env, "java/lang/IllegalStateException", &reason);
            0
        }
        Err(_) => {
            throw_java(
                &mut env,
                "java/lang/IllegalStateException",
                "panic while loading Silero VAD model from path",
            );
            0
        }
    }
}

#[no_mangle]
pub extern "system" fn Java_com_homecontrol_dashboard_TinyAsrVadBridge_nativeChunk<'local>(
    mut env: JNIEnv<'local>,
    _class: JClass<'local>,
    handle: jlong,
    pcm512: JFloatArray<'local>,
) -> jfloat {
    if handle == 0 {
        throw_java(
            &mut env,
            "java/lang/IllegalStateException",
            "Silero VAD handle is closed",
        );
        return -1.0;
    }

    let len = match env.get_array_length(&pcm512) {
        Ok(n) => n as usize,
        Err(err) => {
            throw_java(&mut env, "java/lang/IllegalArgumentException", &err.to_string());
            return -1.0;
        }
    };
    if len != VAD_CHUNK_SAMPLES {
        throw_java(
            &mut env,
            "java/lang/IllegalArgumentException",
            "Silero VAD requires exactly 512 float samples",
        );
        return -1.0;
    }

    let mut samples = [0.0f32; VAD_CHUNK_SAMPLES];
    if let Err(err) = env.get_float_array_region(&pcm512, 0, &mut samples) {
        throw_java(&mut env, "java/lang/IllegalArgumentException", &err.to_string());
        return -1.0;
    }

    let ptr = handle as *const Mutex<StandaloneVad>;
    let result = catch_unwind(AssertUnwindSafe(|| {
        // SAFETY: handle comes from nativeLoad and stays valid until nativeFree.
        let mutex = unsafe { &*ptr };
        let mut guard = mutex
            .lock()
            .map_err(|_| "Silero VAD mutex poisoned")?;
        guard.chunk(&samples)
    }));

    match result {
        Ok(Ok(prob)) => prob,
        Ok(Err(reason)) => {
            throw_java(&mut env, "java/lang/IllegalStateException", reason);
            -1.0
        }
        Err(_) => {
            throw_java(
                &mut env,
                "java/lang/IllegalStateException",
                "panic during Silero VAD inference",
            );
            -1.0
        }
    }
}

#[no_mangle]
pub extern "system" fn Java_com_homecontrol_dashboard_TinyAsrVadBridge_nativeReset(
    _env: JNIEnv,
    _class: JClass,
    handle: jlong,
) {
    if handle == 0 {
        return;
    }
    let ptr = handle as *const Mutex<StandaloneVad>;
    let _ = catch_unwind(AssertUnwindSafe(|| {
        // SAFETY: handle comes from nativeLoad and stays valid until nativeFree.
        let mutex = unsafe { &*ptr };
        if let Ok(mut guard) = mutex.lock() {
            guard.reset();
        }
    }));
}

#[no_mangle]
pub extern "system" fn Java_com_homecontrol_dashboard_TinyAsrVadBridge_nativeFree(
    _env: JNIEnv,
    _class: JClass,
    handle: jlong,
) {
    if handle == 0 {
        return;
    }
    let ptr = handle as *mut Mutex<StandaloneVad>;
    let _ = catch_unwind(AssertUnwindSafe(|| {
        // SAFETY: caller transfers ownership back once via nativeFree.
        unsafe {
            drop(Box::from_raw(ptr));
        }
    }));
}

// ---------------------------------------------------------------------------------------------
// TinyASR engine (Persian Lombalo, en-fa.tzf) on the same libtinyasr_bridge.so.
//
// Ownership: a models handle is `Mutex<Arc<Models>>`. Every session clones that Arc into its
// `SessionBox`, so `nativeFreeModels` only drops the handle's own reference and the models stay
// alive until the last session is freed. `set_threads` needs `&mut Models`, so it succeeds only
// when no session holds a clone (`Arc::get_mut`).
// ---------------------------------------------------------------------------------------------

/// Upper bound for a host-requested thread count.
const MAX_THREADS: usize = 64;

/// Upper bound for context-biasing phrases accepted from the host.
pub const MAX_BIAS_PHRASES: usize = 64;
/// Upper bound (bytes, after trimming) for one biasing phrase.
pub const MAX_BIAS_PHRASE_LEN: usize = 128;

/// Context-biasing weight: non-finite or non-positive values disable biasing; the maximum is 10.
pub fn clamp_bias_weight(weight: f32) -> f32 {
    if !weight.is_finite() || weight <= 0.0 {
        return 0.0;
    }
    weight.min(10.0)
}

/// Trims, drops empty or oversized phrases, removes duplicates, and caps the list.
pub fn sanitize_bias_phrases(raw: Vec<String>) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for item in raw {
        if out.len() >= MAX_BIAS_PHRASES {
            break;
        }
        let trimmed = item.trim();
        if trimmed.is_empty() || trimmed.len() > MAX_BIAS_PHRASE_LEN {
            continue;
        }
        if !out.iter().any(|existing| existing == trimmed) {
            out.push(trimmed.to_string());
        }
    }
    out
}

#[cfg(any(target_os = "android", target_os = "linux"))]
extern "C" {
    // Declared directly (no libc crate) to keep the Cargo.lock change to the tinyasr rev alone.
    fn sched_setaffinity(pid: i32, cpusetsize: usize, mask: *const u64) -> i32;
}

/// Pins the calling thread to the big cores (cpu_capacity within 90% of the largest) and returns how many
/// there are; 0 when capacities are unknown or the affinity call fails, leaving the thread unpinned.
#[cfg(any(target_os = "android", target_os = "linux"))]
pub fn pin_to_big_cores_impl() -> i32 {
    use std::fs;
    const CPU_SET_WORDS: usize = 16; // 1024 CPUs: the glibc/bionic cpu_set_t size
    const CPU_SET_BITS: usize = CPU_SET_WORDS * 64;

    let mut caps: Vec<(usize, i32)> = Vec::new();
    let mut max_cap: i32 = 0;
    for cpu in 0..CPU_SET_BITS {
        let path = format!("/sys/devices/system/cpu/cpu{}/cpu_capacity", cpu);
        // Offline CPUs may lack the file; skip them rather than stop the scan.
        let content = match fs::read_to_string(&path) {
            Ok(c) => c,
            Err(_) => continue,
        };
        let cap = content.trim().parse::<i32>().unwrap_or(0);
        if cap > max_cap {
            max_cap = cap;
        }
        caps.push((cpu, cap));
    }
    if max_cap <= 0 || caps.is_empty() {
        return 0;
    }

    let mut mask = [0u64; CPU_SET_WORDS];
    let mut big_count: i32 = 0;
    for (cpu, cap) in caps {
        if cap.saturating_mul(10) >= max_cap.saturating_mul(9) {
            mask[cpu / 64] |= 1u64 << (cpu % 64);
            big_count += 1;
        }
    }
    if big_count == 0 {
        return 0;
    }
    // SAFETY: `mask` is a fully initialised cpu_set_t-sized buffer; pid 0 means the calling thread.
    let rc = unsafe { sched_setaffinity(0, std::mem::size_of_val(&mask), mask.as_ptr()) };
    if rc != 0 {
        return 0;
    }
    big_count
}

#[cfg(not(any(target_os = "android", target_os = "linux")))]
pub fn pin_to_big_cores_impl() -> i32 {
    0
}

type ModelsHandle = Mutex<Arc<Models>>;

/// A live session with the Arc it borrows from. Field order matters: `session` is dropped before
/// `_models`, so the borrowed `Models` is still alive while the session is torn down.
pub struct SessionBox {
    session: Session<'static>,
    _models: Arc<Models>,
    /// Reused PCM copy buffer: avoids a fresh Vec allocation on every 32ms frame.
    scratch: Vec<f32>,
}

type SessionHandle = Mutex<SessionBox>;

/// Checks a host-supplied sample count against the array capacity.
pub fn validate_sample_count(sample_count: i32, capacity: usize) -> Result<usize, &'static str> {
    if sample_count < 0 {
        return Err("sampleCount must not be negative");
    }
    let n = sample_count as usize;
    if n > capacity {
        return Err("sampleCount exceeds the pcm array length");
    }
    Ok(n)
}

/// Loads the recognizer and VAD from memory. Empty payloads are rejected before parsing.
pub fn load_models(asr: &[u8], vad: &[u8], threads: usize) -> Result<Models, &'static str> {
    if asr.is_empty() {
        return Err("TinyASR recognizer payload is empty");
    }
    if vad.is_empty() {
        return Err("TinyASR VAD payload is empty");
    }
    let mut models = Models::load(Files { asr, vad })?;
    models.set_threads(threads.clamp(1, MAX_THREADS));
    Ok(models)
}

fn set_models_threads(models: &ModelsHandle, threads: usize) -> Result<(), &'static str> {
    let mut guard = models.lock().map_err(|_| "TinyASR models mutex poisoned")?;
    match Arc::get_mut(&mut *guard) {
        Some(m) => {
            m.set_threads(threads.clamp(1, MAX_THREADS));
            Ok(())
        }
        None => Err("TinyASR threads cannot change while a session is open"),
    }
}

fn open_session(
    models: &ModelsHandle,
    langs: &str,
    start_lang: &str,
    beam: i32,
    low_cpu: bool,
) -> Result<SessionBox, &'static str> {
    open_session_with_bias(models, langs, start_lang, beam, low_cpu, &[], 0.0)
}

fn open_session_with_bias(
    models: &ModelsHandle,
    langs: &str,
    start_lang: &str,
    beam: i32,
    low_cpu: bool,
    phrases: &[String],
    bias_weight: f32,
) -> Result<SessionBox, &'static str> {
    let arc: Arc<Models> = {
        let guard = models.lock().map_err(|_| "TinyASR models mutex poisoned")?;
        Arc::clone(&*guard)
    };
    let codes: Vec<&str> = langs
        .split(',')
        .map(str::trim)
        .filter(|c| !c.is_empty())
        .collect();
    let beam = if beam <= 0 {
        tinyasr::DEFAULT_BEAM
    } else {
        (beam as usize).min(16)
    };
    let opt = Options {
        start_lang: start_lang.trim().to_string(),
        beam,
        low_cpu,
        ..Default::default()
    };
    // SAFETY: `_models` keeps this Arc's allocation alive, and `session` is declared before it, so
    // it is dropped first. The reference never leaves SessionBox.
    let models_ref: &'static Models = unsafe { &*Arc::as_ptr(&arc) };
    let mut session = Session::new(models_ref, &codes, opt);
    let weight = clamp_bias_weight(bias_weight);
    if !phrases.is_empty() && weight > 0.0 {
        let refs: Vec<&str> = phrases.iter().map(String::as_str).collect();
        session.set_context_phrases(&refs, weight);
    }
    Ok(SessionBox {
        session,
        _models: arc,
        scratch: Vec::new(),
    })
}

fn push_json_str(out: &mut String, s: &str) {
    out.push('"');
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
}

fn json_num(v: f64, precision: usize) -> String {
    if v.is_finite() {
        format!("{:.*}", precision, v)
    } else {
        "0".to_string()
    }
}

fn push_words(out: &mut String, words: &[tinyasr::Word]) {
    out.push('[');
    for (i, w) in words.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        out.push_str("{\"text\":");
        push_json_str(out, &w.text);
        out.push_str(",\"start\":");
        out.push_str(&json_num(w.start as f64, 2));
        out.push_str(",\"end\":");
        out.push_str(&json_num(w.end as f64, 2));
        if w.join {
            out.push_str(",\"join\":true");
        }
        out.push('}');
    }
    out.push(']');
}

/// Events as the JSON array the Java side parses (`TinyAsrEventParser`).
pub fn events_to_json(events: &[Event]) -> String {
    let mut out = String::from("[");
    for (i, e) in events.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        match e {
            Event::Commit(words) => {
                out.push_str("{\"type\":\"commit\",\"words\":");
                push_words(&mut out, words);
                out.push('}');
            }
            Event::Replace(words) => {
                out.push_str("{\"type\":\"replace\",\"words\":");
                push_words(&mut out, words);
                out.push('}');
            }
            Event::Partial { open, tail } => {
                out.push_str("{\"type\":\"partial\",\"open\":");
                push_words(&mut out, open);
                out.push_str(",\"tail\":");
                push_words(&mut out, tail);
                out.push('}');
            }
            Event::Language(lang) => {
                out.push_str("{\"type\":\"language\",\"lang\":");
                push_json_str(&mut out, lang);
                out.push('}');
            }
            Event::Eou { at, p } => {
                out.push_str("{\"type\":\"eou\",\"at\":");
                out.push_str(&json_num(*at as f64, 2));
                out.push_str(",\"p\":");
                out.push_str(&json_num(*p as f64, 3));
                out.push('}');
            }
        }
    }
    out.push(']');
    out
}

/// Reads a Java `String[]` into sanitized biasing phrases; null or unreadable entries are skipped.
///
/// Every JNI string is converted to an owned `String` inside `owned_java_string`, so no
/// `JString` / `JavaStr` borrow outlives the local value that backs it.
fn read_java_string_array(env: &mut JNIEnv, array: &JObjectArray) -> Vec<String> {
    if array.is_null() {
        return Vec::new();
    }
    let len = match env.get_array_length(array) {
        Ok(n) if n > 0 => (n as usize).min(MAX_BIAS_PHRASES),
        _ => return Vec::new(),
    };
    let mut entries: Vec<Option<String>> = Vec::with_capacity(len);
    for idx in 0..len {
        let entry = match env.get_object_array_element(array, idx as jsize) {
            Ok(obj) => owned_java_string(env, obj),
            Err(_) => None,
        };
        entries.push(entry);
    }
    phrases_from_entries(entries)
}

/// Converts one Java string element into an owned Rust `String`.
///
/// Returns `None` for a null element or when the JVM cannot provide the characters.
/// The `JString` wrapper and the `JavaStr` borrowed from it are both dropped before this
/// function returns; only the owned `String` escapes.
fn owned_java_string(env: &mut JNIEnv, obj: JObject) -> Option<String> {
    if obj.is_null() {
        return None;
    }
    let jstr = JString::from(obj);
    let java_str = env.get_string(&jstr).ok()?;
    let owned: String = String::from(java_str);

    Some(owned)
}

/// Drops unreadable (`None`) entries, then applies the same trim, dedup, and cap rules as
/// `sanitize_bias_phrases`. Pure function, so it is testable without a JVM.
fn phrases_from_entries(entries: Vec<Option<String>>) -> Vec<String> {
    let present: Vec<String> = entries.into_iter().flatten().collect();

    sanitize_bias_phrases(present)
}

fn throw_illegal_state(env: &mut JNIEnv, message: &str) {
    throw_java(env, "java/lang/IllegalStateException", message);
}

fn throw_illegal_argument(env: &mut JNIEnv, message: &str) {
    throw_java(env, "java/lang/IllegalArgumentException", message);
}

fn to_jstring(env: &mut JNIEnv, s: String) -> jstring {
    match env.new_string(s) {
        Ok(js) => js.into_raw(),
        Err(_) => std::ptr::null_mut(),
    }
}

fn read_jstring(env: &mut JNIEnv, s: &JString) -> String {
    if s.is_null() {
        return String::new();
    }
    match env.get_string(s) {
        Ok(js) => js.into(),
        Err(_) => String::new(),
    }
}

/// Runs `f` on the models behind `handle`, or returns `default` after throwing.
fn models_query<T>(env: &mut JNIEnv, handle: jlong, default: T, f: impl FnOnce(&Models) -> T) -> T {
    if handle == 0 {
        throw_illegal_state(env, "TinyASR models handle is closed");
        return default;
    }
    let ptr = handle as *const ModelsHandle;
    let result = catch_unwind(AssertUnwindSafe(|| {
        // SAFETY: the handle comes from nativeLoadModels and is freed only by nativeFreeModels.
        let cell = unsafe { &*ptr };
        let guard = cell.lock().map_err(|_| "TinyASR models mutex poisoned")?;
        Ok::<T, &'static str>(f(&**guard))
    }));
    match result {
        Ok(Ok(v)) => v,
        Ok(Err(reason)) => {
            throw_illegal_state(env, reason);
            default
        }
        Err(_) => {
            throw_illegal_state(env, "panic while querying TinyASR models");
            default
        }
    }
}

/// Runs `f` on the session behind `handle`; `None` after throwing.
fn with_session<T>(
    env: &mut JNIEnv,
    handle: jlong,
    f: impl FnOnce(&mut JNIEnv, &mut SessionBox) -> T,
) -> Option<T> {
    if handle == 0 {
        throw_illegal_state(env, "TinyASR session handle is closed");
        return None;
    }
    let ptr = handle as *const SessionHandle;
    let result = catch_unwind(AssertUnwindSafe(|| {
        // SAFETY: the handle comes from nativeSessionNew and is freed only by nativeSessionFree.
        let cell = unsafe { &*ptr };
        let mut guard = cell.lock().map_err(|_| "TinyASR session mutex poisoned")?;
        Ok::<T, &'static str>(f(env, &mut *guard))
    }));
    match result {
        Ok(Ok(v)) => Some(v),
        Ok(Err(reason)) => {
            throw_illegal_state(env, reason);
            None
        }
        Err(_) => {
            throw_illegal_state(env, "panic during TinyASR session call");
            None
        }
    }
}

#[no_mangle]
pub extern "system" fn Java_com_homecontrol_dashboard_TinyAsrEngineBridge_nativeLoadModels<'local>(
    mut env: JNIEnv<'local>,
    _class: JClass<'local>,
    asr_bytes: JByteArray<'local>,
    vad_bytes: JByteArray<'local>,
    threads: jint,
) -> jlong {
    if asr_bytes.is_null() || vad_bytes.is_null() {
        throw_illegal_argument(&mut env, "TinyASR model payloads must not be null");
        return 0;
    }
    let asr = match env.convert_byte_array(&asr_bytes) {
        Ok(v) => v,
        Err(err) => {
            throw_illegal_argument(&mut env, &err.to_string());
            return 0;
        }
    };
    let vad = match env.convert_byte_array(&vad_bytes) {
        Ok(v) => v,
        Err(err) => {
            throw_illegal_argument(&mut env, &err.to_string());
            return 0;
        }
    };
    let threads = if threads < 1 { 1 } else { threads as usize };

    let result = catch_unwind(AssertUnwindSafe(|| load_models(&asr, &vad, threads)));
    match result {
        Ok(Ok(models)) => Box::into_raw(Box::new(Mutex::new(Arc::new(models)))) as jlong,
        Ok(Err(reason)) => {
            throw_illegal_state(&mut env, reason);
            0
        }
        Err(_) => {
            throw_illegal_state(&mut env, "panic while loading TinyASR models");
            0
        }
    }
}

#[no_mangle]
pub extern "system" fn Java_com_homecontrol_dashboard_TinyAsrEngineBridge_nativeLoadModelsFromPaths<'local>(
    mut env: JNIEnv<'local>,
    _class: JClass<'local>,
    asr_path: JString<'local>,
    vad_path: JString<'local>,
    threads: jint,
) -> jlong {
    if asr_path.is_null() || vad_path.is_null() {
        throw_illegal_argument(&mut env, "TinyASR model paths must not be null");
        return 0;
    }
    let asr_file = read_jstring(&mut env, &asr_path);
    let vad_file = read_jstring(&mut env, &vad_path);
    let threads = if threads < 1 { 1 } else { threads as usize };

    let result = catch_unwind(AssertUnwindSafe(|| {
        let asr = read_non_empty_file(&asr_file, "TinyASR recognizer")?;
        let vad = read_non_empty_file(&vad_file, "TinyASR VAD")?;
        load_models(&asr, &vad, threads).map_err(|reason| reason.to_string())
    }));
    match result {
        Ok(Ok(models)) => Box::into_raw(Box::new(Mutex::new(Arc::new(models)))) as jlong,
        Ok(Err(reason)) => {
            throw_illegal_state(&mut env, &reason);
            0
        }
        Err(_) => {
            throw_illegal_state(&mut env, "panic while loading TinyASR models from path");
            0
        }
    }
}

#[no_mangle]
pub extern "system" fn Java_com_homecontrol_dashboard_TinyAsrEngineBridge_nativeSetThreads<'local>(
    mut env: JNIEnv<'local>,
    _class: JClass<'local>,
    models_handle: jlong,
    threads: jint,
) {
    if models_handle == 0 {
        throw_illegal_state(&mut env, "TinyASR models handle is closed");
        return;
    }
    let ptr = models_handle as *const ModelsHandle;
    let threads = if threads < 1 { 1 } else { threads as usize };
    let result = catch_unwind(AssertUnwindSafe(|| {
        // SAFETY: the handle is live until nativeFreeModels.
        let cell = unsafe { &*ptr };
        set_models_threads(cell, threads)
    }));
    match result {
        Ok(Ok(())) => {}
        Ok(Err(reason)) => throw_illegal_state(&mut env, reason),
        Err(_) => throw_illegal_state(&mut env, "panic while setting TinyASR threads"),
    }
}

#[no_mangle]
pub extern "system" fn Java_com_homecontrol_dashboard_TinyAsrEngineBridge_nativeChunkMs<'local>(
    mut env: JNIEnv<'local>,
    _class: JClass<'local>,
    models_handle: jlong,
) -> jint {
    models_query(&mut env, models_handle, 0, |m| m.chunk_ms() as jint)
}

#[no_mangle]
pub extern "system" fn Java_com_homecontrol_dashboard_TinyAsrEngineBridge_nativeLangCount<'local>(
    mut env: JNIEnv<'local>,
    _class: JClass<'local>,
    models_handle: jlong,
) -> jint {
    models_query(&mut env, models_handle, 0, |m| m.langs().len() as jint)
}

#[no_mangle]
pub extern "system" fn Java_com_homecontrol_dashboard_TinyAsrEngineBridge_nativeLangAt<'local>(
    mut env: JNIEnv<'local>,
    _class: JClass<'local>,
    models_handle: jlong,
    index: jint,
) -> jstring {
    let code = models_query(&mut env, models_handle, String::new(), |m| {
        let langs = m.langs();
        usize::try_from(index)
            .ok()
            .and_then(|i| langs.get(i))
            .map(|l| l.to_string())
            .unwrap_or_default()
    });
    to_jstring(&mut env, code)
}

#[no_mangle]
pub extern "system" fn Java_com_homecontrol_dashboard_TinyAsrEngineBridge_nativeFreeModels(
    _env: JNIEnv,
    _class: JClass,
    models_handle: jlong,
) {
    if models_handle == 0 {
        return;
    }
    let ptr = models_handle as *mut ModelsHandle;
    let _ = catch_unwind(AssertUnwindSafe(|| {
        // SAFETY: ownership of the handle returns once. Sessions keep their own Arc clones.
        unsafe {
            drop(Box::from_raw(ptr));
        }
    }));
}

#[no_mangle]
pub extern "system" fn Java_com_homecontrol_dashboard_TinyAsrEngineBridge_nativeSessionNew<'local>(
    mut env: JNIEnv<'local>,
    _class: JClass<'local>,
    models_handle: jlong,
    langs: JString<'local>,
    start_lang: JString<'local>,
    beam: jint,
    low_cpu: jboolean,
) -> jlong {
    if models_handle == 0 {
        throw_illegal_state(&mut env, "TinyASR models handle is closed");
        return 0;
    }
    let langs_text = read_jstring(&mut env, &langs);
    let start_text = read_jstring(&mut env, &start_lang);
    let ptr = models_handle as *const ModelsHandle;
    let result = catch_unwind(AssertUnwindSafe(|| {
        // SAFETY: the handle is live until nativeFreeModels.
        let cell = unsafe { &*ptr };
        open_session(cell, &langs_text, &start_text, beam, low_cpu != 0)
    }));
    match result {
        Ok(Ok(session)) => Box::into_raw(Box::new(Mutex::new(session))) as jlong,
        Ok(Err(reason)) => {
            throw_illegal_state(&mut env, reason);
            0
        }
        Err(_) => {
            throw_illegal_state(&mut env, "panic while creating TinyASR session");
            0
        }
    }
}

#[no_mangle]
pub extern "system" fn Java_com_homecontrol_dashboard_TinyAsrEngineBridge_nativeSessionNewWithBias<'local>(
    mut env: JNIEnv<'local>,
    _class: JClass<'local>,
    models_handle: jlong,
    langs: JString<'local>,
    start_lang: JString<'local>,
    beam: jint,
    low_cpu: jboolean,
    bias_phrases: JObjectArray<'local>,
    bias_weight: jfloat,
) -> jlong {
    if models_handle == 0 {
        throw_illegal_state(&mut env, "TinyASR models handle is closed");
        return 0;
    }
    let langs_text = read_jstring(&mut env, &langs);
    let start_text = read_jstring(&mut env, &start_lang);
    let phrases = read_java_string_array(&mut env, &bias_phrases);
    let ptr = models_handle as *const ModelsHandle;
    let result = catch_unwind(AssertUnwindSafe(|| {
        // SAFETY: the handle is live until nativeFreeModels.
        let cell = unsafe { &*ptr };
        open_session_with_bias(cell, &langs_text, &start_text, beam, low_cpu != 0, &phrases, bias_weight)
    }));
    match result {
        Ok(Ok(session)) => Box::into_raw(Box::new(Mutex::new(session))) as jlong,
        Ok(Err(reason)) => {
            throw_illegal_state(&mut env, reason);
            0
        }
        Err(_) => {
            throw_illegal_state(&mut env, "panic while creating TinyASR session");
            0
        }
    }
}

#[no_mangle]
pub extern "system" fn Java_com_homecontrol_dashboard_TinyAsrEngineBridge_nativeEngineVersion(
    _env: JNIEnv,
    _class: JClass,
) -> jint {
    tinyasr::version() as jint
}

#[no_mangle]
pub extern "system" fn Java_com_homecontrol_dashboard_TinyAsrEngineBridge_nativePinToBigCores(
    _env: JNIEnv,
    _class: JClass,
) -> jint {
    catch_unwind(AssertUnwindSafe(pin_to_big_cores_impl)).unwrap_or(0)
}

#[no_mangle]
pub extern "system" fn Java_com_homecontrol_dashboard_TinyAsrEngineBridge_nativeSessionPush<'local>(
    mut env: JNIEnv<'local>,
    _class: JClass<'local>,
    session_handle: jlong,
    pcm: JFloatArray<'local>,
    sample_count: jint,
) -> jstring {
    if pcm.is_null() {
        throw_illegal_argument(&mut env, "pcm must not be null");
        return std::ptr::null_mut();
    }
    let capacity = match env.get_array_length(&pcm) {
        Ok(n) => n as usize,
        Err(err) => {
            throw_illegal_argument(&mut env, &err.to_string());
            return std::ptr::null_mut();
        }
    };
    let n = match validate_sample_count(sample_count, capacity) {
        Ok(n) => n,
        Err(reason) => {
            throw_illegal_argument(&mut env, reason);
            return std::ptr::null_mut();
        }
    };
    let json = with_session(&mut env, session_handle, |env, sb| {
        sb.scratch.clear();
        sb.scratch.resize(n, 0.0f32);
        if n > 0 {
            if let Err(err) = env.get_float_array_region(&pcm, 0, &mut sb.scratch) {
                throw_java(env, "java/lang/IllegalArgumentException", &err.to_string());
                return None;
            }
        }
        let events = sb.session.push(&sb.scratch);
        if events.is_empty() {
            return Some(String::new());
        }
        Some(events_to_json(&events))
    });
    match json {
        Some(Some(j)) if !j.is_empty() => to_jstring(&mut env, j),
        _ => std::ptr::null_mut(),
    }
}

#[no_mangle]
pub extern "system" fn Java_com_homecontrol_dashboard_TinyAsrEngineBridge_nativeSessionFinish<'local>(
    mut env: JNIEnv<'local>,
    _class: JClass<'local>,
    session_handle: jlong,
) -> jstring {
    let json = with_session(&mut env, session_handle, |_env, sb| {
        events_to_json(&sb.session.finish())
    });
    match json {
        Some(j) => to_jstring(&mut env, j),
        None => std::ptr::null_mut(),
    }
}

#[no_mangle]
pub extern "system" fn Java_com_homecontrol_dashboard_TinyAsrEngineBridge_nativeSessionLang<'local>(
    mut env: JNIEnv<'local>,
    _class: JClass<'local>,
    session_handle: jlong,
) -> jstring {
    let lang = with_session(&mut env, session_handle, |_env, sb| sb.session.lang().to_string());
    match lang {
        Some(l) => to_jstring(&mut env, l),
        None => std::ptr::null_mut(),
    }
}

#[no_mangle]
pub extern "system" fn Java_com_homecontrol_dashboard_TinyAsrEngineBridge_nativeSessionFree(
    _env: JNIEnv,
    _class: JClass,
    session_handle: jlong,
) {
    if session_handle == 0 {
        return;
    }
    let ptr = session_handle as *mut SessionHandle;
    let _ = catch_unwind(AssertUnwindSafe(|| {
        // SAFETY: ownership of the session handle returns once. Dropping it releases its models Arc.
        unsafe {
            drop(Box::from_raw(ptr));
        }
    }));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn read_non_empty_file_rejects_empty_and_missing_paths() {
        assert!(read_non_empty_file("", "model").is_err());
        assert!(read_non_empty_file("   ", "model").is_err());
        assert!(read_non_empty_file("/definitely/missing/tinyasr.tzf", "model").is_err());
    }

    #[test]
    fn tinyasr_rejects_empty_payloads_without_panic() {
        assert!(load_models(&[], b"vad", 1).is_err());
        assert!(load_models(b"asr", &[], 1).is_err());
    }

    #[test]
    fn tinyasr_rejects_corrupt_payloads_without_panic() {
        assert!(load_models(b"not-a-tzf", b"not-an-onnx", 1).is_err());
    }

    #[test]
    fn sample_count_out_of_range_is_rejected_cleanly() {
        assert!(validate_sample_count(-1, 512).is_err());
        assert!(validate_sample_count(513, 512).is_err());
        assert_eq!(validate_sample_count(512, 512), Ok(512));
        assert_eq!(validate_sample_count(0, 0), Ok(0));
    }

    #[test]
    fn event_json_escapes_quotes_and_control_chars() {
        let json = events_to_json(&[Event::Language("a\"b\n".to_string())]);
        assert_eq!(json, "[{\"type\":\"language\",\"lang\":\"a\\\"b\\n\"}]");
    }

    #[test]
    fn rejects_empty_onnx_payload() {
        assert!(StandaloneVad::from_onnx(&[]).is_err());
    }

    #[test]
    fn rejects_corrupt_onnx_payload() {
        assert!(StandaloneVad::from_onnx(b"not-an-onnx-file").is_err());
    }

    #[test]
    fn chunk_constant_matches_silero_512() {
        assert_eq!(VAD_CHUNK_SAMPLES, 512);
    }

    #[test]
    fn sanitize_bias_phrases_trims_dedups_and_caps() {
        let mut input = vec![
            "  هی خانه  ".to_string(),
            "".to_string(),
            "هی خانه".to_string(),
            "چراغ پذیرایی".to_string(),
        ];
        for i in 0..80 {
            input.push(format!("term_{}", i));
        }
        let clean = sanitize_bias_phrases(input);
        assert_eq!(clean[0], "هی خانه");
        assert_eq!(clean[1], "چراغ پذیرایی");
        assert_eq!(clean.len(), MAX_BIAS_PHRASES);
    }

    #[test]
    fn phrases_from_entries_skips_null_and_unreadable_entries() {
        let entries = vec![
            None,
            Some("  هی خانه  ".to_string()),
            None,
            Some("".to_string()),
            Some("چراغ پذیرایی".to_string()),
            None,
            Some("هی خانه".to_string()),
        ];
        assert_eq!(
            phrases_from_entries(entries),
            vec!["هی خانه".to_string(), "چراغ پذیرایی".to_string()]
        );
    }

    #[test]
    fn phrases_from_entries_all_null_yields_empty() {
        assert!(phrases_from_entries(vec![None, None, None]).is_empty());
        assert!(phrases_from_entries(Vec::new()).is_empty());
    }

    #[test]
    fn phrases_from_entries_caps_at_max_and_keeps_order() {
        let mut entries: Vec<Option<String>> = Vec::new();
        for i in 0..(MAX_BIAS_PHRASES + 20) {
            if i % 3 == 0 {
                entries.push(None);
            }
            entries.push(Some(format!("term_{}", i)));
        }
        let clean = phrases_from_entries(entries);
        assert_eq!(clean.len(), MAX_BIAS_PHRASES);
        assert_eq!(clean[0], "term_0");
        assert_eq!(clean[1], "term_1");
        assert_eq!(clean[MAX_BIAS_PHRASES - 1], format!("term_{}", MAX_BIAS_PHRASES - 1));
    }

    #[test]
    fn phrases_from_entries_drops_oversized_and_duplicate_phrases() {
        let long = "ا".repeat(MAX_BIAS_PHRASE_LEN + 1);
        let entries = vec![
            Some(long),
            Some("x".to_string()),
            Some(" x ".to_string()),
            None,
            Some("y".to_string()),
        ];
        assert_eq!(phrases_from_entries(entries), vec!["x".to_string(), "y".to_string()]);
    }

    #[test]
    fn clamp_bias_weight_handles_invalid_and_bounds() {
        assert_eq!(clamp_bias_weight(f32::NAN), 0.0);
        assert_eq!(clamp_bias_weight(-2.0), 0.0);
        assert_eq!(clamp_bias_weight(2.5), 2.5);
        assert_eq!(clamp_bias_weight(50.0), 10.0);
    }

    #[test]
    fn replace_event_is_emitted_with_its_own_type() {
        let json = events_to_json(&[Event::Replace(vec![tinyasr::Word {
            text: "سلام".to_string(),
            start: 0.0,
            end: 0.5,
            join: false,
        }])]);
        assert!(json.starts_with("[{\"type\":\"replace\",\"words\":["));
    }
}
