"""Find the phrases (voice runs between breaths) in an adhan recording.

Usage: python3 -I adhan-segments.py <input-audio> [seconds_to_scan]
Prints "start end" in seconds for each phrase, one per line. Works on noisy field recordings: the voice/
pause threshold sits between the recording's own background level and its loud parts, so street noise
under the muezzin does not count as voice.
"""
import array, math, subprocess, sys

src = sys.argv[1]
scan = float(sys.argv[2]) if len(sys.argv) > 2 else 60.0
RATE, WIN = 16000, 0.05
pcm = subprocess.run(["ffmpeg", "-v", "error", "-t", str(scan), "-i", src, "-ac", "1", "-ar", str(RATE),
                      "-f", "s16le", "-"], check=True, capture_output=True).stdout
x = array.array("h"); x.frombytes(pcm[: len(pcm) // 2 * 2])
n = int(RATE * WIN)
db = []
for i in range(0, len(x) - n + 1, n):
    s = sum(v * v for v in x[i:i + n]) / n
    db.append(10 * math.log10(s / 32768.0 ** 2 + 1e-12))
if not db:
    sys.exit("empty audio")
# smooth over 150 ms so consonants don't split a phrase
sm = [sum(db[max(0, i - 1):i + 2]) / len(db[max(0, i - 1):i + 2]) for i in range(len(db))]
srt = sorted(sm)
floor, peak = srt[int(len(srt) * 0.10)], srt[int(len(srt) * 0.97)]
thr = floor + 0.45 * (peak - floor)
print(f"# floor {floor:.1f} dB, loud {peak:.1f} dB, threshold {thr:.1f} dB", file=sys.stderr)
runs, cur = [], None
for i, v in enumerate(sm):
    if v > thr:
        cur = [i, i] if cur is None else [cur[0], i]
    elif cur is not None:
        runs.append(cur); cur = None
if cur is not None:
    runs.append(cur)
# join runs split by gaps shorter than a breath (0.9 s), drop blips under 0.6 s
merged = []
for r in runs:
    if merged and (r[0] - merged[-1][1]) * WIN < 0.9:
        merged[-1][1] = r[1]
    else:
        merged.append(list(r))
for a, b in merged:
    if (b - a + 1) * WIN >= 0.6:
        print(f"{a * WIN:.2f} {(b + 1) * WIN:.2f}")
