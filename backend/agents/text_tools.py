"""글 다듬기: 말투(~해요), 조사(은/는), 숫자 확인처럼 AI 없이 코드로 하는 일."""
import re


def clean(text):
    return re.sub(r"【[^】]*】", "", text or "").strip()


def counter_no(cid):
    """C2 → 반론 2 처럼 사용자에게 보여 줄 이름이에요."""
    if cid == "K":
        return "핵심 사실"
    return f"반론 {str(cid).lstrip('Cc')}"


def eun(name):
    """'반론 1' → '반론 1은', '반론 2' → '반론 2는' 처럼 받침에 맞는 조사를 붙여요."""
    last = name[-1]
    if last.isdigit():
        return name + ("는" if last in "2459" else "은")
    if "가" <= last <= "힣" and (ord(last) - 0xAC00) % 28 == 0:
        return name + "는"
    return name + "은"


def one_sentence(text):
    """첫 문장만 남겨요."""
    parts = re.split(r"(?<=[.!?])\s+", (text or "").strip())
    return parts[0] if parts else ""


def one_daman(text):
    """'다만'은 반론 하나에 한 번만 남겨요. 연달아 나오면 변명처럼 들려요."""
    seen = [False]

    def keep(m):
        if seen[0]:
            return ""
        seen[0] = True
        return m.group(0)
    return re.sub(r"다만[,\s]*", keep, text)


def _nums(text):
    """글 속 두 자리 이상 숫자들 (쉼표는 빼고 비교해요: 43,800 = 43800)"""
    found = re.findall(r"\d[\d,]*(?:\.\d+)?%?", text or "")
    # v10: 한 자리라도 '7%'처럼 퍼센트면 확인해요
    return [n.replace(",", "").rstrip("%") for n in found
            if len(n.replace(",", "").replace(".", "").rstrip("%")) >= 2 or n.endswith("%")]


def has_number(n, text):
    pool = set(_nums(text))
    return n in pool or n.rstrip("0").rstrip(".") in {p.rstrip("0").rstrip(".") for p in pool}


def numbers_ok(summary, text):
    """요약에 나온 숫자가 전부 글 안에 있으면 True. 숫자가 없으면 True."""
    return all(has_number(n, text) for n in _nums(summary))


def unknown_numbers(text, allowed_text):
    """글에 나온 두 자리 이상 숫자 중 allowed_text에 없는 것을 돌려줘요."""
    return [n for n in _nums(text) if not has_number(n, allowed_text)]


# ── 말투 다듬기: '~습니다', '~ㅂ니다', 문장 끝 '~다.'를 '~해요' 말투로 바꿔요 ──
_IRREGULAR = {"어렵": "어려워", "쉽": "쉬워", "가깝": "가까워", "무겁": "무거워", "가볍": "가벼워", "덥": "더워",
              "춥": "추워", "아름답": "아름다워", "그렇": "그래", "이렇": "이래", "저렇": "저래", "어떻": "어때",
              "빠르": "빨라", "다르": "달라", "모르": "몰라", "부르": "불러", "고르": "골라", "오르": "올라", "흐르": "흘러",
              "하": "해", "되": "돼", "이": "이에", "아니": "아니에"}
_JUNG = "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ"


def _split(ch):
    code = ord(ch) - 0xAC00
    return code // 588, (code % 588) // 28, code % 28   # 초성, 중성, 종성


def _join(cho, jung, jong=0):
    return chr(0xAC00 + cho * 588 + jung * 28 + jong)


def _haeyo(stem):
    """동사·형용사 줄기(stem)를 '~어요/아요' 꼴로 바꿔요. 예: 많→많아, 주→줘, 크→커, 보이→보여"""
    for k, v in _IRREGULAR.items():
        if stem.endswith(k) and (k not in ("하", "되", "이") or stem == k or len(k) == 1):
            if stem.endswith(k):
                return stem[: -len(k)] + v
    last = stem[-1]
    if not ("가" <= last <= "힣"):
        return stem + "어"
    cho, jung, jong = _split(last)
    v = _JUNG[jung]
    if jong:  # 받침이 있으면 붙여 써요: 많아, 없어
        return stem + ("아" if v in "ㅏㅗ" else "어")
    merge = {"ㅏ": "ㅏ", "ㅓ": "ㅓ", "ㅐ": "ㅐ", "ㅔ": "ㅔ", "ㅕ": "ㅕ", "ㅗ": "ㅘ", "ㅜ": "ㅝ", "ㅣ": "ㅕ", "ㅚ": "ㅙ"}
    if v in merge:
        return stem[:-1] + _join(cho, _JUNG.index(merge[v]))
    if v == "ㅡ":  # 크→커, 아프→아파
        prev = stem[-2] if len(stem) > 1 and "가" <= stem[-2] <= "힣" else ""
        bright = prev and _JUNG[_split(prev)[1]] in "ㅏㅗ"
        return stem[:-1] + _join(cho, _JUNG.index("ㅏ" if bright else "ㅓ"))
    return stem + "어"


