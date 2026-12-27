//! Video trimming: validation of the requested range and matching FFmpeg arguments.
//! Pure functions only, so that they can be tested without FFmpeg.

use serde::{Deserialize, Serialize};

/// Shortest clip accepted, in milliseconds.
pub const MIN_TRIM_MS: u64 = 500;

/// Range requested by the frontend, in seconds from the first frame of the video.
#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
pub struct TrimRange {
    pub start_secs: f64,
    pub end_secs: f64,
}

/// Validated range, in whole milliseconds.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ResolvedTrim {
    pub start_ms: u64,
    pub end_ms: u64,
}

impl ResolvedTrim {
    /// Length of the clip in seconds.
    pub fn duration_secs(&self) -> f64 {
        (self.end_ms - self.start_ms) as f64 / 1000.0
    }
}

fn secs_to_ms(secs: f64) -> u64 {
    (secs * 1000.0).round() as u64
}

/// Validate `trim` against the source duration. `Ok(None)` means there is nothing
/// to cut: no range requested, or a range covering the whole video.
///
/// Errors are stable codes translated by the frontend.
pub fn resolve_trim(
    trim: Option<TrimRange>,
    source_duration_secs: f64,
) -> Result<Option<ResolvedTrim>, String> {
    let Some(TrimRange {
        start_secs,
        end_secs,
    }) = trim
    else {
        return Ok(None);
    };
    if !start_secs.is_finite()
        || !end_secs.is_finite()
        || start_secs < 0.0
        || end_secs <= start_secs
    {
        return Err("trim_invalid_range".to_string());
    }
    if !source_duration_secs.is_finite() || source_duration_secs <= 0.0 {
        return Err("trim_duration_unknown".to_string());
    }

    let duration_ms = secs_to_ms(source_duration_secs);
    let start_ms = secs_to_ms(start_secs);
    if start_ms >= duration_ms {
        return Err("trim_invalid_range".to_string());
    }
    let end_ms = secs_to_ms(end_secs).min(duration_ms);
    if end_ms.saturating_sub(start_ms) < MIN_TRIM_MS {
        return Err("trim_too_short".to_string());
    }
    if start_ms == 0 && end_ms == duration_ms {
        return Ok(None);
    }
    Ok(Some(ResolvedTrim { start_ms, end_ms }))
}

/// `-ss` / `-t` input options, to be placed before `-i`. Empty without a trim.
pub fn trim_input_args(trim: Option<&ResolvedTrim>) -> Vec<String> {
    let Some(t) = trim else {
        return Vec::new();
    };
    let seconds = |ms: u64| format!("{}.{:03}", ms / 1000, ms % 1000);
    vec![
        "-ss".into(),
        seconds(t.start_ms),
        "-t".into(),
        seconds(t.end_ms - t.start_ms),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    fn resolve(start_secs: f64, end_secs: f64, duration: f64) -> Result<Option<ResolvedTrim>, String> {
        resolve_trim(
            Some(TrimRange {
                start_secs,
                end_secs,
            }),
            duration,
        )
    }

    fn range(start_ms: u64, end_ms: u64) -> Result<Option<ResolvedTrim>, String> {
        Ok(Some(ResolvedTrim { start_ms, end_ms }))
    }

    fn error(code: &str) -> Result<Option<ResolvedTrim>, String> {
        Err(code.to_string())
    }

    #[test]
    fn test_resolve_trim_without_request() {
        assert_eq!(resolve_trim(None, 60.0), Ok(None));
        // No trim requested: an unknown duration is not an error.
        assert_eq!(resolve_trim(None, 0.0), Ok(None));
    }

    #[test]
    fn test_resolve_trim_valid_range() {
        assert_eq!(resolve(20.5, 27.75, 60.0), range(20_500, 27_750));
        assert_eq!(resolve(20.5, 27.75, 60.0).unwrap().unwrap().duration_secs(), 7.25);
        // Rounded to the nearest millisecond.
        assert_eq!(resolve(1.0004, 2.0006, 60.0), range(1_000, 2_001));
    }

    #[test]
    fn test_resolve_trim_invalid_range() {
        let invalid = error("trim_invalid_range");
        assert_eq!(resolve(-0.001, 5.0, 60.0), invalid);
        assert_eq!(resolve(5.0, 5.0, 60.0), invalid);
        assert_eq!(resolve(6.0, 5.0, 60.0), invalid);
        assert_eq!(resolve(60.0, 61.0, 60.0), invalid);
        assert_eq!(resolve(75.0, 80.0, 60.0), invalid);
        for bad in [f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
            assert_eq!(resolve(bad, 5.0, 60.0), invalid);
            assert_eq!(resolve(1.0, bad, 60.0), invalid);
        }
        // The range is checked before the duration.
        assert_eq!(resolve(6.0, 5.0, 0.0), invalid);
    }

    #[test]
    fn test_resolve_trim_unknown_duration() {
        for duration in [0.0, -1.0, f64::NAN, f64::INFINITY] {
            assert_eq!(resolve(1.0, 5.0, duration), error("trim_duration_unknown"));
        }
    }

    #[test]
    fn test_resolve_trim_end_is_clamped_to_duration() {
        assert_eq!(resolve(50.0, 90.0, 60.0), range(50_000, 60_000));
    }

    #[test]
    fn test_resolve_trim_minimum_length() {
        assert_eq!(resolve(10.0, 10.5, 60.0), range(10_000, 10_500));
        assert_eq!(resolve(10.0, 10.499, 60.0), error("trim_too_short"));
        // Too short only once the end is clamped.
        assert_eq!(resolve(59.7, 70.0, 60.0), error("trim_too_short"));
    }

    #[test]
    fn test_resolve_trim_whole_video_is_no_trim() {
        assert_eq!(resolve(0.0, 60.0, 60.0), Ok(None));
        assert_eq!(resolve(0.0, 90.0, 60.0), Ok(None));
        assert_eq!(resolve(0.0004, 59.9996, 60.0), Ok(None));
        assert_eq!(resolve(0.0, 59.999, 60.0), range(0, 59_999));
        assert_eq!(resolve(0.001, 60.0, 60.0), range(1, 60_000));
    }

    #[test]
    fn test_trim_input_args() {
        assert!(trim_input_args(None).is_empty());
        let trim = ResolvedTrim {
            start_ms: 20_500,
            end_ms: 27_750,
        };
        assert_eq!(
            trim_input_args(Some(&trim)),
            ["-ss", "20.500", "-t", "7.250"]
        );
        let from_start = ResolvedTrim {
            start_ms: 0,
            end_ms: 3_723_005,
        };
        assert_eq!(
            trim_input_args(Some(&from_start)),
            ["-ss", "0.000", "-t", "3723.005"]
        );
    }
}
