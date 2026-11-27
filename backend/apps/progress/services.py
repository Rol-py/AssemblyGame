"""Progression rules shared by profile and dashboard endpoints."""

from datetime import date, timedelta

from django.db.models import Count, Q

from apps.content.models import Achievement, Challenge, DetectiveCase, Exercise, Question
from .models import AchievementUnlock, PlayerProfile, ProgressRecord


def level_from_xp(xp):
    """Return (level, xp_in_level, xp_needed_for_next_level)."""
    level = 1
    remaining = max(0, int(xp))
    threshold = 100
    while remaining >= threshold:
        remaining -= threshold
        level += 1
        threshold = int(threshold * 1.25)
    return level, remaining, threshold


def get_or_create_profile(key):
    profile, _ = PlayerProfile.objects.get_or_create(key=key)
    return profile


def update_streak(profile, today=None):
    today = today or date.today()
    if profile.last_active_date == today:
        return
    yesterday = today - timedelta(days=1)
    if profile.last_active_date == yesterday:
        profile.streak += 1
    else:
        profile.streak = 1
    profile.longest_streak = max(profile.longest_streak, profile.streak)
    profile.last_active_date = today


def serialize_profile(profile):
    level, current_xp, next_xp = level_from_xp(profile.xp)
    percent = min(100, round((current_xp / next_xp) * 100)) if next_xp else 100
    return {
        "key": str(profile.key),
        "display_name": profile.display_name,
        "xp": profile.xp,
        "level": level,
        "current_level_xp": current_xp,
        "next_level_xp": next_xp,
        "level_progress_percent": percent,
        "streak": profile.streak,
        "longest_streak": profile.longest_streak,
        "joined_at": profile.created_at.isoformat(),
    }


def content_title(content_type, content_id):
    if content_type == "exercise":
        item = Exercise.objects.filter(pk=content_id).first()
        return item.title if item else f"Exercise #{content_id}"
    if content_type == "question":
        item = Question.objects.filter(pk=content_id).first()
        return item.title if item else f"Question #{content_id}"
    if content_type == "detective":
        item = DetectiveCase.objects.filter(pk=content_id).first()
        return item.title if item else f"Case #{content_id}"
    if content_type in {"challenge", "boss"}:
        item = Challenge.objects.filter(pk=content_id).first()
        return item.title if item else f"Challenge #{content_id}"
    return f"{content_type.title()} #{content_id}"


def serialize_activity(record):
    return {
        "id": record.id,
        "content_type": record.content_type,
        "content_id": record.content_id,
        "title": content_title(record.content_type, record.content_id),
        "status": record.status,
        "score": record.score,
        "time_taken_seconds": record.time_taken_seconds,
        "mode": record.metadata.get("mode", ""),
        "completed_at": record.created_at.isoformat(),
    }


def _best_mode_correct_streak(records, mode):
    """Longest run of successful attempts in one mode for this guest."""

    streak = 0
    best = 0
    for record in records.filter(metadata__mode=mode).order_by("created_at", "id"):
        if record.status == "completed" and record.metadata.get("correct", True):
            streak += 1
            best = max(best, streak)
        else:
            streak = 0
    return best


def evaluate_achievements(profile):
    """Unlock any achievements whose criteria are now satisfied."""
    unlocked = []
    records = profile.records.filter(status="completed")
    total_completions = records.count()
    mode_counts = {
        row["metadata__mode"]: row["count"]
        for row in records.values("metadata__mode").annotate(count=Count("id"))
        if row["metadata__mode"]
    }
    unlocked_codes = set(
        profile.unlocks.values_list("achievement__code", flat=True)
    )

    for achievement in Achievement.objects.all():
        if achievement.code in unlocked_codes:
            continue
        criteria = achievement.criteria or {}
        criteria_type = criteria.get("type")
        required = int(criteria.get("count", 1))
        earned = False

        if criteria_type == "completions":
            earned = total_completions >= required
        elif criteria_type == "mode_completions":
            earned = mode_counts.get(criteria.get("mode"), 0) >= required
        elif criteria_type == "mode_streak":
            earned = _best_mode_correct_streak(records, criteria.get("mode")) >= required
        elif criteria_type == "streak":
            earned = profile.streak >= required
        elif criteria_type == "xp":
            earned = profile.xp >= required

        if earned:
            unlock = AchievementUnlock.objects.create(
                profile=profile, achievement=achievement
            )
            unlocked.append(
                {
                    "code": achievement.code,
                    "name": achievement.name,
                    "tier": achievement.tier,
                    "icon": achievement.icon,
                    "xp_reward": achievement.xp_reward,
                    "unlocked_at": unlock.unlocked_at.isoformat(),
                }
            )
            profile.xp += achievement.xp_reward

    return unlocked


def get_dashboard(profile):
    from apps.content.serializers import (
        AchievementSerializer,
        ChallengeSerializer,
        ExerciseSerializer,
    )

    records = profile.records.all()
    completed = records.filter(status="completed")
    daily_challenges = Challenge.objects.filter(is_daily=True).order_by("sort_order")
    achievements = Achievement.objects.all().order_by("sort_order")
    unlocked_codes = set(
        profile.unlocks.values_list("achievement__code", flat=True)
    )

    mode_totals = {
        "mnemonic": Question.objects.filter(mode="mnemonic").count()
        + Exercise.objects.filter(mode="mnemonic").count(),
        "gamemode": Question.objects.filter(mode="gamemode").count()
        + Exercise.objects.filter(mode="gamemode").count(),
        "detective": DetectiveCase.objects.count(),
        "execution": Question.objects.filter(mode="execution").count()
        + Exercise.objects.filter(mode="execution").count(),
        "challenge": Challenge.objects.filter(mode="challenge").count(),
        "boss": Challenge.objects.filter(mode="boss").count(),
    }
    completed_modes = {
        row["metadata__mode"]: row["count"]
        for row in completed.values("metadata__mode").annotate(count=Count("id"))
        if row["metadata__mode"]
    }

    recommended = Exercise.objects.filter(mode="mnemonic").order_by("sort_order")[:3]
    if completed.filter(metadata__mode="mnemonic").count() > 2:
        recommended = Exercise.objects.filter(mode="gamemode").order_by("sort_order")[:3]

    return {
        "profile": serialize_profile(profile),
        "stats": {
            "completed_activities": completed.count(),
            "attempted_activities": records.count(),
            "exercises_completed": completed.filter(
                metadata__mode__in=["mnemonic", "gamemode", "execution"]
            ).count(),
            "detective_completed": completed.filter(metadata__mode="detective").count(),
            "challenges_completed": completed.filter(
                metadata__mode__in=["challenge", "boss"]
            ).count(),
            "daily_completed": daily_challenges.count()
            and completed.filter(
                content_type="challenge",
                content_id__in=[str(item.id) for item in daily_challenges],
            ).count()
            or 0,
            "achievements_unlocked": len(unlocked_codes),
            "achievements_total": achievements.count(),
        },
        "daily_challenges": ChallengeSerializer(daily_challenges, many=True).data,
        "recent_activity": [
            serialize_activity(record) for record in records[:6]
        ],
        "achievements": [
            {
                **AchievementSerializer(achievement).data,
                "unlocked": achievement.code in unlocked_codes,
            }
            for achievement in achievements
        ],
        "mode_stats": [
            {
                "mode": mode,
                "completed": min(completed_modes.get(mode, 0), total),
                "total": total,
            }
            for mode, total in mode_totals.items()
        ],
        "recommended_exercises": ExerciseSerializer(recommended, many=True).data,
    }
