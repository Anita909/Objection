"""출처 확인: 자료 주소를 직접 열어 제목과 인용 문장이 정말 있는지 봐요."""
import html as html_lib
import io
import ipaddress
import re
import socket
from datetime import date
from urllib.parse import urljoin, urlparse

import requests

from agents.progress import dev
from agents.state import is_logic
from agents.text_tools import numbers_ok

CONFIRMED = ("확인됨", "검색 결과로 확인")  # 근거로 쓰는 표시
MAX_SOURCES_TO_CHECK = 12  # 검증에 넘기는 자료 수 상한 (토큰 한도 때문)
EXCERPT_CHARS = 2000  # 검증관에게 넘길 페이지 원문 길이 (인용 문장 주변)


def norm_url(url):
    u = urlparse((url or "").strip())
    return (u.netloc.lower().removeprefix("www.") + u.path.rstrip("/")).lower()


def search_evidence(resp):
    """모델이 실제로 검색해서 본 {주소: 그 주소의 검색 결과 제목}을 돌려줘요.
    OpenAI(web_search)와 Gemini(grounding_metadata) 응답을 모두 읽어요."""
    found = {}

    def add(url, text=""):
        if url:
            key = norm_url(url)
            found[key] = (found.get(key, "") + " " + (text or "")).strip()

    raw = getattr(resp, "raw", None)
    for item in getattr(raw, "output", None) or []:
        if item.type == "web_search_call":
            for src in getattr(item.action, "sources", None) or []:
                add(getattr(src, "url", None))
        elif item.type == "message":
            for part in item.content or []:
                for ann in getattr(part, "annotations", None) or []:
                    if getattr(ann, "type", "") == "url_citation":
                        add(ann.url, ann.title)
    for cand in getattr(raw, "candidates", None) or []:
        gm = getattr(cand, "grounding_metadata", None)
        for chunk in getattr(gm, "grounding_chunks", None) or []:
            web = getattr(chunk, "web", None)
            if web:
                uri = getattr(web, "uri", None)
                title = getattr(web, "title", "") or ""
                add(uri, title)
                final = resolve_url(uri)
                if final and final != uri:
                    add(final, title)
    return found


_page_cache = {}
_redirect_cache = {}


def _is_grounding_redirect(url):
    return bool(url and "vertexaisearch.cloud.google.com/grounding-api-redirect" in url)


def resolve_url(url):
    """Gemini grounding 리다이렉트 주소를 실제 출처 주소로 풀어요."""
    if not _is_grounding_redirect(url):
        return url
    if url in _redirect_cache:
        return _redirect_cache[url]
    try:
        r = _open(url, headers={"User-Agent": "Mozilla/5.0 (objection-server)"})
        final = r.url
        r.close()
    except requests.RequestException:
        return url
    if len(_redirect_cache) >= 200:
        _redirect_cache.clear()
    _redirect_cache[url] = final
    return final


def _read_pdf(data):
    """PDF 앞부분(최대 30쪽)의 글을 읽어요. 그림으로 된 PDF는 글이 없어서 못 읽어요."""
    try:
        from pypdf import PdfReader
        reader = PdfReader(io.BytesIO(data))
        text = " ".join((page.extract_text() or "") for page in reader.pages[:30])
        text = re.sub(r"\s+", " ", text)
        return ("ok", text) if len(text) > 200 else ("pdf", "")
    except Exception as e:
        dev(f"PDF 읽기 실패: {type(e).__name__}")
        return ("pdf", "")


def _is_public(url):
    """내 컴퓨터나 사내망 주소(localhost, 192.168.x.x 등)는 열지 않아요."""
    try:
        infos = socket.getaddrinfo(urlparse(url).hostname or "", None)
    except (OSError, UnicodeError):
        return True  # 주소를 못 찾으면 어차피 requests가 실패해요
    return all(ipaddress.ip_address(info[4][0].split("%")[0]).is_global for info in infos)


def _open(url, headers):
    """페이지를 열어요. 다른 주소로 넘겨질 때마다 공개된 주소인지 다시 확인해요."""
    for _ in range(6):
        if not url.startswith(("http://", "https://")) or not _is_public(url):
            raise requests.RequestException("열 수 없는 주소")
        r = requests.get(url, timeout=10, allow_redirects=False, stream=True, headers=headers)
        if not r.is_redirect:
            return r
        r.close()
        url = urljoin(url, r.headers["location"])
    raise requests.TooManyRedirects()


