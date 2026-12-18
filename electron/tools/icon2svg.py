# chromium's .icon vector format (skia path commands) → one svg path per icon
import re, sys, json, glob, os
CMD = {"MOVE_TO":"M","R_MOVE_TO":"m","LINE_TO":"L","R_LINE_TO":"l","H_LINE_TO":"H","R_H_LINE_TO":"h","V_LINE_TO":"V","R_V_LINE_TO":"v",
       "CUBIC_TO":"C","R_CUBIC_TO":"c","CUBIC_TO_SHORTHAND":"S","R_CUBIC_TO_SHORTHAND":"s","QUADRATIC_TO":"Q","R_QUADRATIC_TO":"q",
       "QUADRATIC_TO_SHORTHAND":"T","R_QUADRATIC_TO_SHORTHAND":"t","ARC_TO":"A","R_ARC_TO":"a","CLOSE":"Z"}
def conv(text):
    text = re.sub(r"//[^\n]*", "", text)
    toks = [t for t in re.split(r"[,\s]+", text) if t]
    size, out, cur, i, clear, rule = 24, [], [], 0, False, "nonzero"
    paths = []
    seen_canvas = False
    while i < len(toks):
        t = toks[i]
        num = lambda k: [toks[i+1+j].rstrip("f") for j in range(k)]
        if t == "CANVAS_DIMENSIONS":
            if seen_canvas: break
            seen_canvas = True; size = float(toks[i+1].rstrip("f")); i += 2; continue
        if t in ("NEW_PATH",):
            if cur: paths.append((" ".join(cur), clear)); cur = []; clear = False
            i += 1; continue
        if t == "PATH_MODE_CLEAR": clear = True; i += 1; continue
        if t == "FILL_RULE_NONZERO": i += 1; continue
        if t == "FILL_RULE_EVENODD": rule = "evenodd"; i += 1; continue
        if t in ("PATH_COLOR_ARGB",): i += 5; continue
        if t in ("STROKE",): i += 2; continue
        if t in ("CAP_SQUARE","CAP_ROUND","DISABLE_AA","FLIPS_IN_RTL"): i += 1; continue
        if t == "CLIP": i += 5; continue
        if t == "CIRCLE":
            cx, cy, r = [float(x) for x in num(3)]
            cur.append(f"M{cx-r} {cy}a{r} {r} 0 1 0 {2*r} 0a{r} {r} 0 1 0 {-2*r} 0Z"); i += 4; continue
        if t == "OVAL":
            cx, cy, rx, ry = [float(x) for x in num(4)]
            cur.append(f"M{cx-rx} {cy}a{rx} {ry} 0 1 0 {2*rx} 0a{rx} {ry} 0 1 0 {-2*rx} 0Z"); i += 5; continue
        if t == "ROUND_RECT":
            x, y, w, h, r = [float(v) for v in num(5)]
            cur.append(f"M{x+r} {y}h{w-2*r}a{r} {r} 0 0 1 {r} {r}v{h-2*r}a{r} {r} 0 0 1 {-r} {r}h{-(w-2*r)}a{r} {r} 0 0 1 {-r} {-r}v{-(h-2*r)}a{r} {r} 0 0 1 {r} {-r}Z"); i += 6; continue
        if t in CMD:
            c = CMD[t]
            n = {"M":2,"L":2,"H":1,"V":1,"C":6,"S":4,"Q":4,"T":2,"A":7,"Z":0}[c.upper()]
            cur.append(c + " ".join(num(n))); i += 1 + n; continue
        raise ValueError("unknown " + t)
    if cur: paths.append((" ".join(cur), clear))
    return size, paths, rule
out = {}
for f in sorted(glob.glob("*.icon")):
    name = f.split("vector_icons_")[-1][:-5]
    try:
        size, paths, rule = conv(open(f).read())
    except Exception as e:
        print("skip", f, e); continue
    if any(c for _, c in paths): print("note clear-mode", f)
    body = "".join(f'<path fill-rule="{rule}" d="{d}"/>' for d, c in paths if not c)
    out.setdefault(name, [int(size), body])
json.dump(out, open("../vector.json", "w"))
print(len(out), sorted(out))
