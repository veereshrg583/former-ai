"""Answer observed Karnataka price questions from the dashboard's market service."""
import re
from decimal import Decimal

from services.live_market_service import LiveFeedError, get_live_mandi_board


def _money(amount):
    return f"₹{amount:,.2f}"


def _comparison(query, rows, direction):
    """Compare reported modal prices only within the latest crop report date."""
    target = (min if direction == "lowest" else max)(Decimal(str(r["modal_price"])) for r in rows)
    winners = [r for r in rows if Decimal(str(r["modal_price"])) == target]
    best = winners[0]
    names = ", ".join(sorted({r["market"] for r in winners}))
    lines = [f"{direction.title()} among available reports — {names} at {_money(target)}/q."]
    if not re.search(r"\b(compared|compare|vs|versus|than|more|difference|extra)\b", query):
        return lines
    matches = set()
    for row in rows:
        name = re.sub(r"\bapmc\b", "", row["market"].casefold()).strip()
        if name and re.search(r"(?<!\w)" + re.escape(name) + r"(?!\w)", query):
            matches.add(row["market"])
    if len(matches) > 1:
        matches.discard(best["market"])
    if len(matches) != 1:
        return lines + ["Please name one comparison market with a report on this date. No other date was used."]
    market = matches.pop()
    refs = [r for r in rows if r["market"] == market]
    same = [r for r in refs if r.get("variety") == best.get("variety")
            and r.get("grade") == best.get("grade")]
    candidates = same or refs
    prices = {Decimal(str(r["modal_price"])) for r in candidates}
    if len(prices) != 1:
        return lines + [f"{market} has multiple prices. Check the variety and grade on the mandi board."]
    price = prices.pop()
    gap = target - price
    lines.append(f"{market} — {_money(price)}/q. Difference — {_money(abs(gap))}/q.")
    if not same:
        lines.append("Variety or grade differs. The prices may not be directly comparable.")
    quantities = re.findall(r"(?<![\w.,+-])(\d+(?:\.\d+)?)\s*(?:quintals?|qtl[s]?|q)\b", query)
    if len(quantities) != 1 or len(quantities[0]) > 12 or Decimal(quantities[0]) <= 0:
        return lines + ["Include one positive quantity in quintals for a gross revenue comparison."]
    qty = Decimal(quantities[0])
    lines += [
        f"Gross revenue for {qty} q",
        f"• {best['market']} — {_money(target * qty)}",
        f"• {market} — {_money(price * qty)}",
        (f"{_money(abs(gap) * qty)} {'more' if gap > 0 else 'less'} at {best['market']}."
         if gap else "Both prices give the same gross revenue."),
        "Before transport and fees. Actual sale prices may vary.",
    ]
    return lines


def mandi_answer(message: str) -> tuple[str, str] | None:
    query = message.casefold()
    ranking = re.search(r"\b(highest|lowest|maximum|minimum|sabse zyada|sabse kam)\b", query)
    if not ranking and not re.search(r"\b(live|latest|agmarknet|government|govt|today|current|aaj)\b", query):
        return None
    if not re.search(r"\b(prices?|rates?|modal|bhav|daam)\b", query):
        return None
    if re.search(r"\b(forecast|predict|future|tomorrow|historical|imported|synthetic)\b", query):
        return None
    crops = [crop for crop, pattern in (
        ("Tomato", r"\b(tomato|tomatoes|tamatar)\b"),
        ("Onion", r"\b(onions?|pyaz|pyaaz)\b"),
    ) if re.search(pattern, query)]
    if not crops:
        return None

    try:
        board = get_live_mandi_board(state="Karnataka", limit=1000)
    except LiveFeedError:
        return "AGMARKNET unavailable", "No government report available. Refresh Live Mandi Prices and retry."

    cached = bool(board.get("cached")) or board.get("connection_status") == "cached"
    badge = "AGMARKNET · Cached" if cached else "AGMARKNET · Reported"
    lines = ["Karnataka · " + ("Saved reports" if cached else "Latest available reports")]
    for crop in crops:
        rows = [r for r in board["records"]
                if r["commodity"].casefold() == crop.casefold()
                and r.get("report_date") and r.get("modal_price") is not None]
        if not rows:
            lines.append(f"{crop} — no matching Karnataka report available.")
            continue
        latest = max(r["report_date"] for r in rows)
        current = sorted((r for r in rows if r["report_date"] == latest),
                         key=lambda r: (r["market"], r.get("variety", "")))
        lines.append(f"{crop} · {latest} · Modal price (₹/quintal)")
        if ranking:
            direction = "lowest" if ranking[0] in ("minimum", "lowest", "sabse kam") else "highest"
            lines.extend(_comparison(query, current, direction))
            continue
        for row in current[:5]:
            variety = row.get("variety") or "Unspecified variety"
            lines.append(f"• {row['market']} ({variety}) — ₹{float(row['modal_price']):,.2f}/q")
        if len(current) > 5:
            lines.append(f"Showing 5 of {len(current)} reports. See Live Mandi Prices for more.")
    lines.append("Source — AGMARKNET via data.gov.in" + (" (cached)" if cached else ""))
    return badge, "\n".join(lines)