def fetch_page(url):
    """주소를 직접 열어 (상태, 페이지 글)을 돌려줘요.
    상태: "ok" 열림, "missing" 없음, "blocked" 로봇 접속을 막음, "pdf" PDF라 글을 못 읽음"""
    if not url or not url.startswith("http"):
        return "missing", ""
    if url in _page_cache:
        return _page_cache[url]
    try:
        r = _open(url, headers={"User-Agent": "Mozilla/5.0 (objection-server)"})
        if r.status_code in (401, 403, 429):
            result = ("blocked", "")
        elif r.status_code >= 400:
            result = ("missing", "")
        elif "pdf" in r.headers.get("content-type", "").lower() or url.lower().split("?")[0].endswith(".pdf"):
            result = _read_pdf(r.raw.read(10_000_000, decode_content=True))
        else:
            raw = r.raw.read(600_000, decode_content=True)
            html = raw.decode(r.encoding or "utf-8", errors="ignore")
            text = re.sub(r"<script.*?</script>|<style.*?</style>", " ", html, flags=re.S | re.I)
            text = html_lib.unescape(re.sub(r"<[^>]+>", " ", text))
            result = ("ok", re.sub(r"\s+", " ", text))
        r.close()
    except requests.RequestException:
        result = ("missing", "")
    if len(_page_cache) >= 200:  # 서버는 오래 켜 두니까, 기억해 둔 페이지가 끝없이 쌓이지 않게 비워요
        _page_cache.clear()
    _page_cache[url] = result
    return result


def words(text):
    return set(re.findall(r"[가-힣a-z0-9]{2,}", (text or "").lower()))


def squash(text):
    """비교하려고 한글·영문·숫자만 남겨요 (띄어쓰기, 문장부호 차이를 없애요)."""
    return re.sub(r"[^가-힣a-z0-9]", "", (text or "").lower())


def title_in(title, text, need=0.6):
    """제목의 낱말 중 need(60%) 이상이 글 안에 있으면 '제목이 있다'고 봐요."""
    t = words(title)
    flat = squash(text)
    return bool(t) and sum(w in flat for w in t) / len(t) >= need


def quote_in(quote, text, need=0.8):
    """인용 문장이 글 안에 거의 그대로(4글자 조각의 80% 이상) 있으면 True."""
    q, flat = squash(quote), squash(text)
    if len(q) < 8:
        return False
    grams = {q[i:i + 4] for i in range(len(q) - 3)}
    return sum(g in flat for g in grams) / len(grams) >= need


