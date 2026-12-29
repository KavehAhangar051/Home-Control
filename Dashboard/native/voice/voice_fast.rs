//! Fast single-utterance Silero VAD + ContextGraph decoder C API for smart-home voice commands.
#![allow(unsafe_code)]

use alloc::boxed::Box;
use alloc::string::String;
use alloc::vec::Vec;
use core::ffi::{CStr, c_char};

use crate::Models;
use crate::context::{ContextGraph, DEFAULT_CONTEXT_SCORE};
use crate::session::{SR, TAIL};
use crate::text::words;
use crate::vad::{CHUNK, VadState};

/// Fast voice-command decoder holding reusable Silero VAD state and compiled context graph.
pub struct FastDecoder {
    m: &'static Models,
    lang: usize,
    beam: usize,
    vad: VadState,
    vad_in: bool,
    pending: Vec<f32>,
    ctx: Option<ContextGraph>,
    out: Vec<u8>,
}

unsafe fn cstr_to_str<'a>(p: *const c_char) -> &'a str {
    if p.is_null() {
        return "";
    }
    unsafe { CStr::from_ptr(p) }.to_str().unwrap_or("")
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn tinyasr_fast_new(
    m: *const Models,
    lang: *const c_char,
    beam: u32,
) -> *mut FastDecoder {
    let Some(m): Option<&'static Models> = (unsafe { m.as_ref() }) else {
        return core::ptr::null_mut();
    };
    let lang_code = unsafe { cstr_to_str(lang) };
    let lang_idx = m.asr.lang_index(lang_code).unwrap_or(0);
    // beam >= 2 is required so Model::search executes beam search with ContextGraph biasing.
    let beam = (beam as usize).max(2);
    Box::into_raw(Box::new(FastDecoder {
        m,
        lang: lang_idx,
        beam,
        vad: VadState::new(),
        vad_in: false,
        pending: Vec::with_capacity(CHUNK),
        ctx: None,
        out: Vec::new(),
    }))
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn tinyasr_fast_set_context(
    f: *mut FastDecoder,
    phrases_newline: *const c_char,
    score: f32,
) {
    let Some(f) = (unsafe { f.as_mut() }) else {
        return;
    };
    let raw = unsafe { cstr_to_str(phrases_newline) };
    let phrases: Vec<&str> = raw
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .collect();
    if phrases.is_empty() {
        f.ctx = None;
        return;
    }
    let resolved_score = if score > 0.0 && score.is_finite() {
        score
    } else {
        DEFAULT_CONTEXT_SCORE
    };
    f.ctx = f
        .m
        .asr
        .build_context_phrases(f.lang, &phrases, resolved_score);
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn tinyasr_fast_reset_vad(f: *mut FastDecoder) {
    let Some(f) = (unsafe { f.as_mut() }) else {
        return;
    };
    f.vad = VadState::new();
    f.vad_in = false;
    f.pending.clear();
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn tinyasr_fast_vad(
    f: *mut FastDecoder,
    pcm: *const f32,
    n: usize,
) -> i32 {
    let Some(f) = (unsafe { f.as_mut() }) else {
        return 0;
    };
    if pcm.is_null() || n == 0 {
        return i32::from(f.vad_in);
    }
    let samples = unsafe { core::slice::from_raw_parts(pcm, n) };
    f.pending.extend_from_slice(samples);
    let (vad_on, vad_off) = (f.m.asr.vad_on, f.m.asr.vad_off);
    while f.pending.len() >= CHUNK {
        let chunk: Vec<f32> = f.pending.drain(..CHUNK).collect();
        let p = f.m.vad.chunk(&mut f.vad, &chunk);
        f.vad_in = p > vad_on || (f.vad_in && p > vad_off);
    }
    i32::from(f.vad_in)
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn tinyasr_fast_decode(
    f: *mut FastDecoder,
    pcm: *const f32,
    n: usize,
) -> *const c_char {
    let Some(f) = (unsafe { f.as_mut() }) else {
        return core::ptr::null();
    };
    if pcm.is_null() || n < (SR as usize / 5) {
        f.out.clear();
        f.out.push(0);
        return f.out.as_ptr() as *const c_char;
    }
    let samples = unsafe { core::slice::from_raw_parts(pcm, n) };
    let mut padded = Vec::with_capacity(samples.len() + TAIL);
    padded.extend_from_slice(samples);
    padded.resize(samples.len() + TAIL, 0.0);

    let tokens = f.m.with_threads(|| {
        f.m.asr
            .full(&padded, f.lang, f.beam, true, f.ctx.as_ref())
    });
    let ws = words(&f.m.asr.pieces, &tokens, 0.0);
    let mut text = String::new();
    for (i, w) in ws.iter().enumerate() {
        let part = w.w.trim();
        if part.is_empty() {
            continue;
        }
        if i > 0 && !text.is_empty() {
            text.push(' ');
        }
        text.push_str(part);
    }
    f.out.clear();
    f.out.extend_from_slice(text.as_bytes());
    f.out.push(0);
    f.out.as_ptr() as *const c_char
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn tinyasr_fast_free(f: *mut FastDecoder) {
    if !f.is_null() {
        drop(unsafe { Box::from_raw(f) });
    }
}
