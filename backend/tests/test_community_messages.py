import unittest
import uuid
from datetime import datetime, timezone
from unittest.mock import patch

from fastapi import HTTPException

from app import main


class Cursor:
    def __init__(self, answers):
        self.answers = iter(answers)
        self.calls = []
        self.committed = False

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False

    def execute(self, query, params=None):
        self.calls.append((query, params))

    def fetchone(self):
        return next(self.answers)

    def fetchall(self):
        return []


class Connection:
    def __init__(self, cursor):
        self._cursor = cursor

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False

    def cursor(self):
        return self._cursor

    def commit(self):
        self._cursor.committed = True


class CommunityMessageTests(unittest.TestCase):
    def test_cannot_message_self(self):
        user_id = str(uuid.uuid4())
        with self.assertRaises(HTTPException) as caught:
            main.post_community_message(
                main.CommunityMessageCreate(recipient_user_id=uuid.UUID(user_id), body="Olá"),
                user_id=user_id,
            )
        self.assertEqual(caught.exception.status_code, 400)

    def test_missing_recipient_does_not_create_message(self):
        cursor = Cursor([None])
        with patch.object(main, "db_connection", return_value=Connection(cursor)):
            with self.assertRaises(HTTPException) as caught:
                main.post_community_message(
                    main.CommunityMessageCreate(recipient_user_id=uuid.uuid4(), body="Olá"),
                    user_id=str(uuid.uuid4()),
                )
        self.assertEqual(caught.exception.status_code, 404)
        self.assertEqual(len(cursor.calls), 1)

    def test_rate_limit_prevents_message(self):
        cursor = Cursor([(1,), (15,)])
        with patch.object(main, "db_connection", return_value=Connection(cursor)):
            with self.assertRaises(HTTPException) as caught:
                main.post_community_message(
                    main.CommunityMessageCreate(recipient_user_id=uuid.uuid4(), body="Olá"),
                    user_id=str(uuid.uuid4()),
                )
        self.assertEqual(caught.exception.status_code, 429)
        self.assertFalse(cursor.committed)

    def test_message_is_addressed_only_to_selected_member(self):
        peer_id = uuid.uuid4()
        sender_id = str(uuid.uuid4())
        cursor = Cursor([(1,), (0,), (uuid.uuid4(), datetime.now(timezone.utc))])
        with patch.object(main, "db_connection", return_value=Connection(cursor)):
            result = main.post_community_message(
                main.CommunityMessageCreate(recipient_user_id=peer_id, body="  Podemos colaborar?  "),
                user_id=sender_id,
            )
        self.assertIn("id", result)
        self.assertEqual(cursor.calls[-1][1], (sender_id, peer_id, "Podemos colaborar?"))
        self.assertTrue(cursor.committed)

    def test_thread_query_scopes_both_directions(self):
        peer_id = uuid.uuid4()
        user_id = str(uuid.uuid4())
        cursor = Cursor([("Ana",)])
        with patch.object(main, "db_connection", return_value=Connection(cursor)):
            result = main.list_community_messages(peer_id, user_id=user_id)
        self.assertEqual(result["peer_name"], "Ana")
        self.assertEqual(cursor.calls[1][1], (user_id, peer_id, peer_id, user_id))


if __name__ == "__main__":
    unittest.main()
