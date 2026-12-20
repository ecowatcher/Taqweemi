#!/usr/bin/env bash
# Cut the opening takbeers ("الله أكبر الله أكبر") from an adhan recording.
# Usage: adhan-clip.sh <input-audio> <output.ogg> [max_seconds] [phrases]
# Finds the voice phrases (see adhan-segments.py), keeps the first N (default 2), never longer than
# max_seconds (default 14), adds short fades and evens out the loudness.
set -euo pipefail
in="$1"; out="$2"; max="${3:-14}"; phrases="${4:-2}"
here="$(cd "$(dirname "$0")" && pwd)"
segs=$(python3 -I "$here/adhan-segments.py" "$in" 60)
echo "phrases found (start end, seconds):"; echo "$segs" | head -8
[ -n "$segs" ] || { echo "no voice found" >&2; exit 1; }
start=$(echo "$segs" | head -1 | awk '{s=$1-0.15; print (s<0)?0:s}')
end=$(echo "$segs" | sed -n "${phrases}p" | awk '{print $2+0.3}')
[ -n "$end" ] || end=$(echo "$segs" | tail -1 | awk '{print $2+0.3}')
if awk "BEGIN{exit !($end - $start > $max)}"; then end=$(awk "BEGIN{print $start + $max}"); fi
dur=$(awk "BEGIN{printf \"%.2f\", $end - $start}")
fade=$(awk "BEGIN{d=$dur-0.6; printf \"%.2f\", (d>0)?d:0}")
echo "clip: start=${start}s length=${dur}s"
echo "::notice title=Adhan clip::start ${start}s, length ${dur}s; phrases: $(echo "$segs" | head -6 | tr '\n' ';')"
ffmpeg -hide_banner -loglevel error -y -ss "$start" -t "$dur" -i "$in" -ac 1 -ar 44100 \
  -af "afade=t=in:d=0.08,afade=t=out:st=${fade}:d=0.6,loudnorm=I=-16:TP=-1.5" -c:a libvorbis -q:a 5 "$out"
