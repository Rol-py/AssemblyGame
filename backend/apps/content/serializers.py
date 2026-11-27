from rest_framework import serializers

from .models import (
    Achievement,
    Challenge,
    DetectiveCase,
    Exercise,
    Instruction,
    Question,
)


class InstructionSerializer(serializers.ModelSerializer):
    class Meta:
        model = Instruction
        fields = [
            "id",
            "code",
            "name",
            "category",
            "syntax",
            "description",
            "operands",
            "opcode",
            "byte_count",
            "cycle_count",
            "example",
            "example_result",
            "flags_affected",
            "sort_order",
        ]


class ExerciseSerializer(serializers.ModelSerializer):
    class Meta:
        model = Exercise
        fields = [
            "id",
            "slug",
            "mode",
            "title",
            "difficulty",
            "prompt",
            "question_type",
            "options",
            "hints",
            "starter_code",
            "initial_state",
            "expected_state",
            "instruction_limit",
            "instruction_code",
            "xp_reward",
            "sort_order",
        ]


class ChallengeSerializer(serializers.ModelSerializer):
    class Meta:
        model = Challenge
        fields = [
            "id",
            "slug",
            "mode",
            "title",
            "difficulty",
            "description",
            "objective",
            "starter_code",
            "initial_state",
            "expected_state",
            "time_limit_seconds",
            "instruction_limit",
            "banned_instructions",
            "allowed_instructions",
            "required_pairs",
            "max_accumulator_uses",
            "no_temporary_memory",
            "minimum_instructions",
            "explanation",
            "hints",
            "tags",
            "is_daily",
            "recommended_level",
            "xp_reward",
            "sort_order",
        ]


class QuestionSerializer(serializers.ModelSerializer):
    """Public question payload: answers and explanations are never included."""

    class Meta:
        model = Question
        fields = [
            "id",
            "slug",
            "mode",
            "question_type",
            "title",
            "difficulty",
            "prompt",
            "options",
            "hints",
            "starter_code",
            "initial_state",
            "expected_state",
            "constraints",
            "instruction_code",
            "xp_reward",
            "sort_order",
        ]


class DetectiveCaseSerializer(serializers.ModelSerializer):
    """Public case payload: answers, expected state, explanation and culprit line stay hidden."""

    class Meta:
        model = DetectiveCase
        fields = [
            "id",
            "slug",
            "stage",
            "mode",
            "title",
            "difficulty",
            "prompt",
            "source",
            "initial_state",
            "options",
            "check_type",
            "targets",
            "checkpoints",
            "error_category",
            "hints",
            "constraints",
            "time_limit_seconds",
            "xp_reward",
            "sort_order",
        ]


class AchievementSerializer(serializers.ModelSerializer):
    class Meta:
        model = Achievement
        fields = [
            "id",
            "code",
            "name",
            "description",
            "icon",
            "tier",
            "criteria",
            "xp_reward",
            "is_secret",
            "sort_order",
        ]
