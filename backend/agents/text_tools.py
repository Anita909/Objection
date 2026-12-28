"""글 다듬기: 말투(~다냥), 조사(은/는), 숫자 확인처럼 AI 없이 코드로 하는 일."""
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


# ── 말투: 문장 끝을 냥체로 바꿔요 (있다 → 있다냥, 있어요 → 있다냥, 할까? → 할까냥?) ──
# 모델에게도 냥체로 쓰라고 하지만, 빠뜨린 문장이 있으면 여기서 고쳐요.
_POLITE = [  # (존댓말 끝, 반말 끝). 위에서부터 먼저 맞는 것을 써요
    (r"입니다", "이다"), (r"습니다", "다"), (r"이에요", "이다"), (r"예요", "다"),
    (r"(?<=[았었했됐였겠있없왔갔났봤줬졌렸웠])어요", "다"), (r"해요", "한다"), (r"돼요", "된다"),
    (r"([볼할줄갈낼뺄들])게요", None), (r"네요", "다"), (r"세요", "라"), (r"요", ""),
]
_ADJECTIVES = "(중요|필요|충분|가능|비슷|불편|편|다양|부족|저렴|유리|불리|탄탄|유용|확실|안전|위험)"
_WILL = {"볼": "보", "할": "하", "줄": "주", "갈": "가", "낼": "내", "뺄": "빼", "들": "들"}


def _drop_bieup(word):
    """'합니다' → '한다'처럼 받침 ㅂ을 ㄴ으로 바꿔요. 아니면 None"""
    if len(word) < 3 or not word.endswith("니다") or not "가" <= word[-3] <= "힣":
        return None
    code = ord(word[-3]) - 0xAC00
    return word[:-3] + chr(ord(word[-3]) - 17 + 4) + "다" if code % 28 == 17 else None


def _nyang(word, end):
    """문장의 마지막 낱말 하나를 냥체로 바꿔요. end는 뒤에 오는 문장부호예요."""
    if word.endswith("냥"):
        return word
    if end.startswith("?"):
        word = re.sub(r"(인가|나|을까|까|가)요$", r"\1", re.sub(r"습니까$", "냐", re.sub(r"(세요|어요|아요)$", "냐", word)))
        return word[:-1] + "냥" if word.endswith("냐") else word + "냥"
    if word.endswith(("필요", "중요", "수요", "개요")):
        return word  # '요'로 끝나는 명사예요
    word = re.sub(r"아닙니다$", "아니다", word)
    if word.endswith("니다") and not word.endswith(("습니다", "입니다", "아니다")):
        word = _drop_bieup(word) or word
    elif word.endswith(("요", "니다")) and not word.endswith("아니다"):
        for polite, plain in _POLITE:
            new = re.sub(polite + "$", lambda m: _WILL[m.group(1)] + "겠다" if plain is None else plain, word)
            if new != word:
                word = new
                break
        else:
            return word
    elif not word.endswith("다") and not (end and word.endswith(("까", "냐", "지", "라", "자", "네", "걸"))):
        return word  # '82점'처럼 명사로 끝나면 그대로 둬요
    word = re.sub(_ADJECTIVES + "한다$", r"\1하다", word)  # 중요한다(X) → 중요하다(O)
    return word[:-1] + "냥" if word.endswith("냐") else word + "냥"


def nyang(text):
    return re.sub(r"([가-힣]+)([.!?…]*)(?=[\"'’”)]*(?:\n|$)|(?<=[.!?…])[\"'’”)]*\s)",
                  lambda m: _nyang(m.group(1), m.group(2)) + m.group(2), text)


def tidy(text):
    """사용자에게 보여 줄 글을 다듬어요: 내부 이름(C1), 굵은 글씨, 번호 이모지, 말투를 정리해요."""
    text = re.sub(r"(?<![A-Za-z0-9])C(\d)(?![0-9])", r"반론 \1", text or "")
    text = re.sub(r"[0-9#*]\ufe0f?\u20e3", "", text)  # 1️⃣ 같은 번호 이모지
    text = text.replace("**", "").replace("__", "")
    return nyang(re.sub(r"[ \t]+", " ", text).strip())


INTERNAL_WORDS = ("제공된 자료", "추출", "JSON", "sid", "프롬프트", "검증관", "counter_id", "fit_sources")


def drop_internal(text):
    """'근거 문장을 추출했어요'처럼 내부 작업을 말하는 문장은 빼요."""
    sentences = re.split(r"(?<=[.!?요])\s+", text or "")
    return " ".join(s for s in sentences
                    if not any(w.lower() in s.lower() for w in INTERNAL_WORDS)
                    and not re.search(r"(?<![A-Za-z])[SDK]\d", s))
