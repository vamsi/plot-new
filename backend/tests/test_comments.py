"""Tests for task comments, timeline pagination, and reactions."""
import uuid
from datetime import timedelta

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.base import utcnow
from app.models.enum import ActivityType, AuthorType, ContentType
from app.models.task import Task, TaskActivity
from app.models.task_comment import TaskComment
from app.models.user.user import User
from tests.conftest import auth_headers


async def _create_comment_via_api(
    client: AsyncClient,
    task_id: uuid.UUID,
    user: User,
    **overrides,
) -> dict:
    payload = {"body": "Hello world", **overrides}
    response = await client.post(
        f"/api/tasks/{task_id}/comments",
        json=payload,
        headers=auth_headers(user),
    )
    assert response.status_code == 201, response.text
    return response.json()


class TestCreateComment:
    async def test_owner_can_create_comment(
        self,
        client: AsyncClient,
        test_user: User,
        test_task: Task,
    ):
        response = await client.post(
            f"/api/tasks/{test_task.id}/comments",
            json={"body": "Ship it"},
            headers=auth_headers(test_user),
        )

        assert response.status_code == 201
        body = response.json()
        assert body["body"] == "Ship it"
        assert body["task_id"] == str(test_task.id)
        assert body["author_type"] == "user"

    async def test_viewer_cannot_create_comment(
        self,
        client: AsyncClient,
        other_user: User,
        test_task: Task,
        viewer_collaborator,
    ):
        response = await client.post(
            f"/api/tasks/{test_task.id}/comments",
            json={"body": "I should not be able to comment"},
            headers=auth_headers(other_user),
        )

        assert response.status_code == 404

    async def test_create_comment_rejects_non_member_mentions(
        self,
        client: AsyncClient,
        test_user: User,
        other_user: User,
        test_task: Task,
    ):
        response = await client.post(
            f"/api/tasks/{test_task.id}/comments",
            json={
                "body": "Pinging someone external",
                "mentioned_user_ids": [str(other_user.id)],
            },
            headers=auth_headers(test_user),
        )

        assert response.status_code == 400
        detail = response.json()["detail"]
        assert detail["error"] == "invalid_mentions"

    async def test_comment_activity_stores_real_comment_id(
        self,
        client: AsyncClient,
        db: AsyncSession,
        test_user: User,
        test_task: Task,
    ):
        comment = await _create_comment_via_api(client, test_task.id, test_user, body="Track me")

        activity_result = await db.execute(
            select(TaskActivity)
            .where(
                TaskActivity.task_id == test_task.id,
                TaskActivity.activity_type == ActivityType.COMMENT_ADDED,
            )
            .order_by(TaskActivity.created_at.desc())
            .limit(1)
        )
        activity = activity_result.scalar_one()

        assert activity.extra_data["comment_id"] == comment["id"]


class TestReplies:
    async def test_get_comment_includes_replies(
        self,
        client: AsyncClient,
        test_user: User,
        test_task: Task,
    ):
        parent = await _create_comment_via_api(client, test_task.id, test_user, body="Top level")
        await _create_comment_via_api(
            client,
            test_task.id,
            test_user,
            body="Nested reply",
            parent_comment_id=parent["id"],
        )

        response = await client.get(
            f"/api/comments/{parent['id']}",
            headers=auth_headers(test_user),
        )

        assert response.status_code == 200
        body = response.json()
        assert body["reply_count"] == 1
        assert len(body["replies"]) == 1
        assert body["replies"][0]["body"] == "Nested reply"
        assert body["replies"][0]["parent_comment_id"] == parent["id"]


