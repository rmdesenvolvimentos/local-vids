import sys
import json
import textwrap
import wave
import numpy as np
from faster_whisper import WhisperModel

audio_path = sys.argv[1]
srt_path = sys.argv[2]
model_size = sys.argv[3] if len(sys.argv) > 3 else "base"

def format_ts(seconds: float) -> str:
    ms = int(round(seconds * 1000))
    hrs = ms // 3600000
    ms %= 3600000
    mins = ms // 60000
    ms %= 60000
    secs = ms // 1000
    ms %= 1000
    return f"{hrs:02d}:{mins:02d}:{secs:02d},{ms:03d}"

with wave.open(audio_path, "rb") as wf:
    raw = wf.readframes(wf.getnframes())
    audio_np = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0

model = WhisperModel(model_size, device="cpu", compute_type="int8")
segments, _ = model.transcribe(
    audio_np,
    language="pt",
    vad_filter=True,
    vad_parameters=dict(min_silence_duration_ms=400),
    word_timestamps=True,
    beam_size=5
)

cues = []
with open(srt_path, "w", encoding="utf-8") as f:
    for idx, seg in enumerate(segments, start=1):
        txt = seg.text.strip()
        if not txt:
            continue
        wrapped = textwrap.fill(txt, width=42)
        f.write(f"{idx}\n{format_ts(seg.start)} --> {format_ts(seg.end)}\n{wrapped}\n\n")
        words = []
        if seg.words:
            for w in seg.words:
                wt = w.word.strip()
                if wt:
                    words.append({
                        "word": wt,
                        "start": round(w.start, 3),
                        "end": round(w.end, 3)
                    })
        cues.append({
            "start": round(seg.start, 3),
            "end": round(seg.end, 3),
            "mid": round((seg.start + seg.end) / 2, 3),
            "text": wrapped,
            "words": words
        })

print(json.dumps({"count": len(cues), "cues": cues}, ensure_ascii=False))
