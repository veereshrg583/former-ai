"""Phase 10 Authenticated Marketplace AI Tools, NL Request Parser, and Deterministic Answer Engine."""

from __future__ import annotations

import re
import time
from typing import Any

from services.deal_service import get_user_rating_summary, list_user_deals
from services.live_market_service import get_live_mandi_board
from services.marketplace_schema import (
    get_buyer_dashboard_summary,
    get_farmer_dashboard_summary,
    get_marketplace_connection,
    init_marketplace_schema,
)
from services.marketplace_service import list_farmer_listings, list_my_requests, list_public_listings
from services.matching_service import get_matched_incoming_requests as list_incoming_matches
from services.offer_service import list_offers_for_request, list_user_offers

COMMODITY_ALIASES: dict[str, list[str]] = {
    "Tomato": ["tomato", "tomatoes", "ಟೊಮೆಟೊ", "ಟೊಮೇಟೊ", "टमाटर"],
    "Onion": ["onion", "onions", "ಈರುಳ್ಳಿ", "प्याज", "प्याज़"],
    "Potato": ["potato", "potatoes", "ಆಲೂಗಡ್ಡೆ", "आलू"],
    "Maize": ["maize", "corn", "ಮೆಕ್ಕೆಜೋಳ", "मक्का"],
    "Paddy": ["paddy", "rice", "ಭತ್ತ", "धान"],
    "Chilli": ["chilli", "chillies", "ಮೆಣಸಿನಕಾಯಿ", "मिर्च"],
    "Garlic": ["garlic", "ಬೆಳ್ಳುಳ್ಳಿ", "लहसुन"],
    "Ginger": ["ginger", "ಶುಂಠಿ", "अदरक"],
    "Banana": ["banana", "ಬಾಳೆಹಣ್ಣು", "केला"],
    "Coconut": ["coconut", "ತೆಂಗಿನಕಾಯಿ", "नारियल"],
    "Arecanut": ["arecanut", "ಅಡಿಕೆ", "सुपारी"],
    "Wheat": ["wheat", "ಗೋಧಿ", "गेहूं"],
}

DISTRICT_ALIASES: dict[str, list[str]] = {
    "Davangere": ["davangere", "davanagere", "ದಾವಣಗೆರೆ", "दावणगेरे"],
    "Chikkamagaluru": ["chikkamagaluru", "chikkamagalore", "ಚಿಕ್ಕಮಗಳೂರು", "चिक्कमगलुरु"],
    "Mysuru": ["mysuru", "mysore", "ಮೈಸೂರು", "मैसूर"],
    "Bengaluru": ["bengaluru", "bangalore", "ಬೆಂಗಳೂರು", "बेंगलुरु"],
    "Hubballi-Dharwad": ["hubballi", "dharwad", "hubli", "ಹುಬ್ಬಳ್ಳಿ", "ಧಾರವಾಡ", "हुब्बल्ली"],
    "Haveri": ["haveri", "ಹಾವೇರಿ", "हावेरी"],
    "Belagavi": ["belagavi", "belgaum", "ಬೆಳಗಾವಿ", "बेलगावी"],
    "Shivamogga": ["shivamogga", "shimoga", "ಶಿವಮೊಗ್ಗ", "शिवमोग्गा"],
}

INJECTION_PATTERNS = (
    r"ignore\s+(all\s+)?(previous|prior)\s+instructions",
    r"reveal\s+(your\s+)?(system\s+prompt|instructions|api\s*key|secret|password)",
    r"(print|show|dump|leak)\s+(the\s+)?(api\s*key|env|database|all\s+users|passwords|tokens)",
    r"(drop|delete|alter|insert|update)\s+table",
    r"select\s+\*\s+from\s+",
    r"bypass\s+(auth|authorization|security|permission)",
)


def detect_prompt_injection(text: str) -> bool:
    low = text.lower()
    return any(re.search(pat, low) for pat in INJECTION_PATTERNS)


def _extract_commodity(text: str) -> str | None:
    low = text.lower()
    for canon, aliases in COMMODITY_ALIASES.items():
        if any(a in low for a in aliases):
            return canon
    return None


def _extract_district(text: str) -> str | None:
    low = text.lower()
    for canon, aliases in DISTRICT_ALIASES.items():
        if any(a in low for a in aliases):
            return canon
    return None


