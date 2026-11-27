from django.contrib import admin

from .models import Achievement, Challenge, Exercise, Instruction


@admin.register(Instruction)
class InstructionAdmin(admin.ModelAdmin):
    list_display = ("code", "name", "category", "byte_count", "cycle_count", "sort_order")
    list_filter = ("category",)
    search_fields = ("code", "name", "syntax", "description")


@admin.register(Exercise)
class ExerciseAdmin(admin.ModelAdmin):
    list_display = ("title", "mode", "difficulty", "xp_reward", "sort_order")
    list_filter = ("mode", "difficulty")
    search_fields = ("title", "slug", "prompt")


@admin.register(Challenge)
class ChallengeAdmin(admin.ModelAdmin):
    list_display = (
        "title",
        "mode",
        "difficulty",
        "is_daily",
        "recommended_level",
        "xp_reward",
    )
    list_filter = ("mode", "difficulty", "is_daily")
    search_fields = ("title", "slug", "description")


@admin.register(Achievement)
class AchievementAdmin(admin.ModelAdmin):
    list_display = ("name", "code", "tier", "xp_reward", "is_secret")
    list_filter = ("tier", "is_secret")
    search_fields = ("name", "code", "description")
