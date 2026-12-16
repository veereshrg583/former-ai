"""Unified AgriPulse AI FastAPI Backend (ML + AGMARKNET + Datasets + Volatility + Supply-Demand + Gemini + RAG) on port 8000."""

import csv
from pathlib import Path
from typing import Any
from dotenv import load_dotenv
from fastapi import Depends, HTTPException, Request, Response
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field

_BACKEND_DIR = Path(__file__).resolve().parent
load_dotenv(_BACKEND_DIR / ".env")
load_dotenv(_BACKEND_DIR.parent / ".env")

from mandi_api import app  # noqa: E402  (includes api.py routes, CORS, and /market-prices)
from ai.routes import router as ai_router  # noqa: E402
from marketplace_routes import router as marketplace_router  # noqa: E402
from notification_routes import router as notification_router  # noqa: E402
from offer_routes import router as offer_router  # noqa: E402
from chat_routes import router as chat_router  # noqa: E402
from deal_routes import router as deal_router  # noqa: E402
from admin_routes import router as admin_router  # noqa: E402
from services.auth_service import (  # noqa: E402
    SESSION_COOKIE_NAME,
    AuthError,
    confirm_password_recovery,
    get_session_user,
    login_user,
    logout_session,
    register_user,
    save_onboarding_profile,
    switch_user_role,
    update_user_profile,
)
from services.marketplace_schema import (  # noqa: E402
    get_buyer_dashboard_summary,
    get_farmer_dashboard_summary,
    init_marketplace_schema,
)
from services.dataset_service import (  # noqa: E402
    clean_and_impute_series,
    delete_dataset,
    export_dataset_csv,
    get_dataset_records,
    get_synthetic_records,
    ingest_csv_text,
    list_datasets,
)
from services.forecasting_service import (  # noqa: E402
    evaluate_final_14_day_holdout,
    generate_forecast,
)
from services.live_market_service import (  # noqa: E402
    LiveFeedError,
    get_live_mandi_board,
)
from services.market_history import get_snapshot_history  # noqa: E402
from services.multimodel_forecast_service import run_multimodel_forecast  # noqa: E402
from services.redistribution_optimizer import optimize_redistribution  # noqa: E402
from services.weather_service import analyze_weather_impact  # noqa: E402
from services.scenario_persistence_service import (  # noqa: E402
    delete_scenario,
    list_scenarios,
    save_scenario,
)
from services.supply_demand_service import (  # noqa: E402
    analyze_market_balance,
    load_market_config,
    plan_redistribution,
)
from services.volatility_service import (  # noqa: E402
    compute_volatility,
    forecast_imported_dataset,
    get_model_comparison,
)

DATA_CSV = Path(__file__).resolve().parent / "ML_MODULE" / "datasets" / "processed" / "clean.csv"
init_marketplace_schema()

_DATASET_TOTAL_ROWS: int | None = None


def _get_dataset_total_rows() -> int:
    global _DATASET_TOTAL_ROWS
    if _DATASET_TOTAL_ROWS is not None:
        return _DATASET_TOTAL_ROWS
    if not DATA_CSV.exists():
        _DATASET_TOTAL_ROWS = 0
        return 0
    with DATA_CSV.open(newline="", encoding="utf-8") as f:
        _DATASET_TOTAL_ROWS = sum(1 for _ in csv.DictReader(f))
    return _DATASET_TOTAL_ROWS


