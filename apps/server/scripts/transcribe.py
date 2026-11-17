"""Local transcription via faster-whisper. Usage: transcribe.py <wav> <model> [language]. Prints JSON to stdout."""
import json
import sys

from faster_whisper import WhisperModel


def main() -> None:
    wav, model_name = sys.argv[1], sys.argv[2]
    language = sys.argv[3] if len(sys.argv) > 3 and sys.argv[3] else None
    model = WhisperModel(model_name, device="cpu", compute_type="int8")
    segments, info = model.transcribe(wav, language=language, word_timestamps=True, vad_filter=True)
    out = []
    for s in segments:
        out.append({
            "start": round(s.start, 3),
            "end": round(s.end, 3),
            "text": s.text.strip(),
            "words": [{"text": w.word.strip(), "start": round(w.start, 3), "end": round(w.end, 3)} for w in (s.words or [])],
        })
    json.dump({"provider": "faster-whisper", "language": info.language, "segments": out}, sys.stdout)


if __name__ == "__main__":
    main()