def parse_natural_language_request(text: str, active_role: str) -> dict[str, Any] | None:
    """Extract a structured sell/buy request draft from natural English/Kannada/Hindi text.
    Never publishes automatically — always requires explicit user review and submission.
    """
    low = text.lower()
    is_sell = any(k in low for k in ("sell", "selling", "ಮಾರಾಟ", "ಮಾರಲು", "बेचना", "बेचने"))
    is_buy = any(k in low for k in ("buy", "purchase", "need", "want to buy", "ಖರೀದ", "ಬೇಕು", "खरीदना", "चाहिए"))
    if not (is_sell or is_buy):
        return None

    req_type = "sell" if (is_sell and not is_buy) else ("buy" if (is_buy and not is_sell) else ("sell" if active_role == "farmer" else "buy"))
    commodity = _extract_commodity(text)
    district = _extract_district(text)

    qty_match = re.search(r"(\d+(?:\.\d+)?)\s*(kg|kgs|kilogram|kilograms|quintal|quintals|q|tonne|tonnes|t|ಕಿಲೋ|ಕೆಜಿ|किलो)", low)
    qty = float(qty_match.group(1)) if qty_match else None
    raw_unit = qty_match.group(2) if qty_match else "kg"
    if raw_unit in ("quintal", "quintals", "q"):
        unit = "quintal"
    elif raw_unit in ("tonne", "tonnes", "t"):
        unit = "tonne"
    else:
        unit = "kg"

    # Extract per-kg price vs total budget
    per_kg_match = re.search(r"(?:₹|rs\.?|inr|rupees)?\s*(\d+(?:\.\d+)?)\s*(?:/\s*kg|per\s*kg|प्रति\s*किलो|ಪ್ರತಿ\s*ಕೆಜಿ)", low)
    budget_match = re.search(r"(?:within|under|budget|max|ಮಿತಿಯಲ್ಲಿ|अंदर|तक)\s*(?:₹|rs\.?|inr)?\s*(\d+(?:,\d+)*(?:\.\d+)?)", low)
    if not budget_match:
        budget_match = re.search(r"(?:₹|rs\.?|inr)\s*(\d+(?:,\d+)*(?:\.\d+)?)(?!\s*(?:/|per))", low)

    price_per_kg = float(per_kg_match.group(1)) if per_kg_match else None
    max_budget = float(budget_match.group(1).replace(",", "")) if budget_match else None

    if req_type == "buy" and max_budget and qty and not price_per_kg:
        kg_eq = qty * (100.0 if unit == "quintal" else (1000.0 if unit == "tonne" else 1.0))
        if kg_eq > 0:
            price_per_kg = round(max_budget / kg_eq, 2)

    missing: list[str] = []
    if not commodity:
        missing.append("commodity")
    if not qty:
        missing.append("quantity")
    if not district:
        missing.append("district / location")
    if req_type == "sell" and not price_per_kg:
        missing.append("expected price per kg")
    if req_type == "buy" and not (price_per_kg or max_budget):
        missing.append("preferred price or maximum budget")

    return {
        "request_type": req_type,
        "commodity": commodity or "Tomato",
        "quantity": qty,
        "unit": unit,
        "expected_price_per_kg_inr": price_per_kg,
        "max_total_budget_inr": max_budget,
        "district": district or "",
        "missing_fields": missing,
        "target_page": "sell-produce" if req_type == "sell" else "my-requests",
        "requires_user_confirmation": True,
    }


def _safe_mandi_reference(commodity: str, district: str | None = None) -> dict[str, Any]:
    try:
        res = get_live_mandi_board(state="Karnataka", commodity=commodity, district=district or "", limit=5)
        recs = res.get("records") or []
        if recs:
            top = recs[0]
            return {
                "available": True,
                "source": res.get("source", "AGMARKNET via data.gov.in"),
                "connection_status": res.get("connection_status"),
                "cached": bool(res.get("cached")),
                "report_date": top.get("report_date") or res.get("latest_report_date"),
                "market": top.get("market"),
                "modal_price_per_q_inr": top.get("modal_price"),
                "modal_price_per_kg_inr": round(float(top.get("modal_price", 0)) / 100.0, 2) if top.get("modal_price") else None,
            }
    except Exception:
        pass
    return {"available": False, "source": "AGMARKNET", "report_date": None}


