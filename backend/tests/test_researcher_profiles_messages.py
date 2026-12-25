import unittest
import uuid
import asyncio
from datetime import datetime, timezone
from unittest.mock import patch

from fastapi import HTTPException

from app import main


class Cursor:
    def __init__(self, one=None, all_rows=None):
        self.one = list(one or [])
        self.all_rows = list(all_rows or [])
        self.calls = []

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False

    def execute(self, query, params):
        self.calls.append((query, params))

    def fetchone(self):
        return self.one.pop(0) if self.one else None

    def fetchall(self):
        return self.all_rows.pop(0) if self.all_rows else []


class Connection:
    def __init__(self, cursor):
        self.cur = cursor
        self.committed = False

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False

    def cursor(self):
        return self.cur

    def commit(self):
        self.committed = True


class ResearcherProfilesMessagesTests(unittest.TestCase):
    def test_public_profile_omits_email_and_credits(self):
        user_id = uuid.uuid4()
        now = datetime.now(timezone.utc)
        cursor = Cursor(
            one=[(user_id, "Pesquisadora", ["UDESC"], "Doutorado", None, None, None,
                  "Bio pública", None, now)],
            all_rows=[[("blast", now)], []],
        )
        with patch.object(main, "db_connection", return_value=Connection(cursor)):
            result = main.get_public_researcher_profile(user_id)
        self.assertEqual(result["institutions"], ["UDESC"])
        self.assertEqual(result["completed_tutorials"][0]["name"], "BLAST+")
        self.assertNotIn("email", result)
        self.assertNotIn("credits", result)
        self.assertEqual(result["bio"], "Bio pública")
        self.assertTrue(cursor.calls[2][1][1])
        self.assertIn("p.public_profile_visible = TRUE", cursor.calls[2][0])

    def test_external_link_must_match_expected_domain(self):
        with self.assertRaises(HTTPException) as raised:
            main._profile_link("https://evil.example/?next=linkedin.com", {"linkedin.com"}, "LinkedIn")
        self.assertEqual(raised.exception.status_code, 400)

    def test_photo_accepts_only_raster_formats(self):
        self.assertEqual(main._profile_photo_mime(b"\x89PNG\r\n\x1a\n1234"), "image/png")
        self.assertEqual(main._profile_photo_mime(b"\xff\xd8\xff123456789"), "image/jpeg")
        self.assertIsNone(main._profile_photo_mime(b"<svg></svg>"))

    def test_profile_photo_upload_persists_valid_image(self):
        image = b"\x89PNG\r\n\x1a\n1234"

        class UploadRequest:
            headers = {"content-length": str(len(image))}

            async def body(self):
                return image

        cursor = Cursor()
        connection = Connection(cursor)
        with patch.object(main, "db_connection", return_value=connection), patch.object(
            main, "_researcher_profile", return_value={"photo_url": "/profiles/id/photo"}
        ):
            result = asyncio.run(main.upload_my_profile_photo(UploadRequest(), user_id="user"))
        self.assertEqual(result["photo_url"], "/profiles/id/photo")
        self.assertEqual(cursor.calls[0][1], ("user", image, "image/png"))
        self.assertTrue(connection.committed)

    def test_non_owner_cannot_approve_contribution(self):
        connection = Connection(Cursor(one=[None]))
        with patch.object(main, "db_connection", return_value=connection):
            with self.assertRaises(HTTPException) as raised:
                main.review_research_project_contribution(
                    uuid.uuid4(), uuid.uuid4(),
                    main.ResearchContributionReview(decision="accepted"), user_id="other"
                )
        self.assertEqual(raised.exception.status_code, 404)
        self.assertFalse(connection.committed)

    def test_owner_approval_changes_participation_status(self):
        project_id = uuid.uuid4()
        contribution_id = uuid.uuid4()
        cursor = Cursor(one=[(project_id,), (contribution_id,)])
        connection = Connection(cursor)
        with patch.object(main, "db_connection", return_value=connection):
            result = main.review_research_project_contribution(
                project_id, contribution_id,
                main.ResearchContributionReview(decision="accepted"), user_id="owner"
            )
        self.assertEqual(result["status"], "accepted")
        self.assertTrue(connection.committed)
        self.assertEqual(cursor.calls[1][1], ("accepted", contribution_id, project_id))

    def test_project_visibility_requires_owner(self):
        connection = Connection(Cursor(one=[None]))
        with patch.object(main, "db_connection", return_value=connection):
            with self.assertRaises(HTTPException) as raised:
                main.update_research_project_public_visibility(
                    uuid.uuid4(),
                    main.ResearchProjectPublicVisibility(public_profile_visible=True),
                    user_id="other",
                )
        self.assertEqual(raised.exception.status_code, 404)
        self.assertFalse(connection.committed)

    def test_profile_update_saves_clean_public_fields(self):
        user_id = str(uuid.uuid4())
        cursor = Cursor(one=[(uuid.UUID(user_id),)])
        connection = Connection(cursor)
        body = main.ResearcherProfileUpdate(
            name="  Pesquisadora  ", institutions=[" UDESC ", "UDESC", "UFSC"],
            education_level="Doutorado", linkedin_url="https://www.linkedin.com/in/exemplo",
        )
        with patch.object(main, "db_connection", return_value=connection), patch.object(
            main, "_researcher_profile", return_value={"name": "Pesquisadora"}
        ):
            result = main.update_my_researcher_profile(body, user_id=user_id)
        self.assertEqual(result["name"], "Pesquisadora")
        self.assertTrue(connection.committed)
        self.assertEqual(cursor.calls[0][1], ("Pesquisadora", user_id))
        self.assertEqual(cursor.calls[1][1][1], ["UDESC", "UFSC"])

    def test_pilot_feedback_is_anonymous_and_computes_indices(self):
        participant_id = uuid.uuid4()
        cursor = Cursor()
        connection = Connection(cursor)
        body = main.TutorialPilotFeedbackCreate(
            participant_id=participant_id,
            prior_knowledge=2, clarity=5, content_sequence=4,
            content_amount=3, difficulty=3, visual_support=4,
            navigation=4, sample_to_fastq=5, readiness=4,
            recommendation=5, tutorial_score=23,
            tutorial_passed=True, display_context="workspace",
        )
        with patch.object(main, "db_connection", return_value=connection):
            result = main.save_tutorial_pilot_feedback(
                "sequencing-basics", body
            )
        self.assertTrue(connection.committed)
        self.assertTrue(result["received"])
        self.assertEqual(result["quality_index"], 4.4)
        self.assertEqual(result["understanding_index"], 4.5)
        params = cursor.calls[0][1]
        self.assertEqual(len(params[1]), 64)
        self.assertNotIn(str(participant_id), params)

    def test_pilot_feedback_rejects_unknown_tutorial(self):
        body = main.TutorialPilotFeedbackCreate(
            participant_id=uuid.uuid4(),
            prior_knowledge=1, clarity=3, content_sequence=3,
            content_amount=3, difficulty=3, visual_support=3,
            navigation=3, sample_to_fastq=3, readiness=3,
            recommendation=3, tutorial_score=15,
            tutorial_passed=False, display_context="tela_cheia",
        )
        with self.assertRaises(HTTPException) as raised:
            main.save_tutorial_pilot_feedback("blast", body)
        self.assertEqual(raised.exception.status_code, 404)

    def test_project_messages_are_filtered_for_current_user(self):
        project_id = uuid.uuid4()
        owner_id = uuid.uuid4()
        cursor = Cursor(one=[(owner_id,)])
        with patch.object(main, "db_connection", return_value=Connection(cursor)):
            result = main.list_research_project_messages(project_id, user_id="viewer")
        self.assertEqual(result["messages"], [])
        query, params = cursor.calls[1]
        self.assertIn("m.sender_user_id = %s OR m.recipient_user_id = %s", query)
        self.assertEqual(params, (project_id, "viewer", "viewer"))

    def test_project_owner_cannot_message_unrelated_account(self):
        project_id = uuid.uuid4()
        owner_id = str(uuid.uuid4())
        body = main.ResearchProjectMessageCreate(
            visibility="private", body="Mensagem", recipient_user_id=uuid.uuid4()
        )
        cursor = Cursor(one=[(uuid.UUID(owner_id),), (False,)])
        connection = Connection(cursor)
        with patch.object(main, "db_connection", return_value=connection):
            with self.assertRaises(HTTPException) as raised:
                main.post_research_project_message(project_id, body, user_id=owner_id)
        self.assertEqual(raised.exception.status_code, 403)
        self.assertFalse(connection.committed)

    def test_private_message_from_participant_targets_only_owner(self):
        project_id = uuid.uuid4()
        owner_id = str(uuid.uuid4())
        participant_id = str(uuid.uuid4())
        cursor = Cursor(one=[(uuid.UUID(owner_id),), (uuid.uuid4(), datetime.now(timezone.utc))])
        connection = Connection(cursor)
        body = main.ResearchProjectMessageCreate(
            visibility="private", body="Preciso conversar", recipient_user_id=uuid.uuid4()
        )
        with patch.object(main, "db_connection", return_value=connection):
            main.post_research_project_message(project_id, body, user_id=participant_id)
        self.assertTrue(connection.committed)
        self.assertEqual(cursor.calls[1][1][2], owner_id)


if __name__ == "__main__":
    unittest.main()
