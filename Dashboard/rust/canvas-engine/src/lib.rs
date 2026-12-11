use std::alloc::{alloc, dealloc, Layout};
use std::slice;

const GEOMETRY_COMPONENTS: usize = 8;
const FINE_SAMPLES: usize = 48;

#[no_mangle]
pub extern "C" fn alloc_f64(length: usize) -> *mut f64 {
    if length == 0 {
        return std::ptr::null_mut();
    }
    let layout = Layout::array::<f64>(length).expect("f64 allocation layout overflow");
    unsafe { alloc(layout) as *mut f64 }
}

#[no_mangle]
pub extern "C" fn alloc_f32(length: usize) -> *mut f32 {
    if length == 0 {
        return std::ptr::null_mut();
    }
    let layout = Layout::array::<f32>(length).expect("f32 allocation layout overflow");
    unsafe { alloc(layout) as *mut f32 }
}

#[no_mangle]
pub unsafe extern "C" fn dealloc_f64(pointer: *mut f64, length: usize) {
    if !pointer.is_null() && length > 0 {
        let layout = Layout::array::<f64>(length).expect("f64 allocation layout overflow");
        dealloc(pointer as *mut u8, layout);
    }
}

#[no_mangle]
pub unsafe extern "C" fn dealloc_f32(pointer: *mut f32, length: usize) {
    if !pointer.is_null() && length > 0 {
        let layout = Layout::array::<f32>(length).expect("f32 allocation layout overflow");
        dealloc(pointer as *mut u8, layout);
    }
}

/// Samples packed cubic Beziers into equal-arc-length x/y points.
/// Input: eight f64 values per curve. Output: (steps + 1) pairs of f32 values per curve.
#[no_mangle]
pub unsafe extern "C" fn sample_bezier_tracks(
    input_pointer: *const f64,
    track_count: usize,
    output_steps: usize,
    output_pointer: *mut f32,
) -> usize {
    if input_pointer.is_null() || output_pointer.is_null() || track_count == 0 {
        return 0;
    }

    let steps = output_steps.max(2);
    let stride = (steps + 1) * 2;
    let input = slice::from_raw_parts(input_pointer, track_count * GEOMETRY_COMPONENTS);
    let output = slice::from_raw_parts_mut(output_pointer, track_count * stride);

    for track_index in 0..track_count {
        let input_offset = track_index * GEOMETRY_COMPONENTS;
        let sx = input[input_offset];
        let sy = input[input_offset + 1];
        let c1x = input[input_offset + 2];
        let c1y = input[input_offset + 3];
        let c2x = input[input_offset + 4];
        let c2y = input[input_offset + 5];
        let ex = input[input_offset + 6];
        let ey = input[input_offset + 7];

        let mut xs = [0.0_f32; FINE_SAMPLES + 1];
        let mut ys = [0.0_f32; FINE_SAMPLES + 1];
        let mut arc_lengths = [0.0_f32; FINE_SAMPLES + 1];
        let mut previous_x = sx;
        let mut previous_y = sy;
        let mut accumulated_length = 0.0_f64;

        xs[0] = sx as f32;
        ys[0] = sy as f32;
        arc_lengths[0] = 0.0;

        for sample_index in 1..=FINE_SAMPLES {
            let t = sample_index as f64 / FINE_SAMPLES as f64;
            let inverse = 1.0 - t;
            let inverse2 = inverse * inverse;
            let t2 = t * t;

            // Match the Float32 Bernstein LUT used by the TypeScript implementation.
            let b0 = (inverse2 * inverse) as f32 as f64;
            let b1 = (3.0 * inverse2 * t) as f32 as f64;
            let b2 = (3.0 * inverse * t2) as f32 as f64;
            let b3 = (t2 * t) as f32 as f64;

            let px = b0 * sx + b1 * c1x + b2 * c2x + b3 * ex;
            let py = b0 * sy + b1 * c1y + b2 * c2y + b3 * ey;
            let stored_x = px as f32;
            let stored_y = py as f32;
            let dx = stored_x as f64 - previous_x;
            let dy = stored_y as f64 - previous_y;

            accumulated_length += (dx * dx + dy * dy).sqrt();
            xs[sample_index] = stored_x;
            ys[sample_index] = stored_y;
            arc_lengths[sample_index] = accumulated_length as f32;
            previous_x = stored_x as f64;
            previous_y = stored_y as f64;
        }

        let output_offset = track_index * stride;

        if accumulated_length <= 0.001 {
            for point_index in 0..=steps {
                let offset = output_offset + point_index * 2;
                output[offset] = sx as f32;
                output[offset + 1] = sy as f32;
            }
            continue;
        }

        let step_distance = accumulated_length / steps as f64;
        let mut fine_cursor = 0;

        for point_index in 0..=steps {
            let target_distance = point_index as f64 * step_distance;
            while fine_cursor < FINE_SAMPLES - 1
                && (arc_lengths[fine_cursor + 1] as f64) < target_distance
            {
                fine_cursor += 1;
            }

            let segment_start = arc_lengths[fine_cursor] as f64;
            let segment_length =
                arc_lengths[fine_cursor + 1] as f64 - segment_start;
            let alpha = if segment_length > 0.0 {
                (target_distance - segment_start) / segment_length
            } else {
                0.0
            };

            let x0 = xs[fine_cursor] as f64;
            let y0 = ys[fine_cursor] as f64;
            let x = x0 + (xs[fine_cursor + 1] as f64 - x0) * alpha;
            let y = y0 + (ys[fine_cursor + 1] as f64 - y0) * alpha;

            // JavaScript Math.round semantics, including negative half values.
            let rounded_x = ((x * 100.0 + 0.5).floor() * 0.01) as f32;
            let rounded_y = ((y * 100.0 + 0.5).floor() * 0.01) as f32;
            let offset = output_offset + point_index * 2;
            output[offset] = rounded_x;
            output[offset + 1] = rounded_y;
        }
    }

    track_count * stride
}
