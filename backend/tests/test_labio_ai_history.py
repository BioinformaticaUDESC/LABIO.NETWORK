import unittest
from decimal import Decimal
from unittest.mock import patch

from fastapi import HTTPException

from app import main


class Cursor:
    def __init__(self, row=None):
        self.row = row
        self.calls = []
        self.rowcount = 2

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False

    def execute(self, query, params=None):
        self.calls.append((query, params))

    def fetchone(self):
        return self.row


class Connection:
    def __init__(self, cursor):
        self._cursor = cursor
        self.committed = False

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False

    def cursor(self):
        return self._cursor

    def commit(self):
        self.committed = True


class LabioAIHistoryTests(unittest.TestCase):
    def test_delete_one_scoped_to_authenticated_user(self):
        cursor = Cursor(("conversation-id",))
        connection = Connection(cursor)
        with patch.object(main, "db_connection", return_value=connection):
            result = main.delete_labio_ai_conversation("conversation-id", user_id="owner-id")
        self.assertEqual(result, {"deleted": True})
        self.assertEqual(cursor.calls[0][1], ("conversation-id", "owner-id"))
        self.assertTrue(connection.committed)

    def test_delete_other_users_conversation_is_not_found(self):
        cursor = Cursor()
        with patch.object(main, "db_connection", return_value=Connection(cursor)):
            with self.assertRaises(HTTPException) as raised:
                main.delete_labio_ai_conversation("other-id", user_id="owner-id")
        self.assertEqual(raised.exception.status_code, 404)

    def test_delete_all_scoped_to_authenticated_user(self):
        cursor = Cursor()
        with patch.object(main, "db_connection", return_value=Connection(cursor)):
            result = main.delete_all_labio_ai_conversations(user_id="owner-id")
        self.assertEqual(result, {"deleted": 2})
        self.assertEqual(cursor.calls[0][1], ("owner-id",))

    def test_continuation_removes_repeated_overlap(self):
        first = "A" * 30 + "continua exatamente aqui"
        second = "continua exatamente aqui" + " e termina."
        self.assertEqual(main._join_ai_segments([first, second]), first + " e termina.")

    def test_truncated_provider_answer_is_continued_before_charging(self):
        balance = Cursor((Decimal("5.00"),))
        write = Cursor()
        answers = iter([(Decimal("4.00"),), ("new-conversation",)])
        write.fetchone = lambda: next(answers)
        provider_results = [
            {"choices": [{"message": {"content": "Parte inicial"}, "finish_reason": "length"}]},
            {"choices": [{"message": {"content": " e parte final."}, "finish_reason": "stop"}]},
        ]
        with patch.dict(main.os.environ, {
            "LABIO_AI_ENABLED": "true", "LABIO_AI_ENDPOINT": "https://example.invalid/chat",
            "LABIO_AI_API_KEY": "test-key", "LABIO_AI_PROVIDER": "openai-compatible",
            "LABIO_AI_MAX_TOKENS": "1200",
        }), patch.object(main, "db_connection", side_effect=[Connection(balance), Connection(write)]), \
             patch.object(main, "_call_labio_ai_provider", side_effect=provider_results) as provider:
            result = main.labio_ai_chat(main.LabioAIChatRequest(message="Pergunta"), user_id="owner-id")
        self.assertEqual(result["answer"], "Parte inicial e parte final.")
        self.assertEqual(result["credits_balance"], 4.0)
        self.assertEqual(provider.call_count, 2)
        self.assertEqual(provider.call_args_list[0].args[2]["max_tokens"], 4096)
        self.assertTrue(any("INSERT INTO credit_transactions" in query for query, _ in write.calls))


if __name__ == "__main__":
    unittest.main()
