"""
Agent-to-Agent (A2A) Communication Bus & Shared Intelligence Store
Enables Juri Citizen (`juri_citizen`) and Juri Counsel (`juri_counsel`) to exchange:
- Processed complaint intake scan briefs (priority score, extracted entities, attachment scan, ACC admissibility)
- Re-scan requests from Juri Counsel to Juri Citizen
- Escalation alerts (repeat-offender threshold crossed, high-value fiduciary claim, jurisdictional blocker)
Persisted in MongoDB (`a2a_messages` collection) with thread-safe in-memory mirror.
"""

import threading
import time
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z')


class AgentCommunicationBus:
    def __init__(self):
        self._lock = threading.Lock()
        self._memory_log: List[Dict[str, Any]] = []

    def _get_collection(self):
        try:
            from api.database import get_commission_db
            return get_commission_db().a2a_messages
        except Exception:
            return None

    def publish(
        self,
        sender: str,
        recipient: str,
        message_type: str,
        case_id: str,
        summary: str,
        payload: Dict[str, Any],
    ) -> Dict[str, Any]:
        msg = {
            'id': f'a2a-{int(time.time() * 1000)}-{uuid.uuid4().hex[:5]}',
            'timestamp': _now_iso(),
            'sender': sender,          # 'juri_citizen' | 'juri_counsel'
            'recipient': recipient,    # 'juri_counsel' | 'juri_citizen'
            'messageType': message_type,  # 'INTAKE_SCAN_BRIEF' | 'ESCALATION_ALERT' | 'RESCAN_REQUEST'
            'caseId': case_id,
            'summary': summary,
            'payload': payload,
        }
        with self._lock:
            self._memory_log.insert(0, msg)
            self._memory_log = self._memory_log[:100]

        col = self._get_collection()
        if col is not None:
            try:
                col.insert_one(dict(msg))
            except Exception:
                pass
        return msg

    def get_messages(
        self,
        recipient: Optional[str] = None,
        case_id: Optional[str] = None,
        limit: int = 20,
    ) -> List[Dict[str, Any]]:
        col = self._get_collection()
        if col is not None:
            try:
                query: Dict[str, Any] = {}
                if recipient:
                    query['recipient'] = recipient
                if case_id:
                    query['caseId'] = case_id
                docs = list(col.find(query).sort('timestamp', -1).limit(limit))
                cleaned = []
                for d in docs:
                    d.pop('_id', None)
                    cleaned.append(d)
                if cleaned:
                    return cleaned
            except Exception:
                pass

        with self._lock:
            out = list(self._memory_log)
        if recipient:
            out = [m for m in out if m.get('recipient') == recipient]
        if case_id:
            out = [m for m in out if m.get('caseId') == case_id]
        return out[:limit]

    def get_latest_brief_for_case(self, case_id: str) -> Optional[Dict[str, Any]]:
        msgs = self.get_messages(case_id=case_id, limit=5)
        for m in msgs:
            if m.get('messageType') == 'INTAKE_SCAN_BRIEF':
                return m
        return msgs[0] if msgs else None


# Singleton A2A bus shared by Juri Citizen & Juri Counsel
a2a_bus = AgentCommunicationBus()