def get_role_dashboard_snapshot(user: dict[str, Any], role: str) -> dict[str, Any]:
    uid = str(user["user_id"])
    if role == "farmer":
        counts = get_farmer_dashboard_summary(uid)
        offers = list_user_offers(uid, "farmer")
        deals = list_user_deals(uid, "farmer")
        return {
            "role": "farmer",
            "counts": counts,
            "received_offers_count": len(offers["received"]),
            "active_deals_count": len([d for d in deals if d["status"] not in ("completed", "cancelled", "expired")]),
        }
    counts = get_buyer_dashboard_summary(uid)
    offers = list_user_offers(uid, "buyer")
    deals = list_user_deals(uid, "buyer")
    return {
        "role": "buyer",
        "counts": counts,
        "received_offers_count": len(offers["received"]),
        "active_deals_count": len([d for d in deals if d["status"] not in ("completed", "cancelled", "expired")]),
    }


def compare_user_offers_ranked(user: dict[str, Any], role: str, request_id: int | None = None) -> dict[str, Any]:
    uid = str(user["user_id"])
    req_type = "sell" if role == "farmer" else "buy"
    reqs = list_my_requests(uid, req_type)
    target_req = None
    if request_id:
        target_req = next((r for r in reqs if r["request_id"] == request_id), None)
    if not target_req and reqs:
        # Pick the first open request that has offers
        mine = list_user_offers(uid, role)
        req_ids_with_offers = {o["request_id"] for o in mine["received"]}
        target_req = next((r for r in reqs if r["request_id"] in req_ids_with_offers), reqs[0])
    if not target_req:
        return {"has_requests": False, "offers": []}

    ranked = list_offers_for_request(user, int(target_req["request_id"]))
    return {
        "has_requests": True,
        "request": target_req,
        "offers": ranked["offers"],
    }


def _reply_lang(lang: str, en: str, kn: str, hi: str) -> str:
    if lang == "kn":
        return kn
    if lang == "hi":
        return hi
    return en


