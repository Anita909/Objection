"""2단계 자료 먼저 찾기: 반론을 만들기 전에 이 주제의 자료를 넓게 찾아요."""
from agents.progress import emit
from agents.research import search
from agents.sources import CONFIRMED, check_source, count_checks, norm_url


def scout(state):
    """v9: 반론을 만들기 전에 짧은 검색어로 자료부터 넓게 찾아요. 반론은 이 자료를 보고 골라요."""
    analysis = state["analysis"]
    pool_target = {"id": "P", "title": "이 주장을 반박하거나 흔들 수 있는 독립 자료 (실험, 조사, 통계)",
                   "evidence_scope": analysis.get("scope"),
                   "search_queries": analysis.get("scout_queries") or analysis.get("key_issues") or [state["claim"]]}
    targets = [pool_target] + ([state["key_target"]] if state.get("key_target") else [])
    emit("scout", "반론을 만들기 전에, 이 주제를 다룬 자료부터 넓게 찾아보겠다냥")
    found_sources, found, searched = search(targets)
    sources = []
    for s in found_sources:
        if s.get("counter_id") in ("P", "K") and s.get("url"):
            check_source(s, found)
            if all(norm_url(x["url"]) != norm_url(s["url"]) for x in sources):
                sources.append(dict(s, round=0, sid=f"S{len(sources) + 1}"))
    good = sum(s["check"] in CONFIRMED for s in sources)
    dropped = len(sources) - good
    msg = f"믿을 만한 자료 {good}개를 찾았다냥" + (f" (페이지에서 확인이 안 되는 자료 {dropped}개는 걸러 냈다냥)" if dropped else "")
    emit("scout", msg + ". 이 자료를 보고 반박할 거리를 골라 보겠다냥", good=good, dropped=dropped)
    log = {"round": 0, "counter_ids": [t["id"] for t in targets], "reason": "scout",
           "queries": {t["id"]: t.get("search_queries", []) for t in targets},
           "searched": searched, "found": count_checks(sources)}
    return {"sources": sources, "research_log": [log], "search_failed": not searched,
            "last_sid": len(sources), "research_round": 0}