def excerpt(quote, page, size=EXCERPT_CHARS):
    """페이지 원문에서 인용 문장 주변을 잘라 와요. 검증관이 요약이 아니라 원문을 보고 판단하게요."""
    chars = [c for c in (quote or "") if c.isalnum()][:16]
    pos = -1
    if len(chars) >= 8:
        m = re.search(r"\W*".join(re.escape(c) for c in chars), page, flags=re.I)
        pos = m.start() if m else -1
    start = max(0, pos - size // 2) if pos >= 0 else 0
    return page[start:start + size].strip()


def check_source(src, found):
    """자료 하나에 check(표시), page(열어 본 결과), summary_ok(요약 숫자 확인)를 붙여요.
    v6: 검색 결과에 있던 주소라도 그냥 통과시키지 않아요. 제목과 인용 문장이 실제 글에 있어야 해요."""
    url = src.get("url")
    if _is_grounding_redirect(url):
        resolved = resolve_url(url)
        if resolved and resolved != url:
            src["url"] = url = resolved
    status, page = fetch_page(url)
    src["page"] = status
    snippet = found.get(norm_url(url), "")
    in_search = norm_url(url) in found
    text = page + " " + snippet
    has_title = title_in(src.get("title"), text)
    has_quote = quote_in(src.get("quote"), text)
    if has_title and has_quote:
        src["check"] = "확인됨" if status == "ok" and quote_in(src.get("quote"), page) else (
            "검색 결과로 확인" if in_search else "미확인")
    elif status == "ok" and has_title:
        src["check"] = "내용 불일치"   # 제목은 맞는데 인용한 내용이 페이지에 없어요
    elif status == "ok":
        src["check"] = "제목 불일치"   # 다른 페이지예요 (예: 학과 소개 페이지에 '실태조사' 제목을 붙임)
    elif in_search:
        src["check"] = "읽을 수 없음"  # PDF·차단이라 확인을 못 했어요
    else:
        src["check"] = "미확인"
    # 숫자는 페이지를 직접 열어 확인한 자료에서만 믿어요 (검색 결과 글에는 다른 페이지 내용이 섞일 수 있어요)
    proof = text if src["check"] == "확인됨" else ""
    src["summary_ok"] = numbers_ok(src.get("summary"), proof)
    src["caveat_ok"] = numbers_ok(src.get("caveat"), proof)
    # v10: 직접 확인한 자료는 원문 일부(excerpt)를 붙여 둬요. 숫자 확인도 이 원문으로 해요
    src["excerpt"] = excerpt(src.get("quote"), page) if src["check"] == "확인됨" else ""
    return src


def evidence_text(src):
    """이 자료에서 숫자를 믿어도 되는 글(제목, 대상, 연도, 인용, 확인된 요약, 원문 일부)을 모아요."""
    summary = src.get("summary") if src.get("summary_ok") else ""
    return " ".join(str(x or "") for x in (src.get("title"), src.get("covers"), src.get("year"), src.get("quote"),
                                           summary, src.get("excerpt")))


YEAR = re.compile(r"(?<!\d)20\d\d(?!\d)")


def stale_numbers(text, sources):
    """옛날 숫자를 연도 없이 말하고 있으면 [(숫자, 그 숫자의 연도)]를 돌려줘요.
    원문에서 숫자와 가장 가까운 연도를 그 숫자의 연도로 보고, 자료의 가장 최근 연도와 비교해요."""
    this_year = date.today().year
    out = []
    for number in dict.fromkeys(re.findall(r"\d[\d,]*(?:\.\d+)?", YEAR.sub(" ", text or ""))):
        for src in sources:
            page = src.get("excerpt") or ""
            years = [int(y) for y in YEAR.findall(f"{src.get('title')} {src.get('year')} {page}") if int(y) <= this_year]
            spots = [m.start() for m in re.finditer(rf"(?<![\d.,]){re.escape(number)}(?![\d]|[.,]\d)", page)]
            near = []
            for spot in spots:
                around = [(abs(m.start() - spot), int(m.group())) for m in YEAR.finditer(page)
                          if abs(m.start() - spot) <= 120 and int(m.group()) <= this_year]
                if around:
                    near.append(min(around)[1])
            # 한 곳이라도 최근 연도 옆에 나오거나 연도를 알 수 없으면 문제 삼지 않아요
            if near and len(near) == len(spots) and max(near) < max(years) and str(max(near)) not in text:
                out.append((number, max(near)))
                break
    return out


def stale_warnings(text, sources):
    return [f"{number}은 {year}년 숫자야. {year}년이라고 밝혀" for number, year in stale_numbers(text, sources)]


def count_checks(sources):
    keys = ("확인됨", "검색 결과로 확인", "내용 불일치", "제목 불일치", "읽을 수 없음", "미확인")
    return {k: sum(s.get("check") == k for s in sources) for k in keys}


def usable(sources, require_fit=False):
    """근거로 쓸 수 있는 자료만, 필요한 칸만 남겨요. 숫자가 확인 안 된 요약은 빼요.
    require_fit=True면 검증 단계에서 '대상이 맞다'고 인정받은 자료만 남겨요."""
    out = []
    for s in sources:
        if s.get("check") not in CONFIRMED or (require_fit and not s.get("fits")):
            continue
        item = {k: s.get(k) for k in ("sid", "counter_id", "title", "publisher", "year", "covers", "stance", "quote",
                                      "source_type")}
        if s.get("summary_ok"):
            item["summary"] = s.get("summary")
        if s.get("caveat") and s.get("caveat_ok"):
            item["caveat"] = s.get("caveat")  # 자료 안의 불리한 내용도 같이 넘겨요
        if s.get("excerpt"):
            item["excerpt"] = s["excerpt"]    # 페이지 원문 일부 (v10)
        out.append(item)
    return out[:MAX_SOURCES_TO_CHECK]


def pool(state):
    """아직 어느 반론에도 쓰이지 않은, 확인된 자료 모음(P)이에요."""
    return [s for s in usable(state["sources"]) if s["counter_id"] == "P"]


def assign(counters, sources):
    """반론이 고른 자료(source_sids)를 그 반론의 자료로 옮겨요. 자료 하나는 반론 하나에만 써요."""
    sources = [dict(s) for s in sources]
    by_sid = {s["sid"]: s for s in sources}
    for c in counters:
        if is_logic(c):
            continue
        for sid in c.get("source_sids") or []:
            s = by_sid.get(sid)
            if s and s.get("counter_id") == "P" and s.get("check") in CONFIRMED:
                s["counter_id"] = c["id"]
    return sources