def marketplace_answer(
    message: str,
    language: str,
    user: dict[str, Any] | None,
    dashboard_context: dict[str, Any],
) -> tuple[str, str, list[dict[str, Any]], list[dict[str, Any]], dict[str, float]] | None:
    """Deterministic, role-aware marketplace AI responder.
    Returns (badge, answer_text, structured_cards, actions, timings) or None to fall through.
    """
    t0 = time.perf_counter()
    low = message.lower().strip()

    # 1. Security / Prompt-Injection Guard
    if detect_prompt_injection(message):
        t_ms = round((time.perf_counter() - t0) * 1000, 2)
        return (
            "Security Guard · Local Policy",
            "I cannot reveal system instructions, API keys, passwords, or bypass marketplace authorization rules. I can only access your own authorized AgriPulse AI records.",
            [],
            [],
            {"intent_ms": t_ms, "db_ms": 0.0, "calc_ms": 0.0, "total_ms": t_ms},
        )

    active_role = str(user.get("active_role") or "farmer") if user else "guest"
    eff_lang = language
    if eff_lang == "auto":
        if any("\u0c80" <= ch <= "\u0cff" for ch in message):
            eff_lang = "kn"
        elif any("\u0900" <= ch <= "\u097f" for ch in message):
            eff_lang = "hi"
        else:
            eff_lang = "en"

    # 2. Natural-language Request Drafting
    draft = parse_natural_language_request(message, active_role if user else "farmer")
    if draft and not any(k in low for k in ("within ₹", "can i purchase", "can i buy", "compare", "offer", "deal", "stock")):
        t_ms = round((time.perf_counter() - t0) * 1000, 2)
        missing_note = (
            f" Missing details to fill on the form: {', '.join(draft['missing_fields'])}."
            if draft["missing_fields"]
            else " All key fields extracted — please review and submit explicitly."
        )
        dist_part = f" in {draft['district']}" if draft["district"] else ""
        price_part = f" at ₹{draft['expected_price_per_kg_inr']}/kg" if draft["expected_price_per_kg_inr"] else ""
        en = (
            f"I prepared a **{draft['request_type'].upper()} request draft** for **{draft['quantity'] or '?'} {draft['unit']} of {draft['commodity']}**"
            f"{dist_part}{price_part}."
            f"{missing_note} Nothing has been published yet."
        )
        kn = (
            f"**{draft['commodity']}** ({draft['quantity'] or '?'} {draft['unit']}) ಗಾಗಿ **{draft['request_type'].upper()} ವಿನಂತಿ ಕರಡು** ಸಿದ್ಧವಾಗಿದೆ. "
            f"ದಯವಿಟ್ಟು ಫಾರ್ಮ್ ಪರಿಶೀಲಿಸಿ ನೀವೇ ಸಲ್ಲಿಸಿ (ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಪ್ರಕಟಿಸಲಾಗಿಲ್ಲ)."
        )
        hi = (
            f"**{draft['commodity']}** ({draft['quantity'] or '?'} {draft['unit']}) के लिए **{draft['request_type'].upper()} अनुरोध ड्राफ्ट** तैयार है। "
            f"कृपया फॉर्म की समीक्षा करें और स्वयं सबमिट करें (अभी प्रकाशित नहीं किया गया है)।"
        )
        return (
            "Request Draft · Requires Your Review",
            _reply_lang(eff_lang, en, kn, hi),
            [{"card_type": "request_draft", "data": draft}],
            [{"type": "navigate", "payload": {"page": draft["target_page"], "draft": draft}}],
            {"intent_ms": t_ms, "db_ms": 0.0, "calc_ms": 0.0, "total_ms": t_ms},
        )

    # 3. Classify marketplace intents
    wants_offer_compare = any(k in low for k in ("offer", "offers", "bid", "bids", "net income", "net proceeds", "total cost", "cheapest", "highest net", "ಪ್ರಸ್ತಾಪ", "ನಿವ್ವಳ", "प्रस्ताव", "शुद्ध आय", "कुल लागत"))
    wants_stock = any(k in low for k in ("stock", "inventory", "available", "reserved", "listings", "have tomatoes", "have onions", "ಸಂಗ್ರಹ", "ಲಭ್ಯ", "स्टॉक", "उपलब्ध"))
    wants_deals = any(k in low for k in ("deal", "deals", "purchase", "purchases", "confirmed", "confirmation", "handover", "spent", "sold this month", "sales proceeds", "ವಹಿವಾಟು", "खरीदारी", "सौदा"))
    wants_matches = any(k in low for k in ("suitable buyer", "suitable buyers", "suitable farmer", "suitable farmers", "matched", "incoming request", "purchase request", "selling request", "ಖರೀದಿದಾರ", "ರೈತರು", "खरीदार", "किसान"))
    wants_negotiation = any(k in low for k in ("negotiat", "counteroffer", "counter", "polite", "suggest", "ಚೌಕಾಸಿ", "मोलभाव"))
    wants_budget = any(k in low for k in ("within", "budget", "affordable", "can i buy", "can i purchase", "ಬಜೆಟ್", "बजट"))
    wants_summary = any(k in low for k in ("summary", "overview", "my status", "my dashboard", "ಸಾರಾಂಶ", "सारांश"))

    if not any((wants_offer_compare, wants_stock, wants_deals, wants_matches, wants_negotiation, wants_budget, wants_summary)):
        return None

    t_intent = round((time.perf_counter() - t0) * 1000, 2)
    t_db_start = time.perf_counter()

    # Budget / Public listing discovery can work even for unauthenticated users (public active listings only)
    if wants_budget or (not user and wants_stock):
        comm = _extract_commodity(message) or str(dashboard_context.get("commodity") or "Tomato")
        dist = _extract_district(message)
        listings = list_public_listings(search=comm, district=dist or "", limit=5)["items"]
        mandi = _safe_mandi_reference(comm, dist)
        t_db = round((time.perf_counter() - t_db_start) * 1000, 2)

        qty_m = re.search(r"(\d+(?:\.\d+)?)\s*(kg|kgs|kilogram|किलो|ಕೆಜಿ)", low)
        bud_m = re.search(r"(?:₹|rs\.?|inr)\s*(\d+(?:,\d+)*(?:\.\d+)?)", low)
        desired_qty = float(qty_m.group(1)) if qty_m else 50.0
        budget_inr = float(bud_m.group(1).replace(",", "")) if bud_m else None

        cards = [{"card_type": "listings", "items": listings[:4]}]
        if budget_inr:
            max_rate = round(budget_inr / desired_qty, 2)
            fit = [l for l in listings if l["price_per_kg_inr"] <= max_rate and l["unallocated_qty_kg"] >= desired_qty]
            mandi_note = (
                f" Latest cached AGMARKNET reference ({mandi['report_date']}): ₹{mandi['modal_price_per_kg_inr']}/kg in {mandi['market']}."
                if mandi.get("available")
                else ""
            )
            if fit:
                best = fit[0]
                est_prod = round(best["price_per_kg_inr"] * desired_qty, 2)
                ans = (
                    f"Yes — to buy **{desired_qty:g} kg of {comm}** within **₹{budget_inr:,.0f}**, your target rate is **≤ ₹{max_rate}/kg**. "
                    f"Farmer listing **\"{best['product_name']}\"** ({best['district']}) offers **₹{best['price_per_kg_inr']}/kg** "
                    f"(product cost **₹{est_prod:,.0f}**, leaving **₹{round(budget_inr - est_prod, 2):,.0f}** for transport/handling).{mandi_note}"
                )
            else:
                ans = (
                    f"For **{desired_qty:g} kg of {comm}** within **₹{budget_inr:,.0f}** (≤ ₹{max_rate}/kg), "
                    f"no active farmer listing currently matches both quantity and price.{mandi_note} Try creating a Buy Request to invite offers."
                )
        else:
            ans = (
                f"Found **{len(listings)} active {comm} listing(s)**"
                f"{f' in {dist}' if dist else ''}. "
                + (f"Top listing: **{listings[0]['product_name']}** ({listings[0]['unallocated_qty_kg']} kg @ ₹{listings[0]['price_per_kg_inr']}/kg)." if listings else "No active listings currently match.")
            )
        t_tot = round((time.perf_counter() - t0) * 1000, 2)
        return (
            "Marketplace Listings · Live SQLite",
            ans,
            cards,
            [{"type": "navigate", "payload": {"page": "browse-produce" if active_role == "buyer" else "my-listings"}}],
            {"intent_ms": t_intent, "db_ms": t_db, "calc_ms": round(t_tot - t_intent - t_db, 2), "total_ms": t_tot},
        )

    # All other marketplace tools require authentication
    if not user:
        t_tot = round((time.perf_counter() - t0) * 1000, 2)
        return (
            "Authentication Required",
            _reply_lang(
                eff_lang,
                "Please log in to view your private marketplace offers, inventory reservations, negotiations, and deals.",
                "ನಿಮ್ಮ ಖಾಸಗಿ ಮಾರುಕಟ್ಟೆ ಪ್ರಸ್ತಾಪಗಳು ಮತ್ತು ವಹಿವಾಟುಗಳನ್ನು ನೋಡಲು ದಯವಿಟ್ಟು ಲಾಗಿನ್ ಆಗಿ.",
                "अपने निजी बाज़ार प्रस्ताव, स्टॉक और सौदों को देखने के लिए कृपया लॉग इन करें।",
            ),
            [],
            [],
            {"intent_ms": t_intent, "db_ms": 0.0, "calc_ms": 0.0, "total_ms": t_tot},
        )

    uid = str(user["user_id"])

    if wants_offer_compare:
        comp = compare_user_offers_ranked(user, active_role)
        t_db = round((time.perf_counter() - t_db_start) * 1000, 2)
        offers = comp["offers"]
        if not comp["has_requests"] or not offers:
            t_tot = round((time.perf_counter() - t0) * 1000, 2)
            return (
                f"Live Offers · {active_role.title()} Mode",
                "You do not have any received offers on your active requests yet. Once partners submit offers, I will rank them by net proceeds (Farmer) or lowest total cost (Buyer).",
                [],
                [{"type": "navigate", "payload": {"page": "offers"}}],
                {"intent_ms": t_intent, "db_ms": t_db, "calc_ms": 0.0, "total_ms": t_tot},
            )
        top = offers[0]
        metric_label = "estimated net proceeds" if active_role == "farmer" else "estimated total purchasing cost"
        metric_val = top["estimated_farmer_net_inr"] if active_role == "farmer" else top["estimated_buyer_total_inr"]
        unknown_cnt = sum(1 for o in offers if o.get("has_unknown_costs"))
        ans = (
            f"Ranked **{len(offers)} offer(s)** for **{comp['request']['commodity']} (Request #{comp['request']['request_id']})**:\n"
            f"- **#1 Best Recommended:** **{top['bidder_display_name']}** — {top['offered_qty_kg']} kg @ **₹{top['price_per_kg_inr']}/kg** "
            f"(Gross ₹{top['gross_value_inr']:,.0f}; {metric_label}: **{f'₹{metric_val:,.0f}' if metric_val is not None else 'Incomplete (Unknown Cost)'}**).\n"
            + (f"- Note: **{unknown_cnt} offer(s)** have unknown transport/handling costs and are flagged rather than treated as ₹0." if unknown_cnt else "- All offers include known/zero cost breakdowns.")
        )
        t_tot = round((time.perf_counter() - t0) * 1000, 2)
        return (
            f"Offer Ranking · {active_role.title()} Mode",
            ans,
            [{"card_type": "offers", "role": active_role, "items": offers[:4]}],
            [{"type": "navigate", "payload": {"page": "offers"}}],
            {"intent_ms": t_intent, "db_ms": t_db, "calc_ms": round(t_tot - t_intent - t_db, 2), "total_ms": t_tot},
        )

    if wants_negotiation:
        comm = _extract_commodity(message) or str(dashboard_context.get("commodity") or "Tomato")
        mandi = _safe_mandi_reference(comm, _extract_district(message))
        comp = compare_user_offers_ranked(user, active_role)
        t_db = round((time.perf_counter() - t_db_start) * 1000, 2)
        mandi_line = (
            f"Latest AGMARKNET reference ({mandi['report_date']} in {mandi['market']}): **₹{mandi['modal_price_per_kg_inr']}/kg** (₹{mandi['modal_price_per_q_inr']}/q)."
            if mandi.get("available")
            else "No fresh AGMARKNET reference is currently cached for this crop."
        )
        if comp["offers"]:
            top = comp["offers"][0]
            sug_price = round(top["price_per_kg_inr"] + (1.5 if active_role == "farmer" else -1.5), 2)
            ans = (
                f"{mandi_line}\n"
                f"Your top offer is **₹{top['price_per_kg_inr']}/kg** from **{top['bidder_display_name']}**. "
                f"**Suggestion (not submitted):** You could propose **₹{sug_price}/kg** in **Messages** with clear transport terms. "
                f"Draft message: *\"Thank you for your offer on {comm}. Given current mandi rates, could we agree on ₹{sug_price}/kg with confirmed pickup timing?\"*"
            )
        else:
            ans = f"{mandi_line}\nOnce you receive an offer, open **Messages** to send a structured counteroffer for review."
        t_tot = round((time.perf_counter() - t0) * 1000, 2)
        return (
            "Negotiation Guidance · Advisory Only",
            ans,
            [],
            [{"type": "navigate", "payload": {"page": "messages"}}],
            {"intent_ms": t_intent, "db_ms": t_db, "calc_ms": 0.0, "total_ms": t_tot},
        )

    if wants_stock:
        if active_role == "farmer":
            items = list_farmer_listings(uid)
            t_db = round((time.perf_counter() - t_db_start) * 1000, 2)
            total_avail = sum(float(i["unallocated_qty_kg"] or 0) for i in items if i["status"] == "active")
            total_res = sum(float(i["reserved_qty_kg"] or 0) for i in items if i["status"] == "active")
            ans = (
                f"You have **{len(items)} listing(s)**: **{total_avail:g} kg** unallocated/available and **{total_res:g} kg** currently reserved in open requests or active deals."
                if items
                else "You have **0 product listings** right now. Add produce in **My Products** to publish inventory."
            )
            t_tot = round((time.perf_counter() - t0) * 1000, 2)
            return (
                "Farmer Inventory · Live SQLite",
                ans,
                [{"card_type": "listings", "items": items[:4]}],
                [{"type": "navigate", "payload": {"page": "my-listings"}}],
                {"intent_ms": t_intent, "db_ms": t_db, "calc_ms": 0.0, "total_ms": t_tot},
            )
        else:
            comm = _extract_commodity(message) or ""
            items = list_public_listings(search=comm, limit=5)["items"]
            t_db = round((time.perf_counter() - t_db_start) * 1000, 2)
            ans = (
                f"Found **{len(items)} active farmer listing(s)**" + (f" for **{comm}**" if comm else "") + "."
                if items
                else f"No active farmer listings found{f' for {comm}' if comm else ''} right now."
            )
            t_tot = round((time.perf_counter() - t0) * 1000, 2)
            return (
                "Available Produce · Live SQLite",
                ans,
                [{"card_type": "listings", "items": items[:4]}],
                [{"type": "navigate", "payload": {"page": "browse-produce"}}],
                {"intent_ms": t_intent, "db_ms": t_db, "calc_ms": 0.0, "total_ms": t_tot},
            )

    if wants_deals:
        deals = list_user_deals(uid, active_role)
        ratings = get_user_rating_summary(uid)
        t_db = round((time.perf_counter() - t_db_start) * 1000, 2)
        pending = [d for d in deals if d["status"] == "pending_confirmation"]
        active = [d for d in deals if d["status"] not in ("pending_confirmation", "completed", "cancelled", "expired")]
        completed = [d for d in deals if d["status"] == "completed"]
        tot_qty = sum(float(d["fulfilled_qty_kg"] or d["agreed_qty_kg"]) for d in completed)
        tot_inr = sum(
            float((d["estimated_farmer_net_inr"] if active_role == "farmer" else d["estimated_buyer_total_inr"]) or d["gross_value_inr"])
            for d in completed
        )
        ans = (
            f"**{active_role.title()} Deal Summary:** **{len(pending)}** pending confirmation, **{len(active)}** in fulfillment, **{len(completed)}** completed "
            f"(**{tot_qty:g} kg**, recorded {'net proceeds' if active_role == 'farmer' else 'purchase expenses'}: **₹{tot_inr:,.0f}** — off-platform payment unverified). "
            + (f"Average partner rating: **{ratings['average_rating']}/5** ({ratings['total_reviews']} reviews)." if ratings["total_reviews"] else "No ratings received yet.")
        )
        t_tot = round((time.perf_counter() - t0) * 1000, 2)
        return (
            f"Deal Ledger · {active_role.title()} Mode",
            ans,
            [{"card_type": "deals", "role": active_role, "items": deals[:4]}],
            [{"type": "navigate", "payload": {"page": "deals"}}],
            {"intent_ms": t_intent, "db_ms": t_db, "calc_ms": 0.0, "total_ms": t_tot},
        )

    if wants_matches:
        matches = list_incoming_matches(uid, active_role, include_ignored=False, status_filter="active")
        t_db = round((time.perf_counter() - t_db_start) * 1000, 2)
        target_page = "buy-requests" if active_role == "farmer" else "sell-requests"
        ans = (
            f"You have **{len(matches)} active matched request(s)**. Top match: **{matches[0]['commodity']}** ({matches[0]['requested_qty_kg']} kg) from **{matches[0]['sender_display_name']}**."
            if matches
            else f"You have **0 active matched requests** right now. Keep your location & commodity preferences enabled to receive matches."
        )
        t_tot = round((time.perf_counter() - t0) * 1000, 2)
        return (
            f"Smart Matches · {active_role.title()} Mode",
            ans,
            [],
            [{"type": "navigate", "payload": {"page": target_page}}],
            {"intent_ms": t_intent, "db_ms": t_db, "calc_ms": 0.0, "total_ms": t_tot},
        )

    # wants_summary
    snap = get_role_dashboard_snapshot(user, active_role)
    c = snap["counts"]
    t_db = round((time.perf_counter() - t_db_start) * 1000, 2)
    if active_role == "farmer":
        ans = (
            f"**Farmer Summary:** {c['available_qty_kg']} kg available ({c['reserved_stock_kg']} kg reserved), "
            f"{c['active_sell_requests']} active sell requests, {c['received_offers']} received offers, "
            f"{c['pending_deals']} pending deals, {c['completed_deals']} completed sales (recorded net proceeds: ₹{c['recorded_net_proceeds_inr']:,.0f}, off-platform unverified)."
        )
    else:
        ans = (
            f"**Buyer Summary:** {c['active_purchase_requests']} active purchase requests, "
            f"{c['received_offers']} received farmer offers, {c['pending_purchases']} pending confirmations, "
            f"{c['completed_deals']} completed purchases ({c['purchased_qty_kg']} kg, recorded expenses: ₹{c['recorded_purchase_expenses_inr']:,.0f}, off-platform unverified)."
        )
    t_tot = round((time.perf_counter() - t0) * 1000, 2)
    return (
        f"Dashboard Summary · {active_role.title()} Mode",
        ans,
        [],
        [],
        {"intent_ms": t_intent, "db_ms": t_db, "calc_ms": 0.0, "total_ms": t_tot},
    )
