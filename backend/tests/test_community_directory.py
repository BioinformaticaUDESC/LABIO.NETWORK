import unittest
import uuid
from datetime import datetime, timezone
from unittest.mock import patch

from app import main


class Cursor:
    def __init__(self, member_id, name="Ana"):
        self.member_id = member_id
        self.name = name
        self.one = iter([(2, 0, 1)])
        self.calls = []

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False

    def execute(self, query, params=None):
        self.calls.append((query, params))

    def fetchone(self):
        return next(self.one)

    def fetchall(self):
        if "SELECT u.id, u.name" in self.calls[-1][0]:
            return [(self.member_id, self.name, ["UDESC"], "Doutorado", "Pesquisa em genômica", "image/png", datetime.now(timezone.utc), 1)]
        return [("UDESC", 1)]


class Connection:
    def __init__(self, cursor):
        self._cursor = cursor

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False

    def cursor(self):
        return self._cursor


class CommunityDirectoryTests(unittest.TestCase):
    def test_directory_contains_only_profile_fields_and_clamps_page_size(self):
        member_id = uuid.uuid4()
        cursor = Cursor(member_id)
        with patch.object(main, "db_connection", return_value=Connection(cursor)):
            result = main.community_directory(search=" UDESC ", offset=-3, limit=100, user_id="viewer")
        self.assertEqual(result["member_count"], 2)
        self.assertEqual(result["members"][0]["name"], "Ana")
        self.assertEqual(result["members"][0]["institutions"], ["UDESC"])
        self.assertNotIn("email", result["members"][0])
        self.assertNotIn("credits", result["members"][0])
        self.assertEqual(len(cursor.calls), 3)
        self.assertEqual(cursor.calls[1][1][-2:], (48, 0))

    def test_email_shaped_account_name_is_not_disclosed(self):
        cursor = Cursor(uuid.uuid4(), "person@example.org")
        with patch.object(main, "db_connection", return_value=Connection(cursor)):
            result = main.community_directory(user_id="viewer")
        self.assertEqual(result["members"][0]["name"], "Pesquisador(a) LABIO")


if __name__ == "__main__":
    unittest.main()
