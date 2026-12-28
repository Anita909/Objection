"""개구리 GIF 만들기: 글자 하나가 도트 하나예요. 그림을 고친 뒤 다시 만들 때만 실행해요.

backend 폴더에서: pip install pillow && python scripts/make_frog.py
"""
from pathlib import Path

from PIL import Image

W, H, SCALE = 32, 28, 10
OUT = Path(__file__).resolve().parent.parent / "static" / "frog"
COLORS = {"#": "2b2738", "w": "ffffff", "p": "ffa9b8", "r": "e8576b", "t": "ffb3bd", "g": "7ed767", "l": "a9ec8e",
          "d": "55b854", "b": "fff3c4", "e": "ff8a5c", "s": "bfe9ff"}
CLEAR = (255, 0, 255)  # 투명하게 만들 색


def mirror(half):
    return "\n".join(row + row[::-1] for row in half.split())


def flip(art):
    return "\n".join(row[::-1] for row in art.split("\n"))


HEAD = mirror("""
...####....
..#....#...
.#......#..
.#......###
.#.........
.#.........
#..........
#..........
#..........
#..........
#..........
.#.........
..#........
...########""")
BODY = mirror("""
....#bbb
..###bbb
.#gg#bbb
.#gg#bbb
.#dd#bbb
########""")
CHEEK = "g##..\nggg#.\ngggg#\ngggg#\ngggg#\nggg#.\n###.."
DOTS = ["##......\n##......", "##.##...\n##.##...", "##.##.##\n##.##.##"]
BANG = "ee\nee\nee\n..\nee\nee"
SQUINT = "....\n##..\n..##\n##.."
POUT = ".##.\n#..#"
OPEN_MOUTH = ".####.\n#rrrr#\n#rttr#\n.####."
SMALL_MOUTH = "......\n.####.\n.#rr#.\n..##.."
GLASS = "...###..\n..#sss#.\n.#swsss#\n.#sssss#\n.#sssss#\n..#sss#.\n.#####..\n###.....\n##......"
EYES = {"idle": "dddd\n####\n#w##\n.##.", "blink": "dddd\ndddd\n####\n....", "listen": "....\n.##.\n#w##\n####\n.##.",
        "think": "....\n.##w\n.###\n.###", "talk": "....\n.##.\n#w##\n####\n.##.", "shout": SQUINT}
MOUTHS = {"idle": POUT, "blink": POUT, "listen": "....\n.##.", "think": "....\n..###", "search": "....\n.##."}


def new():
    return [["."] * W for _ in range(H)]


def put(grid, art, x, y):
    for j, row in enumerate(art.strip("\n").split("\n")):
        for i, dot in enumerate(row):
            if dot != "." and 0 <= x + i < W and 0 <= y + j < H:
                grid[y + j][x + i] = dot


def fill_inside(grid, dot):
    """바깥과 이어지지 않은 빈칸을 dot으로 채워요."""
    outside, stack = set(), [(0, 0)]
    while stack:
        x, y = stack.pop()
        if (x, y) in outside or not (0 <= x < W and 0 <= y < H) or grid[y][x] != ".":
            continue
        outside.add((x, y))
        stack += [(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)]
    for y in range(H):
        for x in range(W):
            if grid[y][x] == "." and (x, y) not in outside:
                grid[y][x] = dot


def frog(mood, k=0):
    """mood 표정의 k번째 장면을 그려요."""
    grid = new()
    dy = k % 2 if mood in ("idle", "listen") else -(k % 2) if mood in ("shout", "talk") else 0
    x, y = 3, 7 + dy
    put(grid, BODY, x + 3, 20 + min(dy, 0))
    head = new()
    put(head, HEAD, x, y)
    if mood == "think":
        put(head, CHEEK, x + 20, y + 5)
    fill_inside(head, "g")
    for j in range(H):
        for i in range(W):
            if head[j][i] != ".":
                grid[j][i] = head[j][i]
    put(grid, "llll", x + 9, y + 4)
    put(grid, "d" * 16, x + 3, y + 12)
    if mood not in ("blink", "shout"):
        white = ".wwww.\nwwwwww\nwwwwww\nwwwwww" + ("" if mood == "idle" else "\n.wwww.")
        for ex in (2, 14):
            put(grid, white, x + ex, y + 1)
    if mood == "search":  # 눈동자가 왼쪽, 오른쪽을 번갈아 봐요
        side = 0 if k % 2 else 2
        for ex in (2, 14):
            put(grid, "##\n##\n##", x + ex + 1 + side, y + 2)
    else:
        put(grid, EYES[mood], x + 3, y + 1)
        put(grid, flip(EYES[mood]) if mood == "shout" else EYES[mood], x + 15, y + 1)
    for cx in (2, 17):
        put(grid, "ppp\nppp", x + cx, y + 8)
    if mood in ("shout", "talk"):
        put(grid, OPEN_MOUTH if mood == "shout" or k % 2 else SMALL_MOUTH, x + 8, y + 7)
    else:
        put(grid, MOUTHS[mood], x + 9, y + 8)
    if mood == "shout":
        arm = "..##.\n.#gg#\n#ggg#\n#gg#.\n.##.." if k % 2 else ".....\n.###.\n#ggg#\n#ggg#\n.###."
        put(grid, arm, x + 20, y + 8)
        put(grid, flip(arm), x - 3, y + 8)
        put(grid, BANG, x + 24, y + 1)
    if mood == "think":
        put(grid, DOTS[k % 3], 23, 3)
    if mood == "search":
        put(grid, GLASS, 23 + k % 2, 16)
    return grid


def picture(grid):
    im = Image.new("RGB", (W, H), CLEAR)
    for y in range(H):
        for x in range(W):
            if grid[y][x] != ".":
                im.putpixel((x, y), tuple(bytes.fromhex(COLORS[grid[y][x]])))
    return im.resize((W * SCALE, H * SCALE), Image.Resampling.NEAREST)


# 표정별 (장면, 보여 줄 시간 ms)
SCENES = {
    "idle": [("idle", 0, 500), ("idle", 1, 500), ("idle", 0, 500), ("idle", 1, 500), ("blink", 0, 160)],
    "listen": [("listen", 0, 380), ("listen", 1, 380)],
    "search": [("search", 0, 450), ("search", 1, 450)],
    "think": [("think", 0, 380), ("think", 1, 380), ("think", 2, 600)],
    "shout": [("shout", 1, 170), ("shout", 0, 170)],
    "talk": [("talk", 0, 180), ("talk", 1, 180)],
}


def save(name, scenes):
    palette = Image.new("P", (1, 1))
    colors = [CLEAR] + [tuple(bytes.fromhex(c)) for c in COLORS.values()]
    flat = [v for c in colors for v in c]
    palette.putpalette(flat + list(colors[-1]) * (256 - len(colors)))
    frames = [picture(frog(mood, k)).quantize(palette=palette, dither=Image.Dither.NONE) for mood, k, _ in scenes]
    frames[0].save(OUT / f"{name}.gif", save_all=True, append_images=frames[1:], duration=[ms for *_, ms in scenes],
                   loop=0, transparency=0, disposal=2, optimize=False)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for name, scenes in SCENES.items():
        save(name, scenes)
        print("만들었어요:", OUT / f"{name}.gif")
