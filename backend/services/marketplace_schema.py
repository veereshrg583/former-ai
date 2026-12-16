"""Marketplace v2 SQLite Schema Initialization (Phase 1 Foundation).

Defines the normalized relational schema in `backend/data/agripulse_marketplace.db`
for future Phases 2-12 without fabricating marketplace listings, offers, or deals.
"""

from __future__ import annotations

import os
import sqlite3
from pathlib import Path
from typing import Any

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
DEFAULT_MARKETPLACE_DB_PATH = DATA_DIR / "agripulse_marketplace.db"

MARKETPLACE_TABLES: tuple[str, ...] = (
    "product_listings",
    "trade_requests",
    "match_records",
    "trade_offers",
    "notifications",
    "conversations",
    "messages",
    "deals",
    "ratings",
    "reports_disputes",
)


def get_marketplace_db_path() -> Path:
    """Return the configured SQLite database path for marketplace tables."""
    override = os.getenv("AGRIPULSE_MARKETPLACE_DB_PATH", "").strip()
    if override:
        return Path(override)
    return DEFAULT_MARKETPLACE_DB_PATH


def get_marketplace_connection() -> sqlite3.Connection:
    """Open a SQLite connection to the marketplace database with foreign keys enabled."""
    db_path = get_marketplace_db_path()
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path), timeout=30.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    return conn


