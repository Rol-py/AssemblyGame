from rest_framework import serializers

from .models import PlayerProfile, ProgressRecord


class PlayerProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = PlayerProfile
        fields = ["key", "display_name", "xp", "streak", "longest_streak"]
        read_only_fields = ["key", "xp", "streak", "longest_streak"]


class AttemptSerializer(serializers.Serializer):
    content_type = serializers.ChoiceField(choices=["exercise", "question", "challenge"])
    content_id = serializers.IntegerField(min_value=1)
    status = serializers.ChoiceField(choices=["attempted", "completed"], default="attempted")
    score = serializers.IntegerField(min_value=0, default=0)
    time_taken_seconds = serializers.IntegerField(min_value=0, allow_null=True, required=False)
    metadata = serializers.JSONField(default=dict)
