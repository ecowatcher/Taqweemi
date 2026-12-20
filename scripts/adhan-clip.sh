#!/usr/bin/env bash
# Cut the opening takbeers ("الله أكبر الله أكبر") from an adhan recording.
# Usage: clip.sh <input-audio> <output.ogg> [max_seconds] [phrases]
# Finds where the voice starts, then cuts at the end of the Nth pause-separated phrase (default 2),
# never longer than max_seconds (default 14); adds a short fade-out and evens out the loudness.
set -euo pipefail
in="$1"; out="$2"; max="${3:-14}"; phrases="${4:-2}"
sil=$(ffmpeg -hide_banner -nostats -i "$in" -t 60 -af "silencedetect=noise=-35dB:d=0.45" -f null - 2>&1 | grep -E "silence_(start|end)" || true)
start=0; end=""
# voice starts where the first leading silence ends (if the file opens with silence)
first_start=$(echo "$sil" | grep -m1 -oP 'silence_start: \K[0-9.]+' || echo "")
first_end=$(echo "$sil" | grep -m1 -oP 'silence_end: \K[0-9.]+' || echo "")
if [ -n "$first_start" ] && awk "BEGIN{exit !($first_start < 0.3)}"; then start="$first_end"; fi
n=0
while read -r s; do
  if awk "BEGIN{exit !($s > $start + 1.5)}"; then n=$((n+1)); if [ "$n" -ge "$phrases" ]; then end="$s"; break; fi; fi
done < <(echo "$sil" | grep -oP 'silence_start: \K[0-9.]+')
if [ -z "$end" ] || awk "BEGIN{exit !($end - $start > $max)}"; then end=$(awk "BEGIN{print $start + $max}"); fi
dur=$(awk "BEGIN{printf \"%.2f\", $end - $start + 0.25}")
fade=$(awk "BEGIN{printf \"%.2f\", ($dur > 1.2) ? $dur - 0.8 : 0}")
echo "clip: start=${start}s length=${dur}s"
ffmpeg -hide_banner -loglevel error -y -ss "$start" -t "$dur" -i "$in" -ac 1 -ar 44100 \
  -af "afade=t=in:d=0.05,afade=t=out:st=${fade}:d=0.8,loudnorm=I=-16:TP=-1.5" -c:a libvorbis -q:a 5 "$out"
