"""Guest profile, progress tracking, and dashboard endpoints."""

import uuid

from django.db import transaction
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.content.models import Challenge, DetectiveCase, Exercise, Question
from .models import ProgressRecord
from .serializers import AttemptSerializer, PlayerProfileSerializer
from .services import (
    evaluate_achievements,
    get_dashboard,
    get_or_create_profile,
    serialize_profile,
    update_streak,
)


def resolve_key(request):
    raw = (
        request.query_params.get("key")
        or request.headers.get("X-Profile-Key")
        or ""
    ).strip()
    try:
        return uuid.UUID(raw)
    except (ValueError, AttributeError, TypeError):
        return None


class ProfileView(APIView):
    def get(self, request):
        key = resolve_key(request)
        if not key:
            return Response(
                {"detail": "A valid guest profile key is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        profile = get_or_create_profile(key)
        return Response(serialize_profile(profile))

    def patch(self, request):
        key = resolve_key(request)
        if not key:
            return Response(
                {"detail": "A valid guest profile key is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        profile = get_or_create_profile(key)
        serializer = PlayerProfileSerializer(
            profile, data=request.data, partial=True
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serialize_profile(profile))


class DashboardView(APIView):
    def get(self, request):
        key = resolve_key(request)
        if not key:
            return Response(
                {"detail": "A valid guest profile key is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        profile = get_or_create_profile(key)
        return Response(get_dashboard(profile))


class RecordAttemptView(APIView):
    def post(self, request):
        key = resolve_key(request)
        if not key:
            return Response(
                {"detail": "A valid guest profile key is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = AttemptSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        content_type = data["content_type"]
        content_id = data["content_id"]

        if content_type == "exercise":
            content = Exercise.objects.filter(pk=content_id).first()
        elif content_type == "question":
            content = Question.objects.filter(pk=content_id).first()
        elif content_type == "detective":
            content = DetectiveCase.objects.filter(pk=content_id).first()
        else:
            content = Challenge.objects.filter(pk=content_id).first()
        if not content:
            return Response(
                {"detail": "Content item not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        with transaction.atomic():
            profile = get_or_create_profile(key)
            is_completed = data["status"] == "completed"
            first_completion = is_completed and not profile.records.filter(
                content_type=content_type,
                content_id=str(content_id),
                status="completed",
            ).exists()

            metadata = dict(data.get("metadata") or {})
            metadata.setdefault("mode", content.mode)
            metadata.setdefault("title", content.title)

            ProgressRecord.objects.create(
                profile=profile,
                content_type=content_type,
                content_id=str(content_id),
                status=data["status"],
                score=data.get("score", 0),
                time_taken_seconds=data.get("time_taken_seconds"),
                metadata=metadata,
            )

            xp_awarded = (
                int(content.xp_reward) + int(data.get("bonus_xp", 0))
                if first_completion
                else 0
            )
            profile.xp += xp_awarded
            update_streak(profile)
            newly_unlocked = evaluate_achievements(profile)
            profile.save()

            return Response(
                {
                    "profile": serialize_profile(profile),
                    "xp_awarded": xp_awarded,
                    "newly_unlocked": newly_unlocked,
                    "dashboard": get_dashboard(profile),
                },
                status=status.HTTP_201_CREATED,
            )
