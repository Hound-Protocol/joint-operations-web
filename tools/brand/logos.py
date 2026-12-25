"""Hound Protocol and Joint Operations logos, in the style of military unit insignia.

Original vector geometry drawn in code. Hound Protocol: a geometric hound face over a red
slash, with a heavy wordmark. Joint Operations: a unit badge with a sixteen-point star (sixteen
players) around the host diamond, and a wordmark where the star sits inside the O.
Colors: Joint Operations orange and white; Hound Protocol white, black and red (docs/brand.md).
"""
import math

WHITE, RED, INK, ORANGE, PAPER = "#e9edee", "#d0303a", "#0b0e10", "#f28c28", "#f3efe6"


def _mirror(pts):
    return pts + [(200 - x, y) for x, y in reversed(pts[1:-1])]


def _poly(pts, fill, extra=""):
    return f'<polygon points="{" ".join(f"{x:.1f},{y:.1f}" for x, y in pts)}" fill="{fill}"{(" " + extra) if extra else ""}/>'


def _line(a, b, col, w):
    return f'<line x1="{a[0]}" y1="{a[1]}" x2="{b[0]}" y2="{b[1]}" stroke="{col}" stroke-width="{w}" stroke-linecap="square"/>'


# Front-facing geometric hound: tall pointed ears, narrow long muzzle (200 x 200 grid)
HEAD = _mirror([(100, 60), (117, 63), (141, 16), (152, 74), (140, 104), (124, 128), (114, 160), (100, 180)])


def hound_face(fg, eye, cut, s=1.0, tx=0, ty=0):
    o = f'<g transform="translate({tx} {ty}) scale({s})">' + _poly(HEAD, fg)
    for left in (False, True):
        X = (lambda x: 200 - x) if left else (lambda x: x)
        o += _poly([(X(139), 32), (X(146), 68), (X(127), 63)], cut)          # inner ear
        o += _poly([(X(109), 93), (X(129), 85), (X(121), 97)], eye)          # eye
        o += _line((X(102), 72), (X(119), 84), cut, 2.4)                     # brow
        o += _line((X(140), 104), (X(116), 118), cut, 2.4)                   # cheek
        o += _line((X(124), 128), (X(108), 134), cut, 2)                     # jaw
    o += _line((100, 104), (100, 150), cut, 2.2)                              # muzzle ridge
    o += _poly([(91, 164), (109, 164), (100, 177)], cut)                      # nose
    return o + "</g>"


def star16(cx, cy, r1, r2, fill):
    pts = []
    for i in range(32):
        a = math.radians(-90 + i * 11.25)
        r = r1 if i % 2 == 0 else r2
        if i % 4 == 2:
            r = r1 * 0.72
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return _poly(pts, fill)


import hp_logo  # noqa: E402


def _mix(a, b, t):
    """Blend two #rrggbb colours: t=0 gives a, t=1 gives b."""
    pa = [int(a[k:k + 2], 16) for k in (1, 3, 5)]
    pb = [int(b[k:k + 2], 16) for k in (1, 3, 5)]
    return "#%02x%02x%02x" % tuple(round(x + (y - x) * t) for x, y in zip(pa, pb))


def hp_slash(slash=RED):
    return f'<path d="{hp_logo.SLASH}" fill="{slash}"/>'


def hp_head(fg=WHITE):
    return f'<path d="{hp_logo.HEAD}{hp_logo.EYE}" fill="{fg}" fill-rule="evenodd"/><path d="{hp_logo.JAW}" fill="{fg}"/>'


def _layers(fg, slash, cut, text):
    out = hp_head(fg) + hp_slash(slash)
    if text:
        out += f'<path d="{hp_logo.TEXT}" fill="{fg}"/><path d="{hp_logo.UNDERLINE}" fill="{slash}"/>'
    return out


def hp_transform():
    """Places the hound in the 200 x 200 mark."""
    x0, y0, x1, y1 = hp_logo.BOX
    s = 190 / max(x1 - x0, y1 - y0)
    tx, ty = (200 - (x1 - x0) * s) / 2 - x0 * s, (200 - (y1 - y0) * s) / 2 - y0 * s
    return f"translate({tx:.2f} {ty:.2f}) scale({s:.4f})"


def hp_icon(fg=WHITE, eye=RED, slash=RED, cut=INK):
    """Hound Protocol mark without the name, 200 x 200: the hound head over the red slash."""
    return f'<g transform="{hp_transform()}">' + _layers(fg, slash, cut, False) + "</g>"


def hp_lockup(text_path, fg=WHITE, eye=RED, slash=RED, cut=INK):
    """Hound Protocol with its name, 260 x 240."""
    w, h = hp_logo.SRC
    s = 0.84
    return f'<g transform="translate({(260 - w * s) / 2:.2f} {(240 - h * s) / 2:.2f}) scale({s})">' + _layers(fg, slash, cut, True) + "</g>"


import jo_logo  # noqa: E402


def _jo_layers(fg, band, cut, text):
    out = (f'<path d="{jo_logo.SHIELD}" fill="{fg}" fill-rule="evenodd"/><path d="{jo_logo.STAR}" fill="{fg}"/>'
           f'<path d="{jo_logo.FACETS}{jo_logo.BAND}" fill="{band}"/>')
    if text:
        out += f'<path d="{jo_logo.TEXT}" fill="{fg}"/><path d="{jo_logo.UNDERLINE}" fill="{band}"/>'
    return out


def jo_badge(text_path, frame=WHITE, field=INK, band=ORANGE, band_text=INK, star=WHITE, host=ORANGE):
    """Joint Operations badge, 260 x 240: the shield with the compass star (no lettering)."""
    w, h = jo_logo.SRC
    top = jo_logo.SPLIT
    s = 232 / top
    tx = (260 - w * s) / 2
    return f'<g transform="translate({tx:.2f} 4) scale({s:.4f})">' + _jo_layers(frame, band, field, False) + "</g>"


def jo_wordmark(text_path, fg=WHITE, acc=ORANGE, cut=INK):
    """Joint Operations full logo, 240 x 280: badge, name and the orange line."""
    w, h = jo_logo.SRC
    s = 276 / h
    return f'<g transform="translate({(240 - w * s) / 2:.2f} 2) scale({s:.4f})">' + _jo_layers(fg, acc, cut, True) + "</g>"


def mono(body, w, h, mid):
    """One-colour version: everything that was ink becomes a hole, everything else currentColor."""
    m = body
    for c in (WHITE, RED, ORANGE, _mix(WHITE, INK, 0.4)):
        m = m.replace(f'"{c}"', '"#fff"')
    m = m.replace(f'"{INK}"', '"#000"')
    return (f'<mask id="{mid}" maskUnits="userSpaceOnUse" x="0" y="0" width="{w}" height="{h}">{m}</mask>'
            f'<rect width="{w}" height="{h}" fill="currentColor" mask="url(#{mid})"/>')
