import unittest
from datetime import date, datetime, timezone
from decimal import Decimal
from unittest.mock import patch

from app import main


class AnalyticsCursor:
    def __init__(self):
        self.queries = []
        self.position = 0
        self.day = date.today()
        self.month = self.day.replace(day=1)

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False

    def execute(self, query, params=None):
        self.queries.append((query, params))
        self.position += 1

    def fetchone(self):
        return {
            1: (Decimal("78.85"),),
            2: (Decimal("125.85"), Decimal("47")),
            3: (Decimal("3"), 3, Decimal("44"), Decimal("12"), Decimal("100")),
            4: (2, 1),
            5: (4, 3, Decimal("8.5")),
            6: (Decimal("6.25"),),
        }[self.position]

    def fetchall(self):
        return {
            7: [("blastn", 4, 3, Decimal("8.5"), Decimal("44"))],
            8: [(self.day, 1, Decimal("2.5"))],
            9: [(self.day, Decimal("1.25"))],
            10: [(self.day, Decimal("0"), Decimal("1"), Decimal("1"))],
            11: [(self.month, Decimal("12"), Decimal("47"), Decimal("3"), 3)],
            12: [(self.month, 3, Decimal("8.5"))],
            13: [(self.month, Decimal("6.25"))],
            14: [(self.month,)],
            15: [(datetime.now(timezone.utc), Decimal("-1"), "ai_charge", "Consulta à LABIO AI")],
            16: [(self.day,)],
        }[self.position]


class AnalyticsConnection:
    def __init__(self, cursor):
        self._cursor = cursor

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False

    def cursor(self):
        return self._cursor


class UsageAnalyticsTests(unittest.TestCase):
    def test_credit_breakdown_monthly_history_and_completed_hours(self):
        cursor = AnalyticsCursor()
        with patch.object(main, "db_connection", return_value=AnalyticsConnection(cursor)):
            result = main.get_my_usage_analytics(user_id="researcher-id")
        self.assertEqual(result["ai_credits_spent"], 3)
        self.assertEqual(result["compute_credits_spent"], 44)
        self.assertEqual(result["friends_invited"], 2)
        self.assertEqual(result["friends_qualified"], 1)
        self.assertEqual(result["timeline"][0]["compute_hours_contributed"], 1.25)
        self.assertEqual(result["monthly_history"][0]["ai_requests"], 3)
        self.assertEqual(result["recent_transactions"][0]["transaction_type"], "ai_charge")
        self.assertTrue(all("COALESCE(completed_at, NOW())" not in query for query, _ in cursor.queries))
        self.assertTrue(all(params == ("researcher-id",) for query, params in cursor.queries if params))


if __name__ == "__main__":
    unittest.main()
