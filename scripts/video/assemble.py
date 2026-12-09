import json, subprocess, sys, os
R = os.environ['WORK']
out = sys.argv[1]
d = json.load(open(f'{R}/frames.json')); t0 = d['t0']; end = d['end']
ts = [t - t0 for t in d['frames']]
# Keep the last frame at or before 0 as the opening frame.
start = max([i for i, t in enumerate(ts) if t <= 0] or [0])
with open(f'{R}/list.txt', 'w') as f:
    idx = list(range(start, len(ts)))
    for k, i in enumerate(idx):
        a = max(0.0, ts[i]); b = ts[idx[k + 1]] if k + 1 < len(idx) else end
        f.write(f"file 'frames/{i:05d}.jpg'\nduration {max(0.001, b - a):.4f}\n")
    f.write(f"file 'frames/{idx[-1]:05d}.jpg'\n")
cues = json.load(open(f'{R}/cues.json'))
inputs, filters = [], []
for n, c in enumerate(cues):
    inputs += ['-i', f"{R}/vo/l{c['line']}.wav"]
    ms = int(c['at'] * 1000)
    filters.append(f"[{n + 1}:a]adelay={ms}|{ms},volume=1.0[a{n}]")
mix = ''.join(f'[a{n}]' for n in range(len(cues)))
fc = ';'.join(filters) + f";{mix}amix=inputs={len(cues)}:normalize=0,apad,atrim=0:{end:.3f},afade=t=out:st={end-0.6:.3f}:d=0.6,loudnorm=I=-16:TP=-1.5[aout];" \
     f"[0:v]fps=30,format=yuv420p,fade=t=in:st=0:d=0.4,fade=t=out:st={end-0.5:.3f}:d=0.5[vout]"
cmd = ['ffmpeg', '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', f'{R}/list.txt', *inputs,
       '-filter_complex', fc, '-map', '[vout]', '-map', '[aout]', '-c:v', 'libx264', '-preset', 'slow', '-crf', '17',
       '-profile:v', 'high', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', '-t', f'{end:.3f}', out]
subprocess.run(cmd, check=True, cwd=R)
print(out)

# Subtitles from the narration cues, next to the video.
def stamp(t):
    ms = int(round(t * 1000)); h, ms = divmod(ms, 3600000); m, ms = divmod(ms, 60000); s, ms = divmod(ms, 1000)
    return f'{h:02}:{m:02}:{s:02},{ms:03}'
lines = open(f'{R}/vo/lines.txt').read().strip().split('\n')
spans = {int(a): float(b) for a, b in (l.split() for l in open(f'{R}/vo/durations.txt').read().strip().split('\n'))}
with open(os.path.splitext(out)[0] + '.srt', 'w') as f:
    for n, c in enumerate(cues, 1):
        f.write(f"{n}\n{stamp(c['at'])} --> {stamp(c['at'] + spans[c['line']])}\n{lines[c['line'] - 1]}\n\n")
