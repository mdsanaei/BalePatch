//! tinyasr-runner for the BalePatch voice helper (GPL-3.0-or-later, as tinyasr itself).
//! Usage: tinyasr-runner <model.tzf> <silero_vad.onnx> <lang[,lang]> <threads> -
//! stdin: the whole recording as mono 16 kHz f32 little-endian samples. stdout: one JSON line per decoded piece,
//! {"pos": seconds done, "dur": length, "lang": "fa", "words": [[start, end, text, join], ...]}, then {"done": seconds}.
//! A word with join=true continues the one before it with no space. Several languages ("fa,en"): picked per piece.
use std::io::{Read, Write};
use std::time::Instant;

fn esc(s: &str) -> String {
    let mut o = String::new();
    for c in s.chars() {
        match c {
            '"' => o.push_str("\\\""),
            '\\' => o.push_str("\\\\"),
            '\n' => o.push_str("\\n"),
            c if (c as u32) < 0x20 => o.push_str(&format!("\\u{:04x}", c as u32)),
            c => o.push(c),
        }
    }
    o
}

fn main() {
    let a: Vec<String> = std::env::args().collect();
    if a.len() < 6 || a[5] != "-" {
        eprintln!("usage: tinyasr-runner <model.tzf> <silero_vad.onnx> <lang[,lang]> <threads> -");
        std::process::exit(2);
    }
    let (asr, vad) = (std::fs::read(&a[1]).expect("read model"), std::fs::read(&a[2]).expect("read vad"));
    let t0 = Instant::now();
    let mut m = tinyasr::Models::load(tinyasr::Files { asr: &asr, vad: &vad }).expect("load models");
    m.set_threads(a[4].parse().unwrap_or(4));
    eprintln!("loaded in {:.2}s; languages {:?}", t0.elapsed().as_secs_f32(), m.langs());
    let langs: Vec<&str> = a[3].split(',').collect();
    let mut b = Vec::new();
    std::io::stdin().read_to_end(&mut b).expect("read stdin");
    let audio: Vec<f32> = b.chunks_exact(4).map(|s| f32::from_le_bytes([s[0], s[1], s[2], s[3]])).collect();
    let t = Instant::now();
    let mut tr = tinyasr::Transcription::new(&m, &audio, &langs, tinyasr::DEFAULT_BEAM);
    let dur = tr.duration();
    let mut out = std::io::stdout().lock();
    while let Some(words) = tr.next() {
        let ws: Vec<String> = words.iter().map(|w| format!("[{:.2},{:.2},\"{}\",{}]", w.start, w.end, esc(&w.text), w.join)).collect();
        writeln!(out, "{{\"pos\":{:.2},\"dur\":{:.2},\"lang\":\"{}\",\"words\":[{}]}}", tr.position().min(dur), dur, tr.lang(), ws.join(",")).unwrap();
        out.flush().unwrap();
    }
    writeln!(out, "{{\"done\":{:.3}}}", t.elapsed().as_secs_f32()).unwrap();
}
