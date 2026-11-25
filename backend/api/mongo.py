import copy
import json
import os
import threading
from pathlib import Path
from typing import Any, Dict, List, Optional
from dotenv import load_dotenv
from .seed_data import (
    INITIAL_CITIZEN_PROFILE,
    INITIAL_COMPLAINTS,
    INITIAL_NOTIFICATIONS,
    KENYA_ADVOCATES_REGISTRY,
    get_default_commission_staff,
)

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / '.env')

MONGODB_URL = os.getenv('MONGODB_URL', 'mongodb://localhost:27017')
MONGODB_DB = os.getenv('MONGODB_DB', 'acc_dejury')
COMMISSION_DB_NAME = os.getenv('COMMISSION_DB_NAME', 'acc_dejury_commission')
DATA_STORE_DIR = BASE_DIR / 'data_store'

_init_lock = threading.Lock()
_initialized = False
_using_fallback = False
_mongo_client = None
_primary_db = None
_commission_db = None


class LocalSyncCollection:
    """Thread-safe local JSON collection fallback modeled on HOUSEKONECT/backend/database.py."""

    def __init__(self, name: str, base_dir: Path):
        self.name = name
        self.base_dir = base_dir
        self.file_path = base_dir / f'{name}.json'
        self._lock = threading.RLock()
        self._ensure_file()

    def _ensure_file(self):
        self.base_dir.mkdir(parents=True, exist_ok=True)
        if not self.file_path.exists():
            self.file_path.write_text('[]', encoding='utf-8')

    def _read(self) -> List[Dict[str, Any]]:
        try:
            return json.loads(self.file_path.read_text(encoding='utf-8'))
        except Exception:
            return []

    def _write(self, docs: List[Dict[str, Any]]):
        self.file_path.write_text(json.dumps(docs, indent=2, default=str), encoding='utf-8')

    @staticmethod
    def _matches(doc: Dict[str, Any], query: Optional[Dict[str, Any]]) -> bool:
        if not query:
            return True
        for k, v in query.items():
            if doc.get(k) != v:
                return False
        return True

    def find(self, query: Optional[Dict[str, Any]] = None, projection: Optional[Dict[str, Any]] = None):
        with self._lock:
            items = [copy.deepcopy(d) for d in self._read() if self._matches(d, query)]
        for item in items:
            item.pop('_id', None)
        return LocalCursor(items)

    def find_one(self, query: Dict[str, Any], projection: Optional[Dict[str, Any]] = None) -> Optional[Dict[str, Any]]:
        with self._lock:
            for d in self._read():
                if self._matches(d, query):
                    out = copy.deepcopy(d)
                    out.pop('_id', None)
                    return out
        return None

    def count_documents(self, query: Optional[Dict[str, Any]] = None) -> int:
        with self._lock:
            return sum(1 for d in self._read() if self._matches(d, query))

    def insert_one(self, doc: Dict[str, Any]):
        with self._lock:
            data = self._read()
            clean = copy.deepcopy(doc)
            clean.pop('_id', None)
            data.append(clean)
            self._write(data)

    def insert_many(self, docs: List[Dict[str, Any]]):
        with self._lock:
            data = self._read()
            for d in docs:
                clean = copy.deepcopy(d)
                clean.pop('_id', None)
                data.append(clean)
            self._write(data)

    def update_one(self, query: Dict[str, Any], update: Dict[str, Any], upsert: bool = False):
        with self._lock:
            data = self._read()
            matched = False
            for idx, d in enumerate(data):
                if self._matches(d, query):
                    matched = True
                    if '$set' in update:
                        d.update(copy.deepcopy(update['$set']))
                    if '$inc' in update:
                        for ik, iv in update['$inc'].items():
                            d[ik] = (d.get(ik) or 0) + iv
                    data[idx] = d
                    break
            if not matched and upsert:
                new_doc = {k: v for k, v in query.items() if not str(k).startswith('$')}
                if '$set' in update:
                    new_doc.update(copy.deepcopy(update['$set']))
                data.append(new_doc)
                matched = True
            if matched:
                self._write(data)

    def update_many(self, query: Dict[str, Any], update: Dict[str, Any]):
        with self._lock:
            data = self._read()
            changed = False
            for idx, d in enumerate(data):
                if self._matches(d, query):
                    changed = True
                    if '$set' in update:
                        d.update(copy.deepcopy(update['$set']))
                    data[idx] = d
            if changed:
                self._write(data)

    def delete_one(self, query: Dict[str, Any]):
        with self._lock:
            data = self._read()
            out = []
            removed = False
            for d in data:
                if not removed and self._matches(d, query):
                    removed = True
                    continue
                out.append(d)
            if removed:
                self._write(out)

    def delete_many(self, query: Optional[Dict[str, Any]] = None):
        with self._lock:
            if not query:
                self._write([])
                return
            data = [d for d in self._read() if not self._matches(d, query)]
            self._write(data)

    def create_index(self, *args, **kwargs):
        return None


