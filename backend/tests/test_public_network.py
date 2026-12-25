import unittest
import uuid
from datetime import datetime, timezone
from unittest.mock import patch

from app import main


class FakeCursor:
    def __init__(self):
        self.query = ""
        self.now = datetime.now(timezone.utc)

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False

    def execute(self, query, *_):
        self.query = query

    def fetchall(self):
        if "FROM server_nodes" in self.query:
            if "owner_user_id = %s AS is_mine" in self.query:
                return [
                    ("srv_owned", "Servidor do pesquisador", {"os": "linux", "logical_cpus": 16, "memory_bytes": 32 * 1073741824, "gpus": [{"model": "GPU"}]}, {"cpu_threads": 8, "memory_bytes": 16 * 1073741824, "gpu_enabled": True}, "online", self.now, True),
                    ("srv_other", "Nome privado", {"os": "linux", "logical_cpus": 8, "memory_bytes": 8 * 1073741824}, {"cpu_threads": 4, "memory_bytes": 4 * 1073741824}, "online", self.now, False),
                ]
            return [
                (
                    "srv_private_id",
                    {"os": "linux", "architecture": "x86_64", "logical_cpus": 8, "memory_bytes": 16 * 1048576},
                    self.now,
                )
            ]
        if "FROM nodes" in self.query and "SELECT id," in self.query:
            if "user_id = %s AS is_mine" in self.query:
                return [(uuid.uuid4(), "Mobile pessoal", "android", "arm64", 4, 4096, "online", self.now, [], False, True)]
            return [(uuid.uuid4(), "android", "arm64", 4, 4096, "online", [], self.now, False)]
        return [("Mobile", "android", "arm64", 4, 4096, "online", [], self.now, False)]

    def fetchone(self):
        return (1, 1)


class FakeConnection:
    def __init__(self):
        self.current_cursor = FakeCursor()

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False

    def cursor(self):
        return self.current_cursor

    def commit(self):
        pass


class PublicNetworkTests(unittest.TestCase):
    @patch.object(main, "db_connection", return_value=FakeConnection())
    def test_paired_server_is_counted_once(self, _connect):
        stats = main.network_public_stats()
        self.assertEqual(stats["total"], 2)
        self.assertEqual(stats["mobile"], 1)
        self.assertEqual(stats["server"], 1)
        self.assertEqual(stats["online"], 2)

    @patch.object(main, "db_connection", return_value=FakeConnection())
    def test_public_inventory_sanitizes_server(self, _connect):
        nodes = main.network_public_nodes()
        servers = [node for node in nodes if node["device_type"] == "Server"]
        self.assertEqual(len(servers), 1)
        self.assertEqual(servers[0]["status"], "online")
        self.assertNotIn("srv_private_id", str(servers[0]))

    @patch.object(main, "db_connection", return_value=FakeConnection())
    def test_authenticated_inventory_includes_owned_server_privately(self, _connect):
        nodes = main.network_nodes(user_id="researcher")
        servers = [node for node in nodes if node["device_type"] == "Server"]
        self.assertEqual(len(servers), 2)
        owned = next(node for node in servers if node["is_mine"])
        other = next(node for node in servers if not node["is_mine"])
        self.assertEqual(owned["name"], "Servidor do pesquisador")
        self.assertEqual(owned["cpu_threads"], 8)
        self.assertEqual(owned["status"], "online")
        self.assertTrue(owned["has_gpu"])
        self.assertIsNotNone(owned["last_seen"])
        self.assertNotIn("Nome privado", str(other))
        self.assertIsNone(other["last_seen"])


if __name__ == "__main__":
    unittest.main()