def init_marketplace_schema() -> dict[str, object]:
    """Create all Phase 2-12 marketplace tables and indexes if they do not exist."""
    conn = get_marketplace_connection()
    try:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS product_listings (
                listing_id INTEGER PRIMARY KEY AUTOINCREMENT,
                farmer_user_id INTEGER NOT NULL,
                commodity TEXT NOT NULL,
                variety TEXT,
                quantity_quintals REAL NOT NULL CHECK (quantity_quintals > 0),
                asking_price_per_quintal REAL NOT NULL CHECK (asking_price_per_quintal > 0),
                harvest_date TEXT,
                quality_grade TEXT,
                district TEXT NOT NULL,
                taluk_or_village TEXT,
                latitude REAL,
                longitude REAL,
                status TEXT NOT NULL DEFAULT 'active',
                notes TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_product_listings_farmer
                ON product_listings (farmer_user_id, status);
            CREATE INDEX IF NOT EXISTS idx_product_listings_commodity_district
                ON product_listings (commodity, district, status);

            CREATE TABLE IF NOT EXISTS trade_requests (
                request_id INTEGER PRIMARY KEY AUTOINCREMENT,
                creator_user_id INTEGER NOT NULL,
                creator_role TEXT NOT NULL CHECK (creator_role IN ('farmer', 'buyer')),
                request_type TEXT NOT NULL CHECK (request_type IN ('sell', 'buy')),
                commodity TEXT NOT NULL,
                variety TEXT,
                quantity_quintals REAL NOT NULL CHECK (quantity_quintals > 0),
                target_price_per_quintal REAL,
                max_transport_distance_km REAL,
                preferred_delivery_mode TEXT,
                district TEXT NOT NULL,
                location_label TEXT,
                latitude REAL,
                longitude REAL,
                expires_at TEXT,
                status TEXT NOT NULL DEFAULT 'open',
                notes TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_trade_requests_creator
                ON trade_requests (creator_user_id, status);
            CREATE INDEX IF NOT EXISTS idx_trade_requests_lookup
                ON trade_requests (request_type, commodity, district, status);

            CREATE TABLE IF NOT EXISTS match_records (
                match_id INTEGER PRIMARY KEY AUTOINCREMENT,
                request_id INTEGER NOT NULL,
                matched_user_id INTEGER NOT NULL,
                matched_role TEXT NOT NULL CHECK (matched_role IN ('farmer', 'buyer')),
                distance_km REAL,
                match_score REAL,
                status TEXT NOT NULL DEFAULT 'notified',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                FOREIGN KEY (request_id) REFERENCES trade_requests (request_id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_match_records_request
                ON match_records (request_id, status);
            CREATE INDEX IF NOT EXISTS idx_match_records_user
                ON match_records (matched_user_id, status);

            CREATE TABLE IF NOT EXISTS trade_offers (
                offer_id INTEGER PRIMARY KEY AUTOINCREMENT,
                request_id INTEGER NOT NULL,
                bidder_user_id INTEGER NOT NULL,
                bidder_role TEXT NOT NULL CHECK (bidder_role IN ('farmer', 'buyer')),
                offered_price_per_quintal REAL NOT NULL CHECK (offered_price_per_quintal > 0),
                quantity_quintals REAL NOT NULL CHECK (quantity_quintals > 0),
                transport_cost_estimate REAL NOT NULL DEFAULT 0.0,
                pickup_or_delivery_window TEXT,
                status TEXT NOT NULL DEFAULT 'pending',
                message TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                FOREIGN KEY (request_id) REFERENCES trade_requests (request_id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_trade_offers_request
                ON trade_offers (request_id, status);
            CREATE INDEX IF NOT EXISTS idx_trade_offers_bidder
                ON trade_offers (bidder_user_id, status);

            CREATE TABLE IF NOT EXISTS notifications (
                notification_id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                target_role TEXT CHECK (target_role IN ('farmer', 'buyer', 'all')),
                category TEXT NOT NULL,
                title TEXT NOT NULL,
                body TEXT NOT NULL,
                reference_type TEXT,
                reference_id INTEGER,
                is_read INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_notifications_user_read
                ON notifications (user_id, is_read, created_at);

            CREATE TABLE IF NOT EXISTS conversations (
                conversation_id INTEGER PRIMARY KEY AUTOINCREMENT,
                request_id INTEGER,
                deal_id INTEGER,
                farmer_user_id INTEGER NOT NULL,
                buyer_user_id INTEGER NOT NULL,
                status TEXT NOT NULL DEFAULT 'active',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_conversations_participants
                ON conversations (farmer_user_id, buyer_user_id);

            CREATE TABLE IF NOT EXISTS messages (
                message_id INTEGER PRIMARY KEY AUTOINCREMENT,
                conversation_id INTEGER NOT NULL,
                sender_user_id INTEGER NOT NULL,
                body TEXT NOT NULL,
                attachment_url TEXT,
                is_read INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                FOREIGN KEY (conversation_id) REFERENCES conversations (conversation_id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_messages_conversation
                ON messages (conversation_id, created_at);

            CREATE TABLE IF NOT EXISTS deals (
                deal_id INTEGER PRIMARY KEY AUTOINCREMENT,
                request_id INTEGER NOT NULL,
                offer_id INTEGER NOT NULL,
                farmer_user_id INTEGER NOT NULL,
                buyer_user_id INTEGER NOT NULL,
                commodity TEXT NOT NULL,
                quantity_quintals REAL NOT NULL CHECK (quantity_quintals > 0),
                agreed_price_per_quintal REAL NOT NULL CHECK (agreed_price_per_quintal > 0),
                total_amount REAL NOT NULL CHECK (total_amount >= 0),
                transport_responsibility TEXT,
                status TEXT NOT NULL DEFAULT 'confirmed',
                confirmed_at TEXT NOT NULL,
                completed_at TEXT,
                updated_at TEXT NOT NULL,
                FOREIGN KEY (request_id) REFERENCES trade_requests (request_id),
                FOREIGN KEY (offer_id) REFERENCES trade_offers (offer_id)
            );

            CREATE INDEX IF NOT EXISTS idx_deals_users
                ON deals (farmer_user_id, buyer_user_id, status);

            CREATE TABLE IF NOT EXISTS ratings (
                rating_id INTEGER PRIMARY KEY AUTOINCREMENT,
                deal_id INTEGER NOT NULL,
                rater_user_id INTEGER NOT NULL,
                ratee_user_id INTEGER NOT NULL,
                score INTEGER NOT NULL CHECK (score BETWEEN 1 AND 5),
                review_text TEXT,
                created_at TEXT NOT NULL,
                FOREIGN KEY (deal_id) REFERENCES deals (deal_id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_ratings_ratee
                ON ratings (ratee_user_id);

            CREATE TABLE IF NOT EXISTS reports_disputes (
                dispute_id INTEGER PRIMARY KEY AUTOINCREMENT,
                deal_id INTEGER,
                reporter_user_id INTEGER NOT NULL,
                reported_user_id INTEGER,
                reason_category TEXT NOT NULL,
                description TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'open',
                resolution_notes TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_disputes_status
                ON reports_disputes (status, created_at);
            """
        )

        # Phase 4 non-destructive migrations for product_listings and trade_requests
        listing_cols = {r[1] for r in conn.execute("PRAGMA table_info(product_listings)").fetchall()}
        listing_migrations = {
            "commodity_id": "TEXT NOT NULL DEFAULT ''",
            "category": "TEXT NOT NULL DEFAULT 'Vegetables'",
            "product_name": "TEXT NOT NULL DEFAULT ''",
            "description": "TEXT NOT NULL DEFAULT ''",
            "photos_json": "TEXT NOT NULL DEFAULT '[]'",
            "available_qty_kg": "REAL NOT NULL DEFAULT 0",
            "reserved_qty_kg": "REAL NOT NULL DEFAULT 0",
            "original_unit": "TEXT NOT NULL DEFAULT 'kg'",
            "price_per_kg_paise": "INTEGER NOT NULL DEFAULT 0",
            "min_order_qty_kg": "REAL NOT NULL DEFAULT 1",
            "approximate_location": "TEXT NOT NULL DEFAULT ''",
            "state": "TEXT NOT NULL DEFAULT 'Karnataka'",
            "delivery_preference": "TEXT NOT NULL DEFAULT 'either'",
            "expires_at": "TEXT",
            "seller_display_name": "TEXT NOT NULL DEFAULT ''",
            "seller_verification_status": "TEXT NOT NULL DEFAULT 'unverified'",
            "idempotency_key": "TEXT",
        }
        for col, ddl in listing_migrations.items():
            if col not in listing_cols:
                conn.execute(f"ALTER TABLE product_listings ADD COLUMN {col} {ddl}")

        req_cols = {r[1] for r in conn.execute("PRAGMA table_info(trade_requests)").fetchall()}
        req_migrations = {
            "related_listing_id": "INTEGER",
            "target_farmer_user_id": "TEXT",
            "category": "TEXT NOT NULL DEFAULT 'Vegetables'",
            "requested_qty_kg": "REAL NOT NULL DEFAULT 0",
            "remaining_qty_kg": "REAL NOT NULL DEFAULT 0",
            "original_unit": "TEXT NOT NULL DEFAULT 'kg'",
            "expected_price_per_kg_paise": "INTEGER",
            "min_acceptable_price_per_kg_paise": "INTEGER",
            "max_budget_paise": "INTEGER",
            "quality_grade": "TEXT NOT NULL DEFAULT ''",
            "allow_partial_fulfillment": "INTEGER NOT NULL DEFAULT 1",
            "required_date": "TEXT",
            "idempotency_key": "TEXT",
            "matching_status": "TEXT NOT NULL DEFAULT 'searching'",
        }
        for col, ddl in req_migrations.items():
            if col not in req_cols:
                conn.execute(f"ALTER TABLE trade_requests ADD COLUMN {col} {ddl}")

        conn.execute(
            """
            CREATE UNIQUE INDEX IF NOT EXISTS idx_listings_idempotency
            ON product_listings (farmer_user_id, idempotency_key)
            WHERE idempotency_key IS NOT NULL
            """
        )
        conn.execute(
            """
            CREATE UNIQUE INDEX IF NOT EXISTS idx_requests_idempotency
            ON trade_requests (creator_user_id, idempotency_key)
            WHERE idempotency_key IS NOT NULL
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS marketplace_images (
                image_id TEXT PRIMARY KEY,
                owner_user_id TEXT NOT NULL,
                filename TEXT NOT NULL,
                content_type TEXT NOT NULL,
                size_bytes INTEGER NOT NULL,
                width INTEGER NOT NULL,
                height INTEGER NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )

        # Phase 5 non-destructive migrations for match_records, matching_preferences, blocked_users, outbox
        match_cols = {r[1] for r in conn.execute("PRAGMA table_info(match_records)").fetchall()}
        match_migrations = {
            "request_owner_id": "TEXT NOT NULL DEFAULT ''",
            "related_listing_id": "INTEGER",
            "related_opposite_request_id": "INTEGER",
            "commodity_compatible": "INTEGER NOT NULL DEFAULT 1",
            "quantity_compatible": "INTEGER NOT NULL DEFAULT 1",
            "price_compatible": "INTEGER NOT NULL DEFAULT 1",
            "quality_compatible": "INTEGER NOT NULL DEFAULT 1",
            "delivery_compatible": "INTEGER NOT NULL DEFAULT 1",
            "match_tier": "TEXT NOT NULL DEFAULT 'preference'",
            "explanation_json": "TEXT NOT NULL DEFAULT '[]'",
            "matched_display_name": "TEXT NOT NULL DEFAULT ''",
            "matched_category": "TEXT NOT NULL DEFAULT ''",
            "matched_district": "TEXT NOT NULL DEFAULT ''",
            "matched_location_label": "TEXT NOT NULL DEFAULT ''",
            "matched_verification_status": "TEXT NOT NULL DEFAULT 'unverified'",
            "matched_available_qty_kg": "REAL",
            "matched_price_per_kg_inr": "REAL",
            "matched_variety": "TEXT DEFAULT ''",
            "matched_quality_grade": "TEXT DEFAULT ''",
            "matched_delivery_preference": "TEXT DEFAULT 'either'",
            "expires_at": "TEXT",
        }
        for col, ddl in match_migrations.items():
            if col not in match_cols:
                conn.execute(f"ALTER TABLE match_records ADD COLUMN {col} {ddl}")

        conn.execute(
            """
            CREATE UNIQUE INDEX IF NOT EXISTS idx_match_records_unique
            ON match_records (request_id, matched_user_id, matched_role)
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS matching_preferences (
                user_id TEXT NOT NULL,
                marketplace_role TEXT NOT NULL CHECK (marketplace_role IN ('farmer', 'buyer')),
                preferred_commodities_json TEXT NOT NULL DEFAULT '[]',
                min_qty_kg REAL,
                max_qty_kg REAL,
                preferred_radius_km REAL NOT NULL DEFAULT 25.0,
                discovery_enabled INTEGER NOT NULL DEFAULT 1,
                matching_available INTEGER NOT NULL DEFAULT 1,
                delivery_preference TEXT NOT NULL DEFAULT 'either',
                max_budget_per_kg_paise INTEGER,
                min_price_per_kg_paise INTEGER,
                district TEXT NOT NULL DEFAULT '',
                state TEXT NOT NULL DEFAULT 'Karnataka',
                approx_area TEXT NOT NULL DEFAULT '',
                latitude REAL,
                longitude REAL,
                location_source TEXT NOT NULL DEFAULT 'manual',
                location_accuracy_m REAL,
                location_updated_at TEXT,
                updated_at TEXT NOT NULL,
                PRIMARY KEY (user_id, marketplace_role)
            )
            """
        )
        conn.execute(
            """
            CREATE INDEX IF NOT EXISTS idx_matching_prefs_discovery
            ON matching_preferences (marketplace_role, discovery_enabled, matching_available, district)
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS blocked_users (
                blocker_user_id TEXT NOT NULL,
                blocked_user_id TEXT NOT NULL,
                created_at TEXT NOT NULL,
                PRIMARY KEY (blocker_user_id, blocked_user_id)
            )
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS matching_events_outbox (
                event_id TEXT PRIMARY KEY,
                event_type TEXT NOT NULL,
                request_id INTEGER NOT NULL,
                match_id INTEGER,
                recipient_user_id TEXT,
                recipient_role TEXT,
                payload_json TEXT NOT NULL DEFAULT '{}',
                processed INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE INDEX IF NOT EXISTS idx_matching_outbox_unprocessed
            ON matching_events_outbox (processed, created_at)
            """
        )

        # Phase 6 non-destructive migrations for notifications, notification_preferences, push_subscriptions
        notif_cols = {r[1] for r in conn.execute("PRAGMA table_info(notifications)").fetchall()}
        notif_migrations = {
            "sender_user_id": "TEXT",
            "notification_type": "TEXT NOT NULL DEFAULT 'system'",
            "related_request_id": "INTEGER",
            "related_match_id": "INTEGER",
            "data_json": "TEXT NOT NULL DEFAULT '{}'",
            "priority": "TEXT NOT NULL DEFAULT 'normal'",
            "status": "TEXT NOT NULL DEFAULT 'unread'",
            "delivery_status": "TEXT NOT NULL DEFAULT 'pending'",
            "read_at": "TEXT",
            "expires_at": "TEXT",
            "dedup_key": "TEXT",
            "action_url": "TEXT NOT NULL DEFAULT ''",
        }
        for col, ddl in notif_migrations.items():
            if col not in notif_cols:
                conn.execute(f"ALTER TABLE notifications ADD COLUMN {col} {ddl}")

        conn.execute(
            """
            CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_dedup
            ON notifications (user_id, dedup_key)
            WHERE dedup_key IS NOT NULL
            """
        )
        conn.execute(
            """
            CREATE INDEX IF NOT EXISTS idx_notifications_user_status
            ON notifications (user_id, target_role, status, created_at)
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS notification_preferences (
                user_id TEXT PRIMARY KEY,
                marketplace_enabled INTEGER NOT NULL DEFAULT 1,
                sound_enabled INTEGER NOT NULL DEFAULT 1,
                sell_request_alerts INTEGER NOT NULL DEFAULT 1,
                buy_request_alerts INTEGER NOT NULL DEFAULT 1,
                direct_inquiry_alerts INTEGER NOT NULL DEFAULT 1,
                status_update_alerts INTEGER NOT NULL DEFAULT 1,
                quiet_hours_enabled INTEGER NOT NULL DEFAULT 0,
                quiet_start_hhmm TEXT NOT NULL DEFAULT '22:00',
                quiet_end_hhmm TEXT NOT NULL DEFAULT '07:00',
                push_enabled INTEGER NOT NULL DEFAULT 0,
                updated_at TEXT NOT NULL
            )
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS push_subscriptions (
                subscription_id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                endpoint TEXT UNIQUE NOT NULL,
                p256dh TEXT NOT NULL,
                auth_key TEXT NOT NULL,
                user_agent TEXT NOT NULL DEFAULT '',
                is_active INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE INDEX IF NOT EXISTS idx_push_subs_user
            ON push_subscriptions (user_id, is_active)
            """
        )

        # Phase 7 non-destructive migrations for trade_offers, trade_offer_revisions, offer_reports
        offer_cols = {r[1] for r in conn.execute("PRAGMA table_info(trade_offers)").fetchall()}
        offer_migrations = {
            "match_id": "INTEGER",
            "recipient_user_id": "TEXT NOT NULL DEFAULT ''",
            "related_listing_id": "INTEGER",
            "commodity": "TEXT NOT NULL DEFAULT ''",
            "variety": "TEXT NOT NULL DEFAULT ''",
            "quality_grade": "TEXT NOT NULL DEFAULT ''",
            "harvest_date": "TEXT DEFAULT ''",
            "offered_qty_kg": "REAL NOT NULL DEFAULT 0",
            "original_unit": "TEXT NOT NULL DEFAULT 'kg'",
            "price_per_kg_paise": "INTEGER NOT NULL DEFAULT 0",
            "gross_value_paise": "INTEGER NOT NULL DEFAULT 0",
            "transport_cost_paise": "INTEGER",
            "transport_cost_state": "TEXT NOT NULL DEFAULT 'unknown'",
            "transport_payer": "TEXT NOT NULL DEFAULT 'buyer'",
            "handling_cost_paise": "INTEGER",
            "handling_cost_state": "TEXT NOT NULL DEFAULT 'unknown'",
            "other_charges_paise": "INTEGER",
            "other_charges_state": "TEXT NOT NULL DEFAULT 'none'",
            "estimated_farmer_net_paise": "INTEGER",
            "estimated_buyer_total_paise": "INTEGER",
            "delivery_preference": "TEXT NOT NULL DEFAULT 'either'",
            "proposed_date": "TEXT DEFAULT ''",
            "expires_at": "TEXT",
            "version": "INTEGER NOT NULL DEFAULT 1",
            "selected_at": "TEXT",
            "provisional_reserved_kg": "REAL NOT NULL DEFAULT 0",
            "idempotency_key": "TEXT",
        }
        for col, ddl in offer_migrations.items():
            if col not in offer_cols:
                conn.execute(f"ALTER TABLE trade_offers ADD COLUMN {col} {ddl}")

        conn.execute(
            """
            CREATE UNIQUE INDEX IF NOT EXISTS idx_offers_idempotency
            ON trade_offers (bidder_user_id, idempotency_key)
            WHERE idempotency_key IS NOT NULL
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS trade_offer_revisions (
                revision_id INTEGER PRIMARY KEY AUTOINCREMENT,
                offer_id INTEGER NOT NULL,
                version INTEGER NOT NULL,
                price_per_kg_paise INTEGER NOT NULL,
                offered_qty_kg REAL NOT NULL,
                transport_cost_paise INTEGER,
                transport_cost_state TEXT NOT NULL,
                transport_payer TEXT NOT NULL,
                handling_cost_paise INTEGER,
                handling_cost_state TEXT NOT NULL,
                other_charges_paise INTEGER,
                estimated_farmer_net_paise INTEGER,
                estimated_buyer_total_paise INTEGER,
                delivery_preference TEXT NOT NULL,
                proposed_date TEXT DEFAULT '',
                expires_at TEXT,
                message TEXT DEFAULT '',
                status_at_revision TEXT NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY (offer_id) REFERENCES trade_offers (offer_id) ON DELETE CASCADE
            )
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS offer_reports (
                report_id INTEGER PRIMARY KEY AUTOINCREMENT,
                offer_id INTEGER NOT NULL,
                reporter_user_id TEXT NOT NULL,
                reason TEXT NOT NULL,
                details TEXT DEFAULT '',
                created_at TEXT NOT NULL
            )
            """
        )

        # Phase 8: Real-Time Private Chat, Counteroffer Negotiations, Attachments & Safety
        conv_cols = {r[1] for r in conn.execute("PRAGMA table_info(conversations)").fetchall()}
        conv_migrations = {
            "listing_id": "INTEGER",
            "offer_id": "INTEGER",
            "match_id": "INTEGER",
            "commodity": "TEXT NOT NULL DEFAULT ''",
            "last_message_preview": "TEXT DEFAULT ''",
            "last_message_at": "TEXT",
        }
        for col, ddl in conv_migrations.items():
            if col not in conv_cols:
                conn.execute(f"ALTER TABLE conversations ADD COLUMN {col} {ddl}")

        conn.execute(
            """
            CREATE UNIQUE INDEX IF NOT EXISTS idx_conversations_unique_ctx
            ON conversations (
                farmer_user_id,
                buyer_user_id,
                COALESCE(request_id, 0),
                COALESCE(listing_id, 0)
            )
            """
        )

        msg_cols = {r[1] for r in conn.execute("PRAGMA table_info(messages)").fetchall()}
        msg_migrations = {
            "message_type": "TEXT NOT NULL DEFAULT 'text'",
            "attachment_id": "TEXT",
            "negotiation_id": "INTEGER",
            "offer_id": "INTEGER",
            "delivery_status": "TEXT NOT NULL DEFAULT 'sent'",
            "delivered_at": "TEXT",
            "read_at": "TEXT",
            "edited_at": "TEXT",
            "idempotency_key": "TEXT",
        }
        for col, ddl in msg_migrations.items():
            if col not in msg_cols:
                conn.execute(f"ALTER TABLE messages ADD COLUMN {col} {ddl}")

        conn.execute(
            """
            CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_idempotency
            ON messages (sender_user_id, idempotency_key)
            WHERE idempotency_key IS NOT NULL
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS negotiations (
                negotiation_id INTEGER PRIMARY KEY AUTOINCREMENT,
                conversation_id INTEGER NOT NULL,
                request_id INTEGER NOT NULL,
                offer_id INTEGER,
                proposer_user_id TEXT NOT NULL,
                recipient_user_id TEXT NOT NULL,
                proposer_role TEXT NOT NULL CHECK (proposer_role IN ('farmer', 'buyer')),
                previous_offer_version INTEGER DEFAULT 0,
                proposed_qty_kg REAL NOT NULL CHECK (proposed_qty_kg > 0),
                original_unit TEXT NOT NULL DEFAULT 'kg',
                proposed_price_per_kg_paise INTEGER NOT NULL CHECK (proposed_price_per_kg_paise > 0),
                gross_value_paise INTEGER NOT NULL CHECK (gross_value_paise >= 0),
                transport_payer TEXT NOT NULL DEFAULT 'buyer' CHECK (transport_payer IN ('farmer', 'buyer', 'split')),
                transport_cost_paise INTEGER,
                transport_cost_state TEXT NOT NULL DEFAULT 'unknown' CHECK (transport_cost_state IN ('known', 'none', 'unknown', 'estimated')),
                handling_cost_paise INTEGER,
                handling_cost_state TEXT NOT NULL DEFAULT 'none' CHECK (handling_cost_state IN ('known', 'none', 'unknown', 'estimated')),
                other_charges_paise INTEGER,
                other_charges_state TEXT NOT NULL DEFAULT 'none' CHECK (other_charges_state IN ('known', 'none', 'unknown', 'estimated')),
                estimated_farmer_net_paise INTEGER,
                estimated_buyer_total_paise INTEGER,
                delivery_preference TEXT NOT NULL DEFAULT 'either',
                proposed_date TEXT DEFAULT '',
                explanation TEXT DEFAULT '',
                expires_at TEXT,
                status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'countered', 'provisionally_accepted', 'declined', 'withdrawn', 'superseded', 'expired', 'invalidated')),
                version INTEGER NOT NULL DEFAULT 1,
                responded_by_user_id TEXT,
                responded_at TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                FOREIGN KEY (conversation_id) REFERENCES conversations (conversation_id) ON DELETE CASCADE,
                FOREIGN KEY (request_id) REFERENCES trade_requests (request_id)
            )
            """
        )
        conn.execute(
            """
            CREATE INDEX IF NOT EXISTS idx_negotiations_conv_status
            ON negotiations (conversation_id, status, created_at DESC)
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS chat_attachments (
                attachment_id TEXT PRIMARY KEY,
                conversation_id INTEGER NOT NULL,
                uploader_user_id TEXT NOT NULL,
                filename TEXT NOT NULL,
                content_type TEXT NOT NULL,
                size_bytes INTEGER NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY (conversation_id) REFERENCES conversations (conversation_id) ON DELETE CASCADE
            )
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS user_blocks (
                block_id INTEGER PRIMARY KEY AUTOINCREMENT,
                blocker_user_id TEXT NOT NULL,
                blocked_user_id TEXT NOT NULL,
                reason TEXT DEFAULT '',
                created_at TEXT NOT NULL,
                UNIQUE (blocker_user_id, blocked_user_id)
            )
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS chat_reports (
                report_id INTEGER PRIMARY KEY AUTOINCREMENT,
                conversation_id INTEGER NOT NULL,
                message_id INTEGER,
                negotiation_id INTEGER,
                reporter_user_id TEXT NOT NULL,
                reported_user_id TEXT NOT NULL,
                reason TEXT NOT NULL,
                details TEXT DEFAULT '',
                status TEXT NOT NULL DEFAULT 'open',
                created_at TEXT NOT NULL,
                FOREIGN KEY (conversation_id) REFERENCES conversations (conversation_id) ON DELETE CASCADE
            )
            """
        )

        # Phase 9: Final Deal Confirmation, Fulfillment Tracking, Inventory Ledger, Ratings & Disputes
        deal_cols = {r[1] for r in conn.execute("PRAGMA table_info(deals)").fetchall()}
        deal_migrations = {
            "offer_version": "INTEGER NOT NULL DEFAULT 1",
            "listing_id": "INTEGER",
            "variety": "TEXT DEFAULT ''",
            "quality_grade": "TEXT DEFAULT ''",
            "agreed_qty_kg": "REAL NOT NULL DEFAULT 0",
            "fulfilled_qty_kg": "REAL",
            "original_unit": "TEXT DEFAULT 'kg'",
            "agreed_price_per_kg_paise": "INTEGER NOT NULL DEFAULT 0",
            "gross_value_paise": "INTEGER NOT NULL DEFAULT 0",
            "farmer_transport_paise": "INTEGER",
            "buyer_transport_paise": "INTEGER",
            "farmer_handling_paise": "INTEGER DEFAULT 0",
            "buyer_handling_paise": "INTEGER DEFAULT 0",
            "other_charges_paise": "INTEGER DEFAULT 0",
            "has_unknown_costs": "INTEGER NOT NULL DEFAULT 0",
            "estimated_farmer_net_paise": "INTEGER",
            "estimated_buyer_total_paise": "INTEGER",
            "delivery_preference": "TEXT NOT NULL DEFAULT 'either'",
            "pickup_schedule_note": "TEXT DEFAULT ''",
            "delivery_note": "TEXT DEFAULT ''",
            "agreed_fulfillment_date": "TEXT DEFAULT ''",
            "farmer_confirmed": "INTEGER NOT NULL DEFAULT 0",
            "farmer_confirmed_at": "TEXT",
            "buyer_confirmed": "INTEGER NOT NULL DEFAULT 0",
            "buyer_confirmed_at": "TEXT",
            "farmer_handover_confirmed": "INTEGER NOT NULL DEFAULT 0",
            "buyer_receipt_confirmed": "INTEGER NOT NULL DEFAULT 0",
            "reservation_qty_kg": "REAL NOT NULL DEFAULT 0",
            "inventory_reconciled": "INTEGER NOT NULL DEFAULT 0",
            "confirmation_deadline": "TEXT",
            "cancelled_by_user_id": "TEXT",
            "cancellation_reason": "TEXT DEFAULT ''",
            "payment_verification_status": "TEXT NOT NULL DEFAULT 'unverified_off_platform'",
            "deal_version": "INTEGER NOT NULL DEFAULT 1",
            "created_at": "TEXT NOT NULL DEFAULT ''",
        }
        for col, ddl in deal_migrations.items():
            if col not in deal_cols:
                conn.execute(f"ALTER TABLE deals ADD COLUMN {col} {ddl}")

        conn.execute(
            """
            CREATE UNIQUE INDEX IF NOT EXISTS idx_deals_active_offer
            ON deals (offer_id)
            WHERE status NOT IN ('cancelled', 'expired')
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS deal_status_history (
                history_id INTEGER PRIMARY KEY AUTOINCREMENT,
                deal_id INTEGER NOT NULL,
                previous_status TEXT DEFAULT '',
                new_status TEXT NOT NULL,
                actor_user_id TEXT NOT NULL,
                reason TEXT DEFAULT '',
                metadata_json TEXT DEFAULT '{}',
                created_at TEXT NOT NULL,
                FOREIGN KEY (deal_id) REFERENCES deals (deal_id) ON DELETE CASCADE
            )
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS inventory_ledger (
                ledger_id INTEGER PRIMARY KEY AUTOINCREMENT,
                listing_id INTEGER NOT NULL,
                deal_id INTEGER,
                request_id INTEGER,
                qty_reserved_kg REAL NOT NULL DEFAULT 0,
                qty_released_kg REAL NOT NULL DEFAULT 0,
                qty_fulfilled_kg REAL NOT NULL DEFAULT 0,
                remaining_stock_kg REAL NOT NULL DEFAULT 0,
                transaction_type TEXT NOT NULL,
                actor_user_id TEXT NOT NULL,
                notes TEXT DEFAULT '',
                created_at TEXT NOT NULL,
                FOREIGN KEY (listing_id) REFERENCES product_listings (listing_id)
            )
            """
        )

        rating_cols = {r[1] for r in conn.execute("PRAGMA table_info(ratings)").fetchall()}
        rating_migrations = {
            "product_quality_rating": "INTEGER DEFAULT 5",
            "communication_rating": "INTEGER DEFAULT 5",
            "reliability_rating": "INTEGER DEFAULT 5",
            "fulfillment_rating": "INTEGER DEFAULT 5",
            "moderation_status": "TEXT NOT NULL DEFAULT 'published'",
            "reported_flag": "INTEGER NOT NULL DEFAULT 0",
        }
        for col, ddl in rating_migrations.items():
            if col not in rating_cols:
                conn.execute(f"ALTER TABLE ratings ADD COLUMN {col} {ddl}")

        conn.execute(
            """
            CREATE UNIQUE INDEX IF NOT EXISTS idx_ratings_unique_deal_rater
            ON ratings (deal_id, rater_user_id)
            """
        )

        dispute_cols = {r[1] for r in conn.execute("PRAGMA table_info(reports_disputes)").fetchall()}
        dispute_migrations = {
            "listing_id": "INTEGER",
            "evidence_urls_json": "TEXT DEFAULT '[]'",
            "resolution_notes": "TEXT DEFAULT ''",
            "resolved_by_user_id": "TEXT",
            "resolved_at": "TEXT",
        }
        for col, ddl in dispute_migrations.items():
            if col not in dispute_cols:
                conn.execute(f"ALTER TABLE reports_disputes ADD COLUMN {col} {ddl}")

        # Phase 11: Listing moderation columns & Admin, Verification, Risk, Audit tables
        if "moderation_status" not in listing_cols:
            conn.execute("ALTER TABLE product_listings ADD COLUMN moderation_status TEXT NOT NULL DEFAULT 'approved'")
        if "moderation_reason" not in listing_cols:
            conn.execute("ALTER TABLE product_listings ADD COLUMN moderation_reason TEXT DEFAULT ''")

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS verification_requests (
                verification_id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT NOT NULL,
                requested_role TEXT NOT NULL CHECK (requested_role IN ('farmer', 'buyer')),
                business_or_farm_name TEXT NOT NULL,
                district TEXT NOT NULL,
                identity_summary TEXT NOT NULL,
                contact_note TEXT DEFAULT '',
                is_adult_confirmed INTEGER NOT NULL DEFAULT 1,
                status TEXT NOT NULL DEFAULT 'verification_requested'
                    CHECK (status IN ('verification_requested', 'under_review', 'verified', 'rejected', 'verification_revoked')),
                reviewer_user_id TEXT,
                review_notes TEXT DEFAULT '',
                reviewed_at TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS admin_audit_logs (
                log_id INTEGER PRIMARY KEY AUTOINCREMENT,
                actor_user_id TEXT NOT NULL,
                actor_admin_role TEXT NOT NULL,
                action_type TEXT NOT NULL,
                resource_type TEXT NOT NULL,
                resource_id TEXT NOT NULL,
                previous_status TEXT DEFAULT '',
                new_status TEXT DEFAULT '',
                reason TEXT NOT NULL,
                outcome TEXT NOT NULL DEFAULT 'success',
                metadata_json TEXT DEFAULT '{}',
                created_at TEXT NOT NULL
            )
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS fraud_risk_events (
                risk_id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT NOT NULL,
                risk_type TEXT NOT NULL,
                severity TEXT NOT NULL DEFAULT 'medium' CHECK (severity IN ('low', 'medium', 'high')),
                score INTEGER NOT NULL DEFAULT 20,
                explanation TEXT NOT NULL,
                evidence_json TEXT DEFAULT '{}',
                status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'dismissed', 'confirmed')),
                reviewed_by TEXT,
                review_notes TEXT DEFAULT '',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS moderation_actions (
                action_id INTEGER PRIMARY KEY AUTOINCREMENT,
                actor_user_id TEXT NOT NULL,
                target_type TEXT NOT NULL,
                target_id TEXT NOT NULL,
                action TEXT NOT NULL,
                reason TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS security_events (
                event_id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT,
                event_type TEXT NOT NULL,
                severity TEXT NOT NULL DEFAULT 'info',
                details TEXT DEFAULT '',
                created_at TEXT NOT NULL
            )
            """
        )

        conn.commit()
        rows = conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
        ).fetchall()
        existing = [r["name"] for r in rows]
        return {
            "db_path": str(get_marketplace_db_path()),
            "tables": existing,
            "expected_count": len(MARKETPLACE_TABLES),
        }
    finally:
        conn.close()


def get_farmer_dashboard_summary(user_id: str) -> dict[str, Any]:
    """Return real SQLite counts for the Farmer Dashboard (0 when no marketplace records exist)."""
    init_marketplace_schema()
    from services.marketplace_service import expire_stale_marketplace_records

    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        expire_stale_marketplace_records(conn)
        conn.commit()

        active_sell_requests = conn.execute(
            "SELECT COUNT(*) FROM trade_requests WHERE creator_user_id = ? AND request_type = 'sell' AND status = 'open'",
            (user_id,),
        ).fetchone()[0]
        available_products = conn.execute(
            "SELECT COUNT(*) FROM product_listings WHERE farmer_user_id = ? AND status = 'active' AND (available_qty_kg - reserved_qty_kg) > 0",
            (user_id,),
        ).fetchone()[0]
        available_qty_kg = conn.execute(
            "SELECT COALESCE(SUM(MAX(0, available_qty_kg - reserved_qty_kg)), 0) FROM product_listings WHERE farmer_user_id = ? AND status = 'active'",
            (user_id,),
        ).fetchone()[0]
        received_offers = conn.execute(
            """
            SELECT COUNT(*)
            FROM trade_offers
            WHERE recipient_user_id = ? AND status IN ('active', 'revised')
            """,
            (user_id,),
        ).fetchone()[0]
        sent_offers = conn.execute(
            """
            SELECT COUNT(*)
            FROM trade_offers
            WHERE bidder_user_id = ? AND bidder_role = 'farmer' AND status IN ('active', 'revised')
            """,
            (user_id,),
        ).fetchone()[0]
        selected_offers = conn.execute(
            """
            SELECT COUNT(*)
            FROM trade_offers
            WHERE (recipient_user_id = ? OR (bidder_user_id = ? AND bidder_role = 'farmer'))
              AND status = 'provisionally_selected'
            """,
            (user_id, user_id),
        ).fetchone()[0]
        completed_deals = conn.execute(
            "SELECT COUNT(*) FROM deals WHERE farmer_user_id = ? AND status = 'completed'",
            (user_id,),
        ).fetchone()[0]
        unread_notifications = conn.execute(
            "SELECT COUNT(*) FROM notifications WHERE user_id = ? AND is_read = 0 AND target_role IN ('farmer', 'all')",
            (user_id,),
        ).fetchone()[0]
        direct_inquiries = conn.execute(
            "SELECT COUNT(*) FROM trade_requests WHERE target_farmer_user_id = ? AND request_type = 'buy' AND status = 'open'",
            (user_id,),
        ).fetchone()[0]
        matched_buyers = conn.execute(
            """
            SELECT COUNT(*)
            FROM match_records m
            JOIN trade_requests r ON r.request_id = m.request_id
            WHERE m.request_owner_id = ? AND m.matched_role = 'buyer' AND m.status = 'matched' AND r.status = 'open'
            """,
            (user_id,),
        ).fetchone()[0]
        matched_incoming_buy = conn.execute(
            """
            SELECT COUNT(*)
            FROM match_records m
            JOIN trade_requests r ON r.request_id = m.request_id
            WHERE m.matched_user_id = ? AND m.matched_role = 'farmer' AND m.status = 'matched' AND r.request_type = 'buy' AND r.status = 'open'
            """,
            (user_id,),
        ).fetchone()[0]
        active_conversations = conn.execute(
            "SELECT COUNT(*) FROM conversations WHERE farmer_user_id = ? AND status = 'active'",
            (user_id,),
        ).fetchone()[0]
        unread_messages = conn.execute(
            """
            SELECT COUNT(*)
            FROM messages m
            JOIN conversations c ON c.conversation_id = m.conversation_id
            WHERE c.farmer_user_id = ? AND m.sender_user_id != ? AND m.is_read = 0
            """,
            (user_id, user_id),
        ).fetchone()[0]
        pending_counteroffers = conn.execute(
            """
            SELECT COUNT(*)
            FROM negotiations n
            JOIN conversations c ON c.conversation_id = n.conversation_id
            WHERE c.farmer_user_id = ? AND n.recipient_user_id = ? AND n.status = 'pending'
            """,
            (user_id, user_id),
        ).fetchone()[0]
        pending_deals = conn.execute(
            "SELECT COUNT(*) FROM deals WHERE farmer_user_id = ? AND status = 'pending_confirmation'",
            (user_id,),
        ).fetchone()[0]
        confirmed_deals = conn.execute(
            """
            SELECT COUNT(*) FROM deals
            WHERE farmer_user_id = ?
              AND status IN ('confirmed', 'preparing_produce', 'ready_for_pickup', 'pickup_scheduled', 'picked_up', 'out_for_delivery', 'delivered', 'awaiting_completion')
            """,
            (user_id,),
        ).fetchone()[0]
        reserved_stock_kg = conn.execute(
            "SELECT COALESCE(SUM(reserved_qty_kg), 0) FROM product_listings WHERE farmer_user_id = ? AND status = 'active'",
            (user_id,),
        ).fetchone()[0]
        completed_agg = conn.execute(
            """
            SELECT
                COALESCE(SUM(COALESCE(fulfilled_qty_kg, agreed_qty_kg)), 0) AS fulfilled_kg,
                COALESCE(SUM(gross_value_paise), 0) AS gross_paise,
                COALESCE(SUM(COALESCE(estimated_farmer_net_paise, 0)), 0) AS net_paise
            FROM deals
            WHERE farmer_user_id = ? AND status = 'completed'
            """,
            (user_id,),
        ).fetchone()
        return {
            "active_sell_requests": int(active_sell_requests),
            "received_offers": int(received_offers),
            "sent_offers": int(sent_offers),
            "selected_offers": int(selected_offers),
            "available_products": int(available_products),
            "available_qty_kg": round(float(available_qty_kg or 0), 2),
            "reserved_stock_kg": round(float(reserved_stock_kg or 0), 2),
            "pending_deals": int(pending_deals),
            "confirmed_deals": int(confirmed_deals),
            "completed_deals": int(completed_deals),
            "fulfilled_qty_kg": round(float(completed_agg["fulfilled_kg"] or 0), 2),
            "recorded_gross_sales_inr": round((completed_agg["gross_paise"] or 0) / 100.0, 2),
            "recorded_net_proceeds_inr": round((completed_agg["net_paise"] or 0) / 100.0, 2),
            "unread_notifications": int(unread_notifications),
            "incoming_buy_requests": int(direct_inquiries) + int(matched_incoming_buy),
            "direct_inquiries": int(direct_inquiries),
            "matched_buyers": int(matched_buyers),
            "unread_messages": int(unread_messages),
            "active_conversations": int(active_conversations),
            "pending_counteroffers": int(pending_counteroffers),
        }
    finally:
        conn.close()


def get_buyer_dashboard_summary(user_id: str) -> dict[str, Any]:
    """Return real SQLite counts for the Buyer Dashboard (0 when no marketplace records exist)."""
    init_marketplace_schema()
    from services.marketplace_service import expire_stale_marketplace_records

    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        expire_stale_marketplace_records(conn)
        conn.commit()

        active_purchase_requests = conn.execute(
            "SELECT COUNT(*) FROM trade_requests WHERE creator_user_id = ? AND request_type = 'buy' AND status = 'open'",
            (user_id,),
        ).fetchone()[0]
        available_products = conn.execute(
            "SELECT COUNT(*) FROM product_listings WHERE status = 'active' AND (available_qty_kg - reserved_qty_kg) > 0",
        ).fetchone()[0]
        direct_inquiries = conn.execute(
            "SELECT COUNT(*) FROM trade_requests WHERE creator_user_id = ? AND request_type = 'buy' AND related_listing_id IS NOT NULL AND status = 'open'",
            (user_id,),
        ).fetchone()[0]
        received_offers = conn.execute(
            """
            SELECT COUNT(*)
            FROM trade_offers
            WHERE recipient_user_id = ? AND status IN ('active', 'revised')
            """,
            (user_id,),
        ).fetchone()[0]
        sent_offers = conn.execute(
            """
            SELECT COUNT(*)
            FROM trade_offers
            WHERE bidder_user_id = ? AND bidder_role = 'buyer' AND status IN ('active', 'revised')
            """,
            (user_id,),
        ).fetchone()[0]
        selected_offers = conn.execute(
            """
            SELECT COUNT(*)
            FROM trade_offers
            WHERE (recipient_user_id = ? OR (bidder_user_id = ? AND bidder_role = 'buyer'))
              AND status = 'provisionally_selected'
            """,
            (user_id, user_id),
        ).fetchone()[0]
        pending_purchases = conn.execute(
            "SELECT COUNT(*) FROM deals WHERE buyer_user_id = ? AND status = 'pending_confirmation'",
            (user_id,),
        ).fetchone()[0]
        active_purchases = conn.execute(
            """
            SELECT COUNT(*) FROM deals
            WHERE buyer_user_id = ?
              AND status IN ('confirmed', 'preparing_produce', 'ready_for_pickup', 'pickup_scheduled', 'picked_up', 'out_for_delivery', 'delivered', 'awaiting_completion')
            """,
            (user_id,),
        ).fetchone()[0]
        completed_agg = conn.execute(
            """
            SELECT
                COALESCE(SUM(COALESCE(fulfilled_qty_kg, agreed_qty_kg)), 0) AS purchased_kg,
                COALESCE(SUM(COALESCE(estimated_buyer_total_paise, gross_value_paise)), 0) AS total_paise
            FROM deals
            WHERE buyer_user_id = ? AND status = 'completed'
            """,
            (user_id,),
        ).fetchone()
        completed_deals = conn.execute(
            "SELECT COUNT(*) FROM deals WHERE buyer_user_id = ? AND status = 'completed'",
            (user_id,),
        ).fetchone()[0]
        unread_notifications = conn.execute(
            "SELECT COUNT(*) FROM notifications WHERE user_id = ? AND is_read = 0 AND target_role IN ('buyer', 'all')",
            (user_id,),
        ).fetchone()[0]
        incoming_sell_requests = conn.execute(
            """
            SELECT COUNT(*)
            FROM match_records m
            JOIN trade_requests r ON r.request_id = m.request_id
            WHERE m.matched_user_id = ? AND m.matched_role = 'buyer' AND m.status = 'matched' AND r.request_type = 'sell' AND r.status = 'open'
            """,
            (user_id,),
        ).fetchone()[0]
        matched_farmers = conn.execute(
            """
            SELECT COUNT(*)
            FROM match_records m
            JOIN trade_requests r ON r.request_id = m.request_id
            WHERE m.request_owner_id = ? AND m.matched_role = 'farmer' AND m.status = 'matched' AND r.status = 'open'
            """,
            (user_id,),
        ).fetchone()[0]
        active_conversations = conn.execute(
            "SELECT COUNT(*) FROM conversations WHERE buyer_user_id = ? AND status = 'active'",
            (user_id,),
        ).fetchone()[0]
        unread_messages = conn.execute(
            """
            SELECT COUNT(*)
            FROM messages m
            JOIN conversations c ON c.conversation_id = m.conversation_id
            WHERE c.buyer_user_id = ? AND m.sender_user_id != ? AND m.is_read = 0
            """,
            (user_id, user_id),
        ).fetchone()[0]
        pending_counteroffers = conn.execute(
            """
            SELECT COUNT(*)
            FROM negotiations n
            JOIN conversations c ON c.conversation_id = n.conversation_id
            WHERE c.buyer_user_id = ? AND n.recipient_user_id = ? AND n.status = 'pending'
            """,
            (user_id, user_id),
        ).fetchone()[0]
        return {
            "active_purchase_requests": int(active_purchase_requests),
            "available_products": int(available_products),
            "direct_inquiries": int(direct_inquiries),
            "received_offers": int(received_offers),
            "sent_offers": int(sent_offers),
            "selected_offers": int(selected_offers),
            "pending_purchases": int(pending_purchases),
            "active_purchases": int(active_purchases),
            "completed_deals": int(completed_deals),
            "purchased_qty_kg": round(float(completed_agg["purchased_kg"] or 0), 2),
            "recorded_purchase_expenses_inr": round((completed_agg["total_paise"] or 0) / 100.0, 2),
            "unread_notifications": int(unread_notifications),
            "incoming_sell_requests": int(incoming_sell_requests),
            "matched_farmers": int(matched_farmers),
            "unread_messages": int(unread_messages),
            "active_conversations": int(active_conversations),
            "pending_counteroffers": int(pending_counteroffers),
        }
    finally:
        conn.close()
