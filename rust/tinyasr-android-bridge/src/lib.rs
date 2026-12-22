use std::panic::{catch_unwind, AssertUnwindSafe};
use std::sync::Mutex;

use jni::objects::{JByteArray, JClass, JFloatArray};
use jni::sys::{jfloat, jint, jlong};
use jni::JNIEnv;
use tinyasr::{Vad, VadState};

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

#[cfg(test)]
mod tests {
    use super::*;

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
}