class TestTimeline:
    async def test_timeline_empty_task_returns_empty_entries(
        self,
        client: AsyncClient,
        test_user: User,
        test_task: Task,
    ):
        response = await client.get(
            f"/api/tasks/{test_task.id}/timeline",
            headers=auth_headers(test_user),
        )

        assert response.status_code == 200
        body = response.json()
        assert body["entries"] == []
        assert body["has_more"] is False
        assert body["next_cursor"] is None

    async def test_timeline_paginates_older_entries(
        self,
        client: AsyncClient,
        db: AsyncSession,
        test_user: User,
        test_task: Task,
    ):
        base_time = utcnow() - timedelta(minutes=5)

        activity = TaskActivity(
            id=uuid.uuid4(),
            task_id=test_task.id,
            user_id=test_user.id,
            activity_type=ActivityType.UPDATED,
            description="Oldest activity",
            created_at=base_time,
            updated_at=base_time,
        )
        middle_comment = TaskComment(
            id=uuid.uuid4(),
            task_id=test_task.id,
            user_id=test_user.id,
            body="Middle",
            author_type=AuthorType.USER,
            content_type=ContentType.TEXT,
            mentioned_user_ids=[],
            mentions_agent=False,
            created_at=base_time + timedelta(minutes=1),
            updated_at=base_time + timedelta(minutes=1),
        )
        newest_comment = TaskComment(
            id=uuid.uuid4(),
            task_id=test_task.id,
            user_id=test_user.id,
            body="Newest",
            author_type=AuthorType.USER,
            content_type=ContentType.TEXT,
            mentioned_user_ids=[],
            mentions_agent=False,
            created_at=base_time + timedelta(minutes=2),
            updated_at=base_time + timedelta(minutes=2),
        )
        db.add_all([activity, middle_comment, newest_comment])
        await db.commit()

        first_page = await client.get(
            f"/api/tasks/{test_task.id}/timeline?limit=2",
            headers=auth_headers(test_user),
        )
        assert first_page.status_code == 200
        first_body = first_page.json()
        assert [entry["id"] for entry in first_body["entries"]] == [
            str(middle_comment.id),
            str(newest_comment.id),
        ]
        assert first_body["has_more"] is True
        assert first_body["next_cursor"]

        second_page = await client.get(
            f"/api/tasks/{test_task.id}/timeline",
            params={"limit": 2, "cursor": first_body["next_cursor"]},
            headers=auth_headers(test_user),
        )
        assert second_page.status_code == 200
        second_body = second_page.json()
        assert [entry["id"] for entry in second_body["entries"]] == [str(activity.id)]
        assert second_body["has_more"] is False


class TestReactions:
    async def test_toggle_reaction_twice_returns_to_empty(
        self,
        client: AsyncClient,
        test_user: User,
        test_task: Task,
    ):
        comment = await _create_comment_via_api(client, test_task.id, test_user, body="React to me")

        add_response = await client.post(
            f"/api/comments/{comment['id']}/reactions",
            json={"emoji": "👍"},
            headers=auth_headers(test_user),
        )
        assert add_response.status_code == 200
        assert add_response.json()[0]["emoji"] == "👍"
        assert add_response.json()[0]["count"] == 1
        assert add_response.json()[0]["has_reacted"] is True

        remove_response = await client.post(
            f"/api/comments/{comment['id']}/reactions",
            json={"emoji": "👍"},
            headers=auth_headers(test_user),
        )
        assert remove_response.status_code == 200
        assert remove_response.json() == []

    async def test_viewer_cannot_toggle_reaction(
        self,
        client: AsyncClient,
        test_user: User,
        other_user: User,
        test_task: Task,
        viewer_collaborator,
    ):
        comment = await _create_comment_via_api(client, test_task.id, test_user, body="Reaction target")

        response = await client.post(
            f"/api/comments/{comment['id']}/reactions",
            json={"emoji": "🔥"},
            headers=auth_headers(other_user),
        )

        assert response.status_code == 404


class TestAgentCommentDeletion:
    async def test_non_owner_cannot_delete_agent_comment(
        self,
        client: AsyncClient,
        db: AsyncSession,
        test_task: Task,
        other_user: User,
        collaborator,
    ):
        agent_comment = TaskComment(
            id=uuid.uuid4(),
            task_id=test_task.id,
            user_id=other_user.id,
            body="Agent says hello",
            author_type=AuthorType.AGENT,
            content_type=ContentType.AGENT_UPDATE,
            mentioned_user_ids=[],
            mentions_agent=False,
        )
        db.add(agent_comment)
        await db.commit()

        response = await client.delete(
            f"/api/comments/{agent_comment.id}",
            headers=auth_headers(other_user),
        )

        assert response.status_code == 403