@app.get("/historical")
def historical(
    commodity: str = "Onion",
    market: str = "Davangere",
    days: int = 14,
    dataset_id: str = "bundled",
):
    """Return actual historical price observations from clean.csv or an imported SQLite dataset."""
    if days < 1 or days > 120:
        raise HTTPException(422, "Choose 1 to 120 days")

    if dataset_id == "synthetic":
        recs, meta = get_synthetic_records(commodity=commodity, market=market, impute=True)
        if not recs:
            raise HTTPException(422, f"No synthetic records for {commodity} in {market}")
        sliced = recs[-days:]
        return {
            "commodity": commodity,
            "market": market,
            "dataset_id": "synthetic",
            "seed": meta.get("seed", 42),
            "unit": "INR/quintal",
            "dataset_total_records": meta.get("total_rows", len(recs)),
            "pair_total_records": len(recs),
            "as_of": sliced[-1]["date"],
            "records": [
                {
                    "date": r["date"],
                    "modal_price": r["modal_price_inr_per_q"],
                    "arrival_quantity_q": r["arrivals_q"],
                    "price_imputed": r.get("price_imputed", False),
                    "arrivals_imputed": r.get("arrivals_imputed", False),
                }
                for r in sliced
            ],
        }

    if dataset_id != "bundled":
        recs = get_dataset_records(dataset_id, commodity=commodity, market=market)
        if not recs:
            raise HTTPException(422, f"No records for {commodity} in {market} in dataset {dataset_id}")
        sliced = recs[-days:]
        return {
            "commodity": commodity,
            "market": market,
            "dataset_id": dataset_id,
            "unit": "INR/quintal",
            "dataset_total_records": len(get_dataset_records(dataset_id)),
            "pair_total_records": len(recs),
            "as_of": sliced[-1]["date"],
            "records": [
                {
                    "date": r["date"],
                    "modal_price": r["modal_price_inr_per_q"],
                    "arrival_quantity_q": r["arrivals_q"],
                }
                for r in sliced
            ],
        }

    if commodity not in ("Tomato", "Onion"):
        raise HTTPException(422, "Choose Tomato or Onion")
    if not DATA_CSV.exists():
        raise HTTPException(500, "Historical dataset not found")

    rows = []
    with DATA_CSV.open(newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r.get("Commodity") == commodity and r.get("Market") == market:
                arr_raw = (r.get("Arrival_Quantity") or "").strip()
                rows.append(
                    {
                        "date": r["Date"],
                        "modal_price": float(r["Modal_Price"]),
                        "arrival_quantity_q": float(arr_raw) if arr_raw else None,
                    }
                )
    if not rows:
        raise HTTPException(422, f"No historical records for {commodity} in {market}")
    rows.sort(key=lambda x: x["date"])
    sliced = rows[-days:]
    return {
        "commodity": commodity,
        "market": market,
        "dataset_id": "bundled",
        "unit": "INR/quintal",
        "dataset_total_records": _get_dataset_total_rows(),
        "pair_total_records": len(rows),
        "as_of": sliced[-1]["date"],
        "records": sliced,
    }


class DatasetImportRequest(BaseModel):
    file_name: str = Field(..., min_length=1, max_length=200)
    csv_text: str = Field(..., min_length=1, max_length=6_000_000)
    price_unit: str = Field(default="quintal")
    arrival_unit: str = Field(default="quintal")
    column_mapping: dict[str, str] | None = None


def get_optional_user(request: Request) -> dict[str, Any] | None:
    return get_session_user(request.cookies.get(SESSION_COOKIE_NAME))


def require_auth_user(request: Request) -> dict[str, Any]:
    user = get_optional_user(request)
    if not user:
        raise HTTPException(401, "Authentication required. Please log in.")
    return user


def require_role(required_role: str):
    """FastAPI dependency enforcing that the authenticated user holds and/or activates the required role."""
    def _dep(user: dict[str, Any] = Depends(require_auth_user)) -> dict[str, Any]:
        if required_role not in user.get("roles", []):
            raise HTTPException(
                403,
                f"This endpoint requires the '{required_role}' role.",
            )
        if user.get("active_role") != required_role:
            raise HTTPException(
                403,
                f"Switch active role to '{required_role}' to access this resource.",
            )
        return user
    return _dep


class RegisterRequest(BaseModel):
    full_name: str
    username: str
    password: str
    roles: list[str] = Field(default_factory=lambda: ["farmer"])
    active_role: str | None = None


class LoginRequest(BaseModel):
    username: str
    password: str
    remember_me: bool = False
    desired_role: str | None = None


class SwitchRoleRequest(BaseModel):
    active_role: str


class FarmerProfilePayload(BaseModel):
    farm_name: str = ""
    district: str = ""
    taluk_or_village: str = ""
    primary_crops: list[str] = Field(default_factory=list)
    typical_quantity_quintals: float | None = None
    storage_available: bool = False
    preferred_mandi: str = "Davangere"
    phone_contact: str = ""


class BuyerProfilePayload(BaseModel):
    business_name: str = ""
    buyer_type: str = "wholesaler"
    district: str = ""
    service_radius_km: float = 50.0
    preferred_commodities: list[str] = Field(default_factory=list)
    typical_order_quintals: float | None = None
    delivery_preference: str = "pickup_or_delivery"
    phone_contact: str = ""


class OnboardingRequest(BaseModel):
    roles: list[str] | None = None
    active_role: str | None = None
    farmer_profile: FarmerProfilePayload | None = None
    buyer_profile: BuyerProfilePayload | None = None
    onboarding_completed: bool = True


class ResetPasswordRequest(BaseModel):
    username: str
    recovery_code: str
    new_password: str


class ProfileUpdateRequest(BaseModel):
    full_name: str | None = None
    preferred_language: str | None = None
    preferred_commodity: str | None = None
    preferred_market: str | None = None
    roles: list[str] | None = None
    active_role: str | None = None
    farmer_profile: FarmerProfilePayload | None = None
    buyer_profile: BuyerProfilePayload | None = None


@app.post("/api/auth/register")
def api_auth_register(req: RegisterRequest, response: Response) -> dict[str, Any]:
    try:
        user, token, max_age, recovery_code = register_user(
            full_name=req.full_name,
            username=req.username,
            password=req.password,
            roles=req.roles,
            active_role=req.active_role,
        )
        response.set_cookie(
            key=SESSION_COOKIE_NAME,
            value=token,
            max_age=max_age,
            httponly=True,
            samesite="lax",
            path="/",
        )
        return {"authenticated": True, "user": user, "recovery_code": recovery_code}
    except AuthError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@app.post("/api/auth/login")
def api_auth_login(req: LoginRequest, request: Request, response: Response) -> dict[str, Any]:
    client_ip = request.client.host if request.client else "local"
    try:
        user, token, max_age = login_user(
            username=req.username,
            password=req.password,
            remember_me=req.remember_me,
            client_ip=client_ip,
            desired_role=req.desired_role,
        )
        response.set_cookie(
            key=SESSION_COOKIE_NAME,
            value=token,
            max_age=max_age,
            httponly=True,
            samesite="lax",
            path="/",
        )
        return {"authenticated": True, "user": user}
    except AuthError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@app.post("/api/auth/switch-role")
def api_auth_switch_role(
    req: SwitchRoleRequest,
    user: dict[str, Any] = Depends(require_auth_user),
) -> dict[str, Any]:
    try:
        updated = switch_user_role(user_id=user["user_id"], active_role=req.active_role)
        return {"user": updated}
    except AuthError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@app.post("/api/auth/onboarding")
def api_auth_onboarding(
    req: OnboardingRequest,
    user: dict[str, Any] = Depends(require_auth_user),
) -> dict[str, Any]:
    try:
        updated = save_onboarding_profile(
            user_id=user["user_id"],
            roles=req.roles,
            active_role=req.active_role,
            farmer_profile=req.farmer_profile.model_dump() if req.farmer_profile else None,
            buyer_profile=req.buyer_profile.model_dump() if req.buyer_profile else None,
            onboarding_completed=req.onboarding_completed,
        )
        return {"user": updated}
    except AuthError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@app.post("/api/auth/logout")
def api_auth_logout(request: Request, response: Response) -> dict[str, Any]:
    logout_session(request.cookies.get(SESSION_COOKIE_NAME))
    response.delete_cookie(key=SESSION_COOKIE_NAME, path="/")
    return {"authenticated": False, "logged_out": True}


@app.get("/api/auth/session")
def api_auth_session(user: dict[str, Any] | None = Depends(get_optional_user)) -> dict[str, Any]:
    return {"authenticated": user is not None, "user": user}


@app.post("/api/auth/reset-password")
def api_auth_reset_password(req: ResetPasswordRequest) -> dict[str, Any]:
    try:
        return confirm_password_recovery(req.username, req.recovery_code, req.new_password)
    except AuthError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@app.get("/api/auth/profile")
def api_auth_get_profile(user: dict[str, Any] = Depends(require_auth_user)) -> dict[str, Any]:
    return {"user": user}


@app.put("/api/auth/profile")
def api_auth_update_profile(
    req: ProfileUpdateRequest,
    user: dict[str, Any] = Depends(require_auth_user),
) -> dict[str, Any]:
    try:
        updated = update_user_profile(
            user_id=user["user_id"],
            full_name=req.full_name,
            preferred_market=req.preferred_market,
            preferred_language=req.preferred_language,
            preferred_commodity=req.preferred_commodity,
            roles=req.roles,
            active_role=req.active_role,
            farmer_profile=req.farmer_profile.model_dump() if req.farmer_profile else None,
            buyer_profile=req.buyer_profile.model_dump() if req.buyer_profile else None,
        )
        return {"user": updated}
    except AuthError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@app.get("/api/marketplace/farmer/summary")
def api_farmer_dashboard_summary(
    user: dict[str, Any] = Depends(require_role("farmer")),
) -> dict[str, Any]:
    counts = get_farmer_dashboard_summary(user["user_id"])
    return {
        "user_id": user["user_id"],
        "active_role": user["active_role"],
        "counts": counts,
        "matching_engine_active": False,
        "phase": "phase_2_foundation",
    }


@app.get("/api/marketplace/buyer/summary")
def api_buyer_dashboard_summary(
    user: dict[str, Any] = Depends(require_role("buyer")),
) -> dict[str, Any]:
    counts = get_buyer_dashboard_summary(user["user_id"])
    return {
        "user_id": user["user_id"],
        "active_role": user["active_role"],
        "counts": counts,
        "matching_engine_active": False,
        "phase": "phase_3_foundation",
    }


@app.post("/api/datasets/import")
def api_import_dataset(
    req: DatasetImportRequest,
    user: dict[str, Any] = Depends(require_auth_user),
) -> dict[str, Any]:
    try:
        return ingest_csv_text(
            csv_text=req.csv_text,
            file_name=req.file_name,
            price_unit=req.price_unit,
            arrival_unit=req.arrival_unit,
            column_mapping=req.column_mapping,
            owner_user_id=user["user_id"],
        )
    except ValueError as e:
        raise HTTPException(422, str(e)) from None


@app.get("/api/datasets")
def api_list_datasets(user: dict[str, Any] | None = Depends(get_optional_user)) -> dict[str, Any]:
    _, syn_meta = get_synthetic_records(impute=True)
    return {
        "bundled": {
            "dataset_id": "bundled",
            "name": "Karnataka 2023-2024 Historical Dataset (clean.csv)",
            "total_rows": _get_dataset_total_rows(),
            "markets": ["Davangere", "Chikkamagalore", "Mysore (Bandipalya)"],
            "commodities": ["Tomato", "Onion"],
            "earliest_date": "2023-01-01",
            "latest_date": "2024-12-31",
        },
        "synthetic": {
            "dataset_id": "synthetic",
            "name": f"Reproducible Synthetic Dataset (Seed {syn_meta.get('seed', 42)})",
            **syn_meta,
        },
        "imported": list_datasets(owner_user_id=user["user_id"]) if user else [],
    }


@app.post("/api/synthetic/generate")
def api_generate_synthetic(seed: int = 42) -> dict[str, Any]:
    recs, meta = get_synthetic_records(seed=seed, impute=True)
    return {"dataset_id": "synthetic", "records_after_imputation": len(recs), "metadata": meta}


@app.get("/api/config/markets")
def api_market_config() -> dict[str, Any]:
    return load_market_config()


@app.get("/api/forecast")
def api_forecast(
    commodity: str = "Onion",
    market: str = "Davangere",
    days: int = 7,
    model: str = "SeasonalMA",
    dataset_id: str = "bundled",
    arrival_change_pct: float = 0.0,
) -> dict[str, Any]:
    try:
        return generate_forecast(
            dataset_id=dataset_id,
            commodity=commodity,
            market=market,
            days=days,
            model=model,
            arrival_change_pct=arrival_change_pct,
        )
    except ValueError as e:
        raise HTTPException(422, str(e)) from None


@app.get("/api/evaluation/holdout")
def api_holdout_evaluation(dataset_id: str = "synthetic") -> dict[str, Any]:
    return {
        "dataset_id": dataset_id,
        "evaluation_method": "Final 14-Calendar-Day Holdout",
        "rows": evaluate_final_14_day_holdout(dataset_id=dataset_id),
    }


@app.get("/api/datasets/{dataset_id}/records")
def api_get_dataset_records(
    dataset_id: str,
    commodity: str | None = None,
    market: str | None = None,
    user: dict[str, Any] = Depends(require_auth_user),
) -> dict[str, Any]:
    recs = get_dataset_records(dataset_id, commodity=commodity, market=market, owner_user_id=user["user_id"])
    if not recs:
        raise HTTPException(404, "Dataset or matching records not found")
    return {"dataset_id": dataset_id, "count": len(recs), "records": recs}


@app.get("/api/datasets/{dataset_id}/export")
def api_export_dataset(
    dataset_id: str,
    user: dict[str, Any] = Depends(require_auth_user),
) -> PlainTextResponse:
    try:
        content = export_dataset_csv(dataset_id, owner_user_id=user["user_id"])
    except ValueError as e:
        raise HTTPException(404, str(e)) from None
    return PlainTextResponse(
        content,
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{dataset_id}_cleaned.csv"'},
    )


@app.delete("/api/datasets/{dataset_id}")
def api_delete_dataset(
    dataset_id: str,
    user: dict[str, Any] = Depends(require_auth_user),
) -> dict[str, Any]:
    if not delete_dataset(dataset_id, owner_user_id=user["user_id"]):
        raise HTTPException(404, "Dataset not found")
    return {"deleted": True, "dataset_id": dataset_id}


@app.post("/api/datasets/{dataset_id}/forecast")
def api_forecast_imported(
    dataset_id: str,
    commodity: str,
    market: str,
    days: int = 7,
    model: str = "MA7",
    user: dict[str, Any] = Depends(require_auth_user),
) -> dict[str, Any]:
    if not get_dataset_records(dataset_id, owner_user_id=user["user_id"]):
        raise HTTPException(404, "Dataset not found")
    try:
        return forecast_imported_dataset(dataset_id, commodity, market, days, model)
    except ValueError as e:
        raise HTTPException(422, str(e)) from None


@app.get("/volatility")
def api_volatility(
    commodity: str = "Onion",
    market: str = "Davangere",
    window: int = 7,
    dataset_id: str = "bundled",
) -> dict[str, Any]:
    if window < 2 or window > 30:
        raise HTTPException(422, "Window must be between 2 and 30 days")
    try:
        return compute_volatility(commodity, market, window=window, dataset_id=dataset_id)
    except ValueError as e:
        raise HTTPException(422, str(e)) from None


@app.get("/model-comparison")
def api_model_comparison() -> dict[str, Any]:
    return {"rows": get_model_comparison()}


class MarketBalanceInput(BaseModel):
    market: str
    arrivals_q: float = Field(ge=0, le=1e9)
    demand_q: float = Field(ge=0, le=1e9)
    free_storage_q: float = Field(ge=0, le=1e9)
    occupied_storage_q: float | None = Field(default=None, ge=0, le=1e9)
    total_storage_q: float | None = Field(default=None, ge=0, le=1e9)
    opening_stock_q: float = Field(default=0.0, ge=0, le=1e9)
    target_closing_stock_q: float = Field(default=0.0, ge=0, le=1e9)


class SupplyDemandAnalyzeRequest(BaseModel):
    use_advanced_stock: bool = False
    shortage_alert_pct: float = Field(default=10.0, ge=0, le=100)
    acute_shortage_ratio: float | None = Field(default=None, ge=0, le=10)
    excess_supply_ratio: float | None = Field(default=None, ge=0, le=10)
    high_utilization_pct: float | None = Field(default=None, ge=0, le=100)
    markets: list[MarketBalanceInput]


@app.post("/api/supply-demand/analyze")
def api_analyze_supply_demand(req: SupplyDemandAnalyzeRequest) -> dict[str, Any]:
    try:
        results = [
            analyze_market_balance(
                market=m.market,
                arrivals_q=m.arrivals_q,
                demand_q=m.demand_q,
                free_storage_q=m.free_storage_q,
                opening_stock_q=m.opening_stock_q,
                target_closing_stock_q=m.target_closing_stock_q,
                use_advanced_stock=req.use_advanced_stock,
                shortage_alert_pct=req.shortage_alert_pct,
                occupied_storage_q=m.occupied_storage_q,
                total_storage_q=m.total_storage_q,
                acute_shortage_ratio=req.acute_shortage_ratio,
                excess_supply_ratio=req.excess_supply_ratio,
                high_utilization_pct=req.high_utilization_pct,
            )
            for m in req.markets
        ]
        return {"use_advanced_stock": req.use_advanced_stock, "results": results}
    except ValueError as e:
        raise HTTPException(422, str(e)) from None


class SaveScenarioRequest(BaseModel):
    scenario_id: str | None = None
    name: str = Field(..., min_length=1, max_length=120)
    dataset_id: str
    dataset_version: str = "1.0"
    seed: int = 42
    commodity: str
    market: str
    forecast_model: str
    forecast_date: str
    arrival_change_pct: float
    demand_change_pct: float
    storage_settings: dict[str, Any] = Field(default_factory=dict)
    transport_settings: dict[str, Any] = Field(default_factory=dict)
    original_values: dict[str, Any] = Field(default_factory=dict)
    simulated_outputs: dict[str, Any] = Field(default_factory=dict)


@app.post("/api/scenarios/save")
def api_save_scenario(
    req: SaveScenarioRequest,
    user: dict[str, Any] = Depends(require_auth_user),
) -> dict[str, Any]:
    return save_scenario(req.model_dump(), owner_user_id=user["user_id"])


@app.get("/api/scenarios")
def api_list_scenarios(user: dict[str, Any] = Depends(require_auth_user)) -> dict[str, Any]:
    return {"scenarios": list_scenarios(owner_user_id=user["user_id"])}


@app.delete("/api/scenarios/{scenario_id}")
def api_delete_scenario(
    scenario_id: str,
    user: dict[str, Any] = Depends(require_auth_user),
) -> dict[str, Any]:
    if not delete_scenario(scenario_id, owner_user_id=user["user_id"]):
        raise HTTPException(404, "Scenario not found")
    return {"deleted": True, "scenario_id": scenario_id}


@app.get("/api/markets/live")
def api_live_markets(
    state: str = "Karnataka",
    district: str | None = None,
    market: str | None = None,
    commodity: str | None = None,
    report_date: str | None = None,
    limit: int = 100,
    offset: int = 0,
    force_refresh: bool = False,
    mode: str = "live",
) -> dict[str, Any]:
    if limit < 1 or limit > 500:
        raise HTTPException(422, "limit must be between 1 and 500")
    if offset < 0:
        raise HTTPException(422, "offset must be >= 0")
    try:
        return get_live_mandi_board(
            state=state,
            district=district,
            market=market,
            commodity=commodity,
            report_date=report_date,
            limit=limit,
            offset=offset,
            force_refresh=force_refresh,
            mode=mode,
        )
    except LiveFeedError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@app.get("/api/markets/live/history")
def api_live_market_history(
    commodity: str,
    market: str,
    variety: str = "Standard",
    grade: str = "FAQ",
    state: str = "Karnataka",
) -> dict[str, Any]:
    rows = get_snapshot_history(
        commodity=commodity,
        market=market,
        variety=variety,
        grade=grade,
        state=state,
    )
    return {"commodity": commodity, "market": market, "records": rows}


class RedistributionRequest(BaseModel):
    markets: list[MarketBalanceInput]
    distances_km: dict[str, dict[str, float]] = Field(default_factory=dict)
    rate_per_tonne_km: float = Field(default=4.0, ge=0)
    max_budget_rs: float | None = Field(default=None, ge=0)


@app.post("/api/redistribution/plan")
def api_plan_redistribution(req: RedistributionRequest) -> dict[str, Any]:
    balances = [
        analyze_market_balance(
            market=m.market,
            arrivals_q=m.arrivals_q,
            demand_q=m.demand_q,
            free_storage_q=m.free_storage_q,
            opening_stock_q=m.opening_stock_q,
            target_closing_stock_q=m.target_closing_stock_q,
        )
        for m in req.markets
    ]
    return plan_redistribution(
        balances=balances,
        distances_km=req.distances_km,
        rate_per_tonne_km=req.rate_per_tonne_km,
        max_budget_rs=req.max_budget_rs,
    )


@app.get("/api/weather/impact")
def api_weather_impact(
    commodity: str = "Tomato",
    market: str = "Davangere",
    scenario: str = "heavy_rain",
) -> dict[str, Any]:
    try:
        return analyze_weather_impact(commodity=commodity, market=market, scenario=scenario)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None


@app.get("/api/forecast/multimodel")
def api_multimodel_forecast(
    commodity: str = "Tomato",
    market: str = "Davangere",
    horizon: int = 7,
) -> dict[str, Any]:
    if horizon not in (3, 5, 7, 10, 14):
        raise HTTPException(422, "Horizon must be 3, 5, 7, 10, or 14 days.")
    try:
        return run_multimodel_forecast(commodity=commodity, market=market, horizon=horizon)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None


class RedistributionOptimizeRequest(BaseModel):
    commodity: str = "Tomato"
    source_market: str = "Davangere"
    available_quantity_q: float = Field(default=20.0, gt=0)
    transport_budget_inr: float = Field(default=3000.0, ge=0)


@app.post("/api/redistribution/optimize")
def api_optimize_redistribution(req: RedistributionOptimizeRequest) -> dict[str, Any]:
    try:
        return optimize_redistribution(
            commodity=req.commodity,
            source_market=req.source_market,
            available_quantity_q=req.available_quantity_q,
            transport_budget_inr=req.transport_budget_inr,
        )
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None


app.include_router(ai_router)
app.include_router(marketplace_router)
app.include_router(notification_router)
app.include_router(offer_router)
app.include_router(chat_router)
app.include_router(deal_router)
app.include_router(admin_router)
app.title = "AgriPulse AI Unified Backend (ML + AGMARKNET + Datasets + Supply-Demand + Gemini + RAG)"


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(self), geolocation=(self)")
    return response