class LocalCursor:
    def __init__(self, items: List[Dict[str, Any]]):
        self._items = items

    def sort(self, key: str, direction: int = -1):
        reverse = direction < 0
        self._items.sort(key=lambda x: str(x.get(key, '')), reverse=reverse)
        return self

    def limit(self, count: int):
        self._items = self._items[:count]
        return self

    def __iter__(self):
        return iter(self._items)


class LocalDatabase:
    def __init__(self, subdir: str):
        self._dir = DATA_STORE_DIR / subdir
        self._cols: Dict[str, LocalSyncCollection] = {}

    def __getattr__(self, name: str) -> LocalSyncCollection:
        if name not in self._cols:
            self._cols[name] = LocalSyncCollection(name, self._dir)
        return self._cols[name]

    def __getitem__(self, name: str) -> LocalSyncCollection:
        return getattr(self, name)


def strip_mongo_id(doc: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    if doc is None:
        return None
    cleaned = dict(doc)
    cleaned.pop('_id', None)
    return cleaned


def _seed_if_empty(db, comm_db):
    if db.complaints.count_documents({}) == 0:
        db.complaints.insert_many(copy.deepcopy(INITIAL_COMPLAINTS))

    if db.advocates.count_documents({}) == 0:
        db.advocates.insert_many(copy.deepcopy(KENYA_ADVOCATES_REGISTRY))

    if db.notifications.count_documents({}) == 0:
        db.notifications.insert_many(copy.deepcopy(INITIAL_NOTIFICATIONS))

    if db.profiles.count_documents({'user_id': 'dejury_portal_guest'}) == 0:
        db.profiles.insert_one(copy.deepcopy(INITIAL_CITIZEN_PROFILE))

    if comm_db.staff.count_documents({}) == 0:
        comm_db.staff.insert_many(get_default_commission_staff())

    if comm_db.audit_logs.count_documents({}) == 0:
        comm_db.audit_logs.insert_many([
            {
                'id': 'audit-seed-1',
                'timestamp': '2026-11-22T14:30:00.000Z',
                'actor': 'ACC ADR Mediation Panel',
                'portal': 'commission',
                'action': 'STAGE_ADVANCE',
                'caseId': 'ACC-2026-4161',
                'summary': 'Advanced ACC-2026-4161 to Stage 3 (ADR Routing) and recorded KES 450,000 partial restitution.',
            },
            {
                'id': 'audit-seed-2',
                'timestamp': '2026-11-19T10:12:00.000Z',
                'actor': 'State Counsel Peter Njoroge',
                'portal': 'commission',
                'action': 'COUNSEL_ASSESSMENT',
                'caseId': 'ACC-2026-3892',
                'summary': 'Confirmed Section 53(1) Cap 16 jurisdiction and Early ADR eligibility for ACC-2026-3892.',
            },
        ])


def ensure_db_connected():
    global _initialized, _using_fallback, _mongo_client, _primary_db, _commission_db
    if _initialized:
        return _primary_db, _commission_db

    with _init_lock:
        if _initialized:
            return _primary_db, _commission_db
        try:
            from pymongo import MongoClient
            client = MongoClient(MONGODB_URL, serverSelectionTimeoutMS=2500, connectTimeoutMS=2500)
            client.admin.command('ping')
            _mongo_client = client
            _primary_db = client[MONGODB_DB]
            _commission_db = client[COMMISSION_DB_NAME]
            _primary_db.complaints.create_index('id', unique=True)
            _primary_db.advocates.create_index('id', unique=True)
            _commission_db.staff.create_index('email', unique=True)
            _using_fallback = False
            print(f'[ACC-Backend] Connected to MongoDB Atlas: {MONGODB_DB} & {COMMISSION_DB_NAME}')
        except Exception as exc:
            print(f'[ACC-Backend] MongoDB unreachable ({exc}); using persistent local store fallback.')
            _using_fallback = True
            _primary_db = LocalDatabase('primary')
            _commission_db = LocalDatabase('commission')

        _seed_if_empty(_primary_db, _commission_db)
        _initialized = True
        return _primary_db, _commission_db


def get_db():
    primary, _ = ensure_db_connected()
    return primary


def get_commission_db():
    _, comm = ensure_db_connected()
    return comm


def get_storage_mode() -> str:
    ensure_db_connected()
    return 'local_fallback' if _using_fallback else 'mongodb_atlas'
