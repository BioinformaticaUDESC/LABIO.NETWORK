import unittest
import uuid
from unittest.mock import patch

from fastapi import HTTPException

from app import main


class FakeCursor:
    def __init__(self, found):
        self.found = found
        self.query = ""
        self.params = None

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False

    def execute(self, query, params):
        self.query = query
        self.params = params

    def fetchone(self):
        return (self.params[0],) if self.found else None


class FakeConnection:
    def __init__(self, found):
        self.cur = FakeCursor(found)
        self.committed = False

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False

    def cursor(self):
        return self.cur

    def commit(self):
        self.committed = True


class ResearchProjectDeleteTests(unittest.TestCase):
    def test_owner_can_soft_delete_project(self):
        project_id = uuid.uuid4()
        connection = FakeConnection(found=True)
        with patch.object(main, "db_connection", return_value=connection):
            result = main.delete_research_project(project_id, user_id="owner-1")
        self.assertEqual(result, {"deleted": True, "project_id": str(project_id)})
        self.assertTrue(connection.committed)
        self.assertIn("deleted_at = NOW()", connection.cur.query)
        self.assertIn("owner_user_id = %s", connection.cur.query)
        self.assertEqual(connection.cur.params, (str(project_id), "owner-1"))

    def test_non_owner_cannot_delete_project(self):
        connection = FakeConnection(found=False)
        with patch.object(main, "db_connection", return_value=connection):
            with self.assertRaises(HTTPException) as raised:
                main.delete_research_project(uuid.uuid4(), user_id="another-user")
        self.assertEqual(raised.exception.status_code, 404)
        self.assertFalse(connection.committed)


if __name__ == "__main__":
    unittest.main()
