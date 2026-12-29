//! Fast single-utterance Silero VAD + ContextGraph decoder C API for smart-home voice commands.
//!
//! `VadRunner` and `FastDecoder` are intentionally separated so the capture/VAD thread never shares
//! mutable state with the decode thread and incurs zero heap allocations on 512-sample frames.
#![allow(unsafe_code)]

use alloc::boxed::Box;
use alloc::string::String;
use alloc::vec::Vec;
use core::ffi::{CStr, c_char};

use crate::context::{ContextGraph, DEFAULT_CONTEXT_SCORE};
use crate::session::{SR, TAIL};
use crate::text::words;
use crate::vad::{CHUNK, VadState};
use crate::{DEFAULT_BEAM, Models};

/// Thread-confined Silero VAD runner for the audio capture thread.
pub struct VadRunner {
    m: &'static Models,
    vad: VadState,
    vad_in: bool,
    pending: Vec<f32>,
}

/// Thread-confined single-utterance ASR decoder for the compute thread.
pub struct FastDecoder {
    m: &'static Models,
    lang: usize,
    beam: usize,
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
pub unsafe extern "C" fn tinyasr_vad_new(m: *const Models) -> *mut VadRunner {
    let Some(m): Option<&'static Models> = (unsafe { m.as_ref() }) else {
        return core::ptr::null_mut();
    };
    Box::into_raw(Box::new(VadRunner {
        m,
        vad: VadState::new(),
        vad_in: false,
        pending: Vec::with_capacity(CHUNK),
    }))
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn tinyasr_vad_reset(v: *mut VadRunner) {
    let Some(v) = (unsafe { v.as_mut() }) else {
        return;
    };
    v.vad = VadState::new();
    v.vad_in = false;
    v.pending.clear();
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn tinyasr_vad_push(
    v: *mut VadRunner,
    pcm: *const f32,
    n: usize,
) -> i32 {
    let Some(v) = (unsafe { v.as_mut() }) else {
        return 0;
    };
    if pcm.is_null() || n == 0 {
        return i32::from(v.vad_in);
    }
    let samples = unsafe { core::slice::from_raw_parts(pcm, n) };
    let (vad_on, vad_off) = (v.m.asr.vad_on, v.m.asr.vad_off);

    // Zero-allocation fast path when capture feeds aligned 512-sample (32 ms) frames.
    if v.pending.is_empty() && samples.len() == CHUNK {
        let p = v.m.vad.chunk(&mut v.vad, samples);
        v.vad_in = p > vad_on || (v.vad_in && p > vad_off);
        return i32::from(v.vad_in);
    }

    v.pending.extend_from_slice(samples);
    let mut offset = 0;
    while v.pending.len() - offset >= CHUNK {
        let p = v.m.vad.chunk(&mut v.vad, &v.pending[offset..offset + CHUNK]);
        v.vad_in = p > vad_on || (v.vad_in && p > vad_off);
        offset += CHUNK;
    }
    if offset > 0 {
        v.pending.drain(..offset);
    }
    i32::from(v.vad_in)
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn tinyasr_vad_free(v: *mut VadRunner) {
    if !v.is_null() {
        drop(unsafe { Box::from_raw(v) });
    }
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
    // beam == 0 uses upstream DEFAULT_BEAM (4); any non-zero value >= 2 keeps ContextGraph active.
    let beam = if beam == 0 {
        DEFAULT_BEAM
    } else {
        (beam as usize).max(2)
    };
    Box::into_raw(Box::new(FastDecoder {
        m,
        lang: lang_idx,
        beam,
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
    // Replace ZWNJ with ASCII space so BpeEncoder::encode_phrase splits compound Persian words cleanly.
    let normalized = raw.replace('\u{200c}', " ");
    let mut phrases: Vec<&str> = Vec::new();
    for line in normalized.lines() {
        let trimmed = line.trim();
        if !trimmed.is_empty() && !phrases.contains(&trimmed) {
            phrases.push(trimmed);
        }
    }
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
