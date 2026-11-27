from django.contrib import admin

from .models import AchievementUnlock, PlayerProfile, ProgressRecord


@admin.register(PlayerProfile)
class PlayerProfileAdmin(admin.ModelAdmin):
    list_display = ("display_name", "key", "xp", "streak", "longest_streak")
    search_fields = ("display_name", "key")


@admin.register(ProgressRecord)
class ProgressRecordAdmin(admin.ModelAdmin):
    list_display = (
        "profile",
        "content_type",
        "content_id",
        "status",
        "score",
        "created_at",
    )
    list_filter = ("status", "content_type")
    search_fields = ("profile__display_name", "content_id")


@admin.register(AchievementUnlock)
class AchievementUnlockAdmin(admin.ModelAdmin):
    list_display = ("profile", "achievement", "unlocked_at")
    search_fields = ("profile__display_name", "achievement__name")