def _drop_jong(ch, jong_index):
    """마지막 글자의 받침(ㅂ=17, ㄴ=4)을 떼요. 받침이 다르면 None"""
    cho, jung, jong = _split(ch)
    return _join(cho, jung) if jong == jong_index else None


def _soft_word(word):
    """'많습니다', '줍니다', '낮다', '한다', '높았다' 같은 끝말 하나를 해요체로 바꿔요. 못 바꾸면 None"""
    if word.endswith("입니다") or word.endswith("이다"):
        body = word[:-3] if word.endswith("입니다") else word[:-2]
        if not body:
            return "이에요"
        last = body[-1]
        no_batchim = "가" <= last <= "힣" and _split(last)[2] == 0
        return body + ("예요" if no_batchim else "이에요")
    for past in ("았", "었", "였", "했", "됐", "겠", "웠", "졌", "봤", "줬", "났", "왔", "갔", "썼", "켰", "뤘", "렸"):
        for tail in ("습니다", "다"):
            if word.endswith(past + tail):
                return word[: -len(tail)] + "어요"
    if word.endswith("습니다"):
        return _haeyo(word[:-3]) + "요"
    if word.endswith("니다") and len(word) >= 3:  # 줍니다 → 주 + ㅂ니다
        base = _drop_jong(word[-3], 17)
        if base:
            return _haeyo(word[:-3] + base) + "요"
    if word.endswith("는다"):
        return _haeyo(word[:-2]) + "요"
    if word.endswith("다") and len(word) >= 2:
        prev = word[-2]
        if not ("가" <= prev <= "힣"):
            return None
        base = _drop_jong(prev, 4)  # 한다 → 하, 된다 → 되, 늘어난다 → 늘어나
        if base:
            return _haeyo(word[:-2] + base) + "요"
        return _haeyo(word[:-1]) + "요"   # 낮다 → 낮아요, 크다 → 커요
    return None


def _soften_endings(text):
    def fix(m):
        soft = _soft_word(m.group(1))
        return (soft or m.group(1)) + m.group(2)
    text = re.sub(r"([가-힣]+(?:습니다|니다))(?=([\s.!?,)]|$))", lambda m: (_soft_word(m.group(1)) or m.group(1)), text)
    # 문장 끝 '~다.'만 바꿔요 (문장 중간의 '다양한' 같은 말은 건드리지 않아요)
    return re.sub(r"([가-힣]+다)(\s*[.!]|\s*$)", fix, text)


STIFF = {"존중합니다": "존중해요"}


def tidy(text):
    """사용자에게 보여 줄 글을 다듬어요: 내부 이름(C1), 굵은 글씨, 번호 이모지, 딱딱한 말투를 정리해요."""
    text = re.sub(r"(?<![A-Za-z0-9])C(\d)(?![0-9])", r"반론 \1", text or "")
    text = re.sub(r"[0-9#*]\ufe0f?\u20e3", "", text)  # 1️⃣ 같은 번호 이모지
    text = text.replace("**", "").replace("__", "")
    for stiff, soft in STIFF.items():
        text = text.replace(stiff, soft)
    lines = [_soften_endings(line) for line in text.split("\n")]
    return re.sub(r"[ \t]+", " ", "\n".join(lines)).strip()


INTERNAL_WORDS = ("제공된 자료", "추출", "JSON", "sid", "프롬프트", "검증관", "counter_id", "fit_sources")


def drop_internal(text):
    """'근거 문장을 추출했어요'처럼 내부 작업을 말하는 문장은 빼요."""
    sentences = re.split(r"(?<=[.!?요])\s+", text or "")
    return " ".join(s for s in sentences
                    if not any(w.lower() in s.lower() for w in INTERNAL_WORDS)
                    and not re.search(r"(?<![A-Za-z])[SDK]\d", s))
