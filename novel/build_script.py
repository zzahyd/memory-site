#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
《南行》剧本编译器
==================================================
把 novel/src/*.txt（Word 导出的纯文本）编译为 novel/script.js。

    python novel/build_script.py      # 生成 script.js + build_report.txt

标记约定
--------
【第X幕：…】            章名（由文件名与标记共同确定）
【背景：…】             换场景（场景起点）
【场景转换：…】         换场景（场景起点）
【环境音：…】           环境音（循环），随场景带入下一场直到被覆盖
【BGM：…】              场景级换曲
【画面淡出为…闪回N】     进入闪回：下一场景打暖黄滤镜，背景/环境音入栈
【画面切回…】           退出闪回：恢复入栈的背景与环境音
【全篇最终慢镜头演出】   之后的对白进入慢速演出
【画面演出：…】         行内演出指令（纯白 / 模糊发亮 / 定格）
【尾声环境音：…】       行内演出（静默 → 鸽哨）
【立绘切入：…】         行内演出（角色入场，先渲染剪影占位）
名字：“…”              对白
其余                    旁白
**…**                   强调
（停顿 x.x）             手动停顿

场景中间出现的演出标记不会被硬塞到整个场景上，而是生成一条"指令行"，
在剧本原位执行——这样终幕的白场、鸽哨才不会提前在开头就播掉。
"""
import io
import json
import os
import re
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "src")
OUT = os.path.join(HERE, "script.js")
REPORT = os.path.join(HERE, "build_report.txt")

CHAPTER_ORDER = [
    ("序幕", "prologue", "第0章.txt"),
    ("第一幕", "act1", "第1章.txt"),
    ("第二幕", "act2", "第2章.txt"),
    ("终幕", "finale", "第3章修改.txt"),
]

AMB_KEYS = [
    ("铁轨", "train"), ("汽笛", "train"), ("车厢", "train"),
    ("印刷机", "press"), ("算盘", "press"),
    ("雨", "rain"),
    ("人声", "crowd"), ("嘈杂", "crowd"), ("叫卖", "crowd"), ("鼎沸", "crowd"),
    ("秋风", "wind"), ("风", "wind"), ("雪", "wind"),
    ("钟声", "bell"), ("挂钟", "bell"),
    ("知了", "summer"), ("蝉", "summer"),
]

SPEAKERS = {"他", "她", "同事", "中年人", "老太太", "老板", "小伙计",
            "老编辑", "班长", "妇人", "票贩", "站长", "众人"}

TARGET = 84          # 一屏目标字数（超过就找断点）
HARD = 150           # 硬上限（超过且还在引号内，才强制断开）
SENT_END = "。！？…；"
SOFT_END = "；："
WEAK_END = "，、"
CLOSERS = "”』」）)"

# 地点对照表：(bg 文本里的特征片段, 地点, 时间)。表里没有的走自动解析。
PLACES = [
    ("单身教员宿舍", "北平 · 中学教员宿舍", "一九四五年十月 · 黄昏"),
    ("前门火车站",   "北平 · 前门车站",     "一九四五年十月 · 夜"),
    ("代用客车连接处（第一夜）", "津浦线 · 闷罐车厢", "一九四五年十月 · 第一夜"),
    ("某胡同口",     "北平 · 城南胡同",     "一九三六年秋 · 傍晚"),
    ("次日午后",     "津浦线 · 车厢",     "一九四五年十月 · 次日午后"),
    ("照相馆",       "北平 · 琉璃厂照相馆", "一九三六年秋"),
    ("徐州附近",     "徐州以南 · 荒野",     "一九四五年 · 第二夜"),
    ("旧书店",       "北平 · 东安市场旧书店", "一九三六年冬"),
    ("南京城南某老巷", "南京 · 城南老巷",   "一九四五年十月底 · 阴天"),
    ("南京街头",     "南京 · 街头",         "一九四五年十一月"),
    ("前门外某胡同深处", "北平 · 前门外胡同", "一九三七年夏"),
    ("小旅馆",       "南京 · 小旅馆",       "一九四五年十一月下旬 · 雨"),
    ("报社",         "南京 · 新街口报社",   "一九四五年十一月底 · 上午"),
]

# 场景 → BGM（按 bg 文本里的特征片段匹配）。没列出的场景 = 留白，只有环境音
BGM_MAP = [
    ("单身教员宿舍", "dorm"),
    ("某胡同口", "memory"),
    ("照相馆", "memory"),
    ("旧书店", "memory"),
    ("徐州附近", "search"),
    ("南京街头", "street"),
    ("前门外某胡同深处", "memory"),
]

# 场景 → CG 图（按 bg 文本特征匹配）。没列出的场景 = 黑屏占位
CG_MAP = [
    ("单身教员宿舍", "novel/cg/dorm.webp"),
    ("前门火车站", "novel/cg/station.webp"),
    ("代用客车连接处（第一夜）", "novel/cg/train.webp"),
    ("南下列车（次日午后）", "novel/cg/train-noon.webp"),
    ("徐州附近的荒野", "novel/cg/train.webp"),
    ("北平某胡同口", "novel/cg/hutong-autumn.webp"),
    ("照相馆", "novel/cg/studio.webp"),
    ("旧书店二楼阁楼", "novel/cg/bookstore.webp"),
    ("南京城南某老巷", "novel/cg/alley.webp"),
    ("南京街头的漫游", "novel/cg/street.webp"),
    ("北平前门外某胡同深处", "novel/cg/hutong-noon.webp"),
    ("小旅馆一楼堂屋", "novel/cg/inn.webp"),
    ("报社一楼", "novel/cg/press-ground.webp"),
]

# 场景中途换 CG：(bg 特征, 行内文本, 图片)
CG_SWITCH = [
    ("照相馆", "咔嚓——轰", "novel/cg/studio-flash.webp"),
    ("徐州附近的荒野", "盘查的兵走了", "novel/cg/train.webp"),
    ("徐州附近的荒野", "拉开车厢门", "novel/cg/car-soldiers.webp"),
    ("报社一楼", "里头的副刊编辑部", "novel/cg/press.webp"),
]

# 场景 → 环境音（循环）。没列出的场景 = 无环境音
AMB_MAP = [
    ("前门火车站", "station"),
    ("报社一楼", "press-ground"),
    ("代用客车连接处（第一夜）", "rails"),
    ("次日午后", "rails"),
    ("徐州附近", "rails"),
    ("南京城南某老巷", "drizzle"),
    ("南京街头", "drizzle"),
    ("小旅馆", "drizzle-indoor"),
]

# 场景中途换环境音：(bg 特征, 行内文本, 环境音键)
AMB_SWITCH = [
    ("报社一楼", "里头的副刊编辑部", "press-up"),
]

# 特定瞬间的演出：(bg 特征, 行内文本, [指令...])
DIRECTOR = [
    ("报社一楼", "他脑子里像是有什么东西炸开了", [
        {"fx": "tinnitus", "ms": 1200, "fade": 1200, "sustain": 3200},
    ]),
    ("报社一楼", "足足五秒钟", [
        {"fx": "duckamb", "to": 0, "ms": 6500, "delay": 900},
        {"fx": "heartbeat", "beats": 7, "delay": 1600},
    ]),
]

# 行级音效：(bg 特征, 该行包含的文本, [(音效键, 音量), ...])
SFX_MAP = [
    ("单身教员宿舍", "门没关严，被人用脚尖轻轻踢开了", [("door-creak", 0.30)]),
    ("代用客车连接处（第一夜）", "后脑勺重重撞在冰冷的铁皮壁上", [("thud", 0.30)]),
    ("照相馆", "咔嚓——轰", [("flash", 0.45)]),
    ("徐州附近", "刺耳的金属摩擦声", [("brake", 0.36)]),
    ("徐州附近", "拉开车厢门", [("door-iron", 0.34), ("boots", 0.26)]),
    ("报社", "撕下一张印着红格子的窄条稿纸", [("paper", 0.33)]),
    ("报社", "重重压上纸面的刹那", [("pencil-snap", 0.42)]),
    ("报社", "木椅子发出一声刺耳的刮擦声", [("chair-scrape", 0.34)]),
    ("南京城南某老巷", "笃、笃、笃", [("knock", 0.26)]),
    ("南京城南某老巷", "被抽开", [("latch", 0.20)]),
    ("南京城南某老巷", "“咔哒。”", [("latch", 0.18)]),
    ("前门火车站", "月台", [("steam", 0.28)]),
]

# 场景中途换曲 / 停曲：(bg 特征, 该行开头几字, 曲目)
# 曲目写 "" = 淡出停止
BGM_SWITCH = [
    # 车站：只有跟毡帽讨价还价这一段有《破巷旧调》
    ("前门火车站", "安安静静地当了十分钟的看客", "alley"),
    ("前门火车站", "转身挤进了检票口", ""),
    # 终幕：她察觉到的那一刻才起《重逢》
    ("报社", "足足五秒钟", "reunion"),
]

# 这些词说明是"时间跳跃"，用短切
SHORT_CUT_WORDS = ["次日", "第二夜", "第三天", "第二天", "大半个月", "一个月", "数日"]


# ------------------------------------------------------------------ 工具
HALF2FULL = {".": "。", ",": "，", "!": "！", "?": "？",
             ";": "；", ":": "：", "(": "（", ")": "）"}


def normalize_punct(text):
    """Word 里混进来的半角标点，紧挨中文时换成全角。"""
    if not text:
        return text
    out = []
    for i, ch in enumerate(text):
        prev_cjk = i > 0 and "\u4e00" <= text[i - 1] <= "\u9fa5"
        next_cjk = i + 1 < len(text) and "\u4e00" <= text[i + 1] <= "\u9fa5"
        if ch in HALF2FULL and (prev_cjk or next_cjk):
            out.append(HALF2FULL[ch])
        else:
            out.append(ch)
    return "".join(out)


def clean(line):
    line = line.replace("\u3000", " ").replace("\xa0", " ").replace("\r", "")
    return normalize_punct(line.strip())


def split_long(text, limit=TARGET):
    """分级断句：强断点 。！？… → 中 ；： → 弱 ，、；引号内不断。

    - 超 TARGET 才切；
    - 优先强断点；没有强断点退到中、再退到弱；
    - 引号未闭合时一律不切（除非超 HARD，此时补收尾引号）；
    - 断口若落在 ，上，屏末补成 。，下一屏开头的标点丢掉。
    """
    if len(text) <= limit:
        return [text]

    parts, buf, depth = [], "", 0
    i = 0
    mode = 0                      # 0=只用强断点 1=可用中级 2=可用弱级
    while i < len(text):
        ch = text[i]
        buf += ch
        if ch in "“「『":
            depth += 1
        elif ch in "”」』":
            depth = max(0, depth - 1)
        i += 1

        if depth > 0 and len(buf) < limit * 1.15:
            continue               # 引号内：先不切（留到快满一屏再动）
        if depth > 0 and ch in SENT_END:
            # 引号内遇到句末标点且已够长：收尾补引号，下一屏重新开引号
            parts.append(buf + "”")
            buf = "“"
            depth = 1
            mode = 0
            continue

        if len(buf) < limit:
            continue

        # 分级判断
        if ch in SENT_END:
            parts.append(buf); buf = ""; mode = 0; continue
        if ch in SOFT_END and mode >= 1:
            parts.append(buf); buf = ""; mode = 0; continue
        if ch in WEAK_END and mode >= 2:
            parts.append(buf); buf = ""; mode = 0; continue

        # 到这一屏已超限，但当前字符不是可用断点：放宽一级，继续往前找
        if ch in SOFT_END and mode < 1:
            parts.append(buf); buf = ""; mode = 0; continue
        if ch in WEAK_END and mode < 2:
            parts.append(buf); buf = ""; mode = 0; continue

        if len(buf) >= HARD:
            # 兜底硬断
            if depth > 0:
                parts.append(buf.rstrip() + "”")
                buf = "“"
                depth = 1
            else:
                parts.append(buf); buf = ""
            mode = 0

    if buf.strip() and buf.strip() not in ("“", "「"):
        parts.append(buf)

    # 二次处理：仍超目标、且句中有弱断点的屏，再切一刀（可连切多次）
    def resplit(p, depth=0):
        if len(p) <= limit or depth > 6:
            return [p]
        cut = -1
        for k in range(len(p) - 2, 0, -1):      # 末位不算，保证每次都有进展
            if p[k] in WEAK_END and p[k - 1] not in "“「":
                cut = k
                break
        if cut > limit * 0.4:
            return resplit(p[:cut + 1], depth + 1) + resplit(p[cut + 1:], depth + 1)
        return [p]

    final = []
    for p in parts:
        final.extend(resplit(p))

    # 碎屏合并：下一屏若以虚词开头，并回上一屏（上限 88 字）
    DEP = "的了着地得是和与而却也就都还又很更最"
    merged = []
    for p in final:
        if merged and p and p[0] in DEP and len(merged[-1]) + len(p) <= 88:
            merged[-1] = merged[-1] + p
        else:
            merged.append(p)
    final = merged

    # 断口整形：屏末逗号改句号；下屏开头的标点丢掉
    shaped = []
    for idx, p in enumerate(final):
        p = p.strip()
        if not p:
            continue
        if idx < len(final) - 1 and p.endswith(("，", "；", "：", "、")):
            p = p[:-1] + "。"
        shaped.append(p)
    out = []
    for p in shaped:
        if out and p[:1] in "，。；：、":
            p = p[1:]
        if not p:
            continue
        # 只剩引号/省略号的碎片：开引号丢掉，闭引号并回上一屏
        if re.fullmatch(r"[“”「」『』…\s]+", p):
            closers = "".join(ch for ch in p if ch in "”」』")
            if closers and out and out[-1][-1:] not in "”」』":
                out[-1] = out[-1] + closers
            continue
        out.append(p)
    return out


def parse_dialogue(text):
    m = re.match(r"^([\u4e00-\u9fa5]{1,4})[:：]\s*(.+)$", text)
    if not m or m.group(1) not in SPEAKERS:
        return "", text
    return m.group(1), m.group(2).strip()


def strip_emphasis(text):
    if "**" not in text:
        return text, False
    return text.replace("**", ""), True


def pull_pause(text):
    m = re.search(r"[（(]停顿\s*([\d.]+)[）)]", text)
    if not m:
        return text, None
    return (text[:m.start()] + text[m.end():]).strip(), int(float(m.group(1)) * 1000)


def amb_key(text):
    for kw, key in AMB_KEYS:
        if kw in text:
            return key
    return None


# ------------------------------------------------------------------ 编译
def compile_file(path, cid, chapter_name, warn):
    raw = io.open(path, encoding="utf-8").read().split("\n")

    scenes = []
    cur = None
    bg_stack = []            # [(bg, amb, bgm)]
    slow = False
    pending_flash = False    # 已见闪回标记，等下一个场景起点

    def look_place(bg_text):
        """地点对照表 → (place, when)；找不到就自动解析。"""
        for key, place, when in PLACES:
            if key in bg_text:
                return place, when
        # 兜底：剥掉日期与括号
        m = re.match(r"^(\d{4}年[\d]{1,2}月[^，,、]*)[，,、]?(.*)$", bg_text)
        when, rest = (m.group(1), m.group(2)) if m else ("", bg_text)
        paren = re.findall(r"[（(]([^）)]*)[）)]", rest)
        rest = re.sub(r"[（(][^）)]*[）)]", "", rest).strip("，,、 ")
        return rest or bg_text, " · ".join([when] + paren).strip(" ·")

    def new_scene(bg_text, amb, bgm, fx=None):
        nonlocal cur
        place, when = look_place(bg_text or "")
        cut = "short" if any(w in (bg_text or "") for w in SHORT_CUT_WORDS) else "normal"
        bgm_key = None
        for key, track in BGM_MAP:
            if key in (bg_text or ""):
                bgm_key = track
                break
        cg_file = None
        for key, img in CG_MAP:
            if key in (bg_text or ""):
                cg_file = img
                break
        amb_key2 = None
        for key, amb_v in AMB_MAP:
            if key in (bg_text or ""):
                amb_key2 = amb_v
                break
        cur = {
            "id": "", "bg": bg_text or "", "bgKey": "",
            "place": place, "when": when, "cutMode": cut, "cg": cg_file,
            "sceneBgm": bgm_key,
            "amb": amb_key2 if amb_key2 is not None else amb, "ambText": "",
            "bgm": bgm_key or bgm, "fx": list(fx or []), "lines": [],
        }
        scenes.append(cur)

    def ensure_scene():
        nonlocal cur
        if cur is None:
            new_scene("", None, None)

    def directive(fx, hold=700, **extra):
        ensure_scene()
        d = {"who": "", "text": "", "fx": fx, "hold": hold}
        d.update(extra)
        cur["lines"].append(d)

    for raw_line in raw:
        line = clean(raw_line)
        if not line:
            continue

        markers = re.findall(r"【([^】]*)】", line)
        body = re.sub(r"【[^】]*】", "", line).strip()

        for mk in markers:
            mk_s = mk.strip()

            if re.match(r"^(序幕|第一幕|第二幕|终幕)[：:]", mk_s):
                continue
            if mk_s.endswith("·完") or mk_s.endswith("·終"):
                continue

            # ---- 换场景
            if mk_s.startswith("背景：") or mk_s.startswith("场景转换："):
                val = mk_s.split("：", 1)[1].strip()
                if pending_flash:
                    new_scene(val, None, None, fx=["flashbackIn"])
                    pending_flash = False
                else:
                    new_scene(val,
                              cur["amb"] if cur else None,
                              None)          # BGM 不继承：没配就是留白
                continue

            # ---- 环境音
            if mk_s.startswith("环境音："):
                # 只记录原文，不再自动映射成音效键——只有 AMB_MAP 里明确配过的场景才有环境音
                val = mk_s.split("：", 1)[1].strip()
                ensure_scene()
                cur["ambText"] = val
                continue

            # ---- 场景级 BGM
            if mk_s.startswith("BGM："):
                ensure_scene()
                key = mk_s.split("：", 1)[1].strip()
                if cur["lines"]:
                    cur["lines"].append({"who": "", "text": "", "fx": "bgm",
                                         "bgm": key, "hold": 200})
                cur["bgm"] = key
                continue

            # ---- 进入闪回
            if "闪回" in mk_s and ("淡出" in mk_s or "回忆" in mk_s):
                pending_flash = True
                slow = False
                bg_stack.append((cur["bg"] if cur else "",
                                 cur["amb"] if cur else None,
                                 cur["bgm"] if cur else None))
                continue

            # ---- 退出闪回
            if "切回" in mk_s:
                back = bg_stack.pop() if bg_stack else ("", None, None)
                new_scene(back[0], back[1], back[2], fx=["flashbackOut"])
                continue

            # ---- 慢镜头（场景级）
            if "慢镜头" in mk_s:
                slow = True
                ensure_scene()
                if "slow" not in cur["fx"]:
                    cur["fx"].append("slow")
                continue

            # ---- 行内演出
            if mk_s.startswith("画面演出") or mk_s.startswith("演出："):
                if "模糊" in mk_s or "发亮" in mk_s:
                    directive("tearBlur", 900)
                if "定格" in mk_s:
                    directive("freeze", 1200)
                if "纯白" in mk_s:
                    directive("fadeWhite", 1600)
                continue

            if mk_s.startswith("尾声环境音"):
                if "鸽哨" in mk_s:
                    directive("silence", 3000)
                    directive("dove", 2600)
                continue

            if mk_s.startswith("立绘切入"):
                val = mk_s.split("：", 1)[1] if "：" in mk_s else ""
                directive("cast", 700, cast=val)
                continue

            warn.append("未识别标记：%s" % mk_s[:36])

        if not body:
            continue

        # ---- 正文
        body, emph = strip_emphasis(body)
        body, pause_ms = pull_pause(body)
        who, text = parse_dialogue(body)

        if pending_flash:
            new_scene(cur["bg"] if cur else "", None, None, fx=["flashbackIn"])
            pending_flash = False

        ensure_scene()

        # 场景中途换曲（比如终幕：她抬头那一刻切《重逢》）
        if cur is not None:
            bgtext = cur.get("bg") or ""
            for key, prefix, track in BGM_SWITCH:
                clean_body = body.replace("**", "").strip().lstrip("“「『")
                if key in bgtext and prefix in clean_body:
                    if cur.get("bgm") != track:
                        # 只插一条换曲指令，不改场景默认曲
                        cur["lines"].append({"who": "", "text": "", "fx": "bgm",
                                             "bgm": track, "hold": 200})

        # 这一行要不要挂音效
        hit_sfx = None
        if cur is not None:
            bgtext = cur.get("bg") or ""
            for key, needle, cues in SFX_MAP:
                if key in bgtext and needle in text:
                    hit_sfx = cues
                    break

        # 这一行要不要换 CG
        hit_cg = None
        if cur is not None:
            bgtext = cur.get("bg") or ""
            for key, needle, img in CG_SWITCH:
                if key in bgtext and needle in text:
                    hit_cg = img
                    break
        if hit_cg:
            cur["lines"].append({"who": "", "text": "", "fx": "cg", "cg": hit_cg, "hold": 300})

        # 中途换环境音
        if cur is not None:
            bgtext = cur.get("bg") or ""
            for key, needle, ak in AMB_SWITCH:
                if key in bgtext and needle in text:
                    cur["lines"].append({"who": "", "text": "", "fx": "amb", "amb": ak, "hold": 60})
                    break
            for key, needle, cues in DIRECTOR:
                if key in bgtext and needle in text:
                    for d in cues:
                        ln2 = {"who": "", "text": "", "fx": d["fx"], "hold": 60}
                        if "to" in d: ln2["to"] = d["to"]
                        if "ms" in d: ln2["ms"] = d["ms"]
                        if "beats" in d: ln2["beats"] = d["beats"]
                        if "delay" in d: ln2["delay"] = d["delay"]
                        if "fade" in d: ln2["fade"] = d["fade"]
                        if "sustain" in d: ln2["sustain"] = d["sustain"]
                        if "ms" in d: ln2["ms"] = d["ms"]
                        cur["lines"].append(ln2)
                    break

        for idx_part, part in enumerate(split_long(text)):
            ln = {"who": who, "text": part}
            if idx_part == 0 and hit_sfx:
                ln["sfx"] = [{"k": k, "g": g} for k, g in hit_sfx]
            if emph:
                ln["emph"] = True
            if slow:
                ln["slow"] = True
            if pause_ms:
                ln["pause"] = pause_ms
                pause_ms = None
            cur["lines"].append(ln)

    scenes = [s for s in scenes if s["lines"]]
    for i, s in enumerate(scenes):
        s["id"] = "%s.%d" % (cid, i)
        s["bgKey"] = "bg-%s-%d" % (cid, i)

    return {"name": chapter_name, "scenes": scenes}


def main():
    warn, missing = [], []
    chapters, order = {}, []

    for marker, cid, fname in CHAPTER_ORDER:
        path = os.path.join(SRC, fname)
        if not os.path.exists(path):
            missing.append(fname)
            continue
        name = marker
        for line in io.open(path, encoding="utf-8"):
            m = re.search(r"【(" + marker + r"[：:][^】]*)】", line)
            if m:
                name = m.group(1)
                break
        chapters[cid] = compile_file(path, cid, name, warn)
        order.append(cid)

    # 场景级曲目覆盖：查车之后回到荒野（1.8）不要任何配乐，只留列车运行声
    SCENE_BGM_OVERRIDE = {"act1.8": None}
    for cid in chapters:
        for sc in chapters[cid]["scenes"]:
            if sc["id"] in SCENE_BGM_OVERRIDE:
                sc["bgm"] = SCENE_BGM_OVERRIDE[sc["id"]]

    # ENDING_REPLACE：终幕尾巴的演出指令全部换成一条 ending（播影片 → 渐白 → 完）
    for sc in chapters["finale"]["scenes"]:
        sc["lines"] = [l for l in sc["lines"]
                       if l.get("fx") not in ("tearBlur", "freeze", "fadeWhite", "silence", "dove")]
        sc["lines"].append({"who": "", "text": "", "fx": "ending", "hold": 0})

    data = {
        "meta": {"title": "南行", "year": "一九四五年", "order": order,
                 "targetCharsPerScreen": TARGET, "hardCharsPerScreen": HARD},
        "chapters": chapters,
    }

    js = ("/* 由 novel/build_script.py 生成，请勿手改 */\n"
          "window.NOVEL = " + json.dumps(data, ensure_ascii=False, indent=1) + ";\n")
    io.open(OUT, "w", encoding="utf-8").write(js)

    rep = ["《南行》编译报告", "=" * 46]
    total_lines = total_chars = total_directives = 0
    for cid in order:
        ch = chapters[cid]
        n = sum(len(s["lines"]) for s in ch["scenes"])
        ch_chars = sum(len(l["text"]) for s in ch["scenes"] for l in s["lines"])
        d = sum(1 for s in ch["scenes"] for l in s["lines"] if l.get("fx"))
        total_lines += n
        total_chars += ch_chars
        total_directives += d
        rep.append("%-9s 场景 %2d  屏 %3d  字 %5d  指令 %d   %s"
                   % (cid, len(ch["scenes"]), n, ch_chars, d, ch["name"]))
    rep.append("-" * 46)
    rep.append("合计 %d 章 / %d 屏 / %d 字 / %d 条演出指令"
               % (len(order), total_lines, total_chars, total_directives))
    rep.append("script.js = %.1f KB" % (os.path.getsize(OUT) / 1024.0))

    if missing:
        rep.append("缺失文件：" + "、".join(missing))
    if warn:
        rep.append("")
        rep.append("[!] 需人工确认 %d 条（去重后）：" % len(set(warn)))
        for w in sorted(set(warn)):
            rep.append("  · " + w)

    longest = ("", 0)
    over_target = 0
    over_hundred = []
    for cid in order:
        for s in chapters[cid]["scenes"]:
            for l in s["lines"]:
                t = l.get("text") or ""
                if len(t) > longest[1]:
                    longest = (t, len(t))
                if len(t) > TARGET:
                    over_target += 1
                if len(t) > 100:
                    over_hundred.append((len(t), s["id"], t))

    rep.append("")
    rep.append("超过 %d 字的屏：%d 屏" % (TARGET, over_target))
    rep.append("超过 100 字的屏：%d 屏" % len(over_hundred))
    for n2, sid, t in sorted(over_hundred, reverse=True)[:15]:
        rep.append("  · %3d 字 %s  %s…" % (n2, sid, t[:26]))
    rep.append("")
    rep.append("最长一屏：%d 字 —— %s…" % (longest[1], longest[0][:40]))

    rep.append("")
    rep.append("切口抽样（每章前 8 处，检查通顺度）：")
    for cid in order:
        shown = 0
        for s in chapters[cid]["scenes"]:
            ls = [l for l in s["lines"] if l.get("text")]
            for a, b in zip(ls, ls[1:]):
                if shown >= 8:
                    break
                rep.append("  %s… ¶ …%s" % (a["text"][-10:], b["text"][:10]))
                shown += 1
            if shown >= 8:
                break

    io.open(REPORT, "w", encoding="utf-8").write("\n".join(rep))
    print("\n".join(rep))


if __name__ == "__main__":
    main()
