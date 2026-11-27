"""Guest player progress. No accounts, passwords, or login are used."""

from django.db import models


class PlayerProfile(models.Model):
    key = models.UUIDField(unique=True, editable=False)
    display_name = models.CharField(max_length=60, default="Commander")
    xp = models.PositiveIntegerField(default=0)
    streak = models.PositiveIntegerField(default=0)
    longest_streak = models.PositiveIntegerField(default=0)
    last_active_date = models.DateField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"{self.display_name} ({self.key})"


class ProgressRecord(models.Model):
    STATUS_CHOICES = [
        ("attempted", "Attempted"),
        ("completed", "Completed"),
    ]

    profile = models.ForeignKey(
        PlayerProfile, on_delete=models.CASCADE, related_name="records"
    )
    content_type = models.CharField(max_length=20)
    content_id = models.CharField(max_length=100)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES)
    score = models.PositiveIntegerField(default=0)
    time_taken_seconds = models.PositiveIntegerField(null=True, blank=True)
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["profile", "content_type", "content_id"]),
            models.Index(fields=["profile", "-created_at"]),
        ]


class AchievementUnlock(models.Model):
    profile = models.ForeignKey(
        PlayerProfile, on_delete=models.CASCADE, related_name="unlocks"
    )
    achievement = models.ForeignKey(
        "content.Achievement", on_delete=models.CASCADE, related_name="unlocks"
    )
    unlocked_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-unlocked_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["profile", "achievement"], name="unique_achievement_unlock"
            )
        ]
