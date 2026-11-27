"""Request validation for emulator APIs."""

from rest_framework import serializers


class AssembleRequest(serializers.Serializer):
    source = serializers.CharField(allow_blank=True, required=True)
    origin = serializers.IntegerField(min_value=0, max_value=0xFFFF, required=False, default=0)


class InstructionRequest(serializers.Serializer):
    source = serializers.CharField(allow_blank=False, required=True)


class MachineRequest(serializers.Serializer):
    source = serializers.CharField(allow_blank=True, required=False, default="")
    initial_state = serializers.JSONField(required=False, default=dict)
    origin = serializers.IntegerField(min_value=0, max_value=0xFFFF, required=False, default=0)
    max_steps = serializers.IntegerField(min_value=1, max_value=100000, required=False, default=1000)
    watch_addresses = serializers.ListField(
        child=serializers.CharField(allow_blank=False),
        required=False,
        default=list,
    )


class StepRequest(serializers.Serializer):
    machine = serializers.JSONField(required=False)
    source = serializers.CharField(allow_blank=True, required=False, default="")
    initial_state = serializers.JSONField(required=False, default=dict)
    origin = serializers.IntegerField(min_value=0, max_value=0xFFFF, required=False, default=0)


class MemoryRequest(serializers.Serializer):
    machine = serializers.JSONField(required=True)
    addresses = serializers.ListField(
        child=serializers.CharField(allow_blank=False), required=False, default=list
    )
    start = serializers.CharField(required=False, allow_blank=False)
    length = serializers.IntegerField(min_value=1, max_value=4096, required=False, default=32)


class ValidateRequest(serializers.Serializer):
    source = serializers.CharField(allow_blank=True, required=False, default="")
    content_type = serializers.ChoiceField(
        choices=["exercise", "challenge", "boss"], required=False, default="challenge"
    )
    slug = serializers.CharField(required=False, allow_blank=True, default="")
    content_id = serializers.IntegerField(min_value=1, required=False, allow_null=True)
    initial_state = serializers.JSONField(required=False, default=dict)
    expected_state = serializers.JSONField(required=False, default=dict)
    constraints = serializers.JSONField(required=False, default=dict)
    origin = serializers.IntegerField(min_value=0, max_value=0xFFFF, required=False, default=0)
    max_steps = serializers.IntegerField(min_value=1, max_value=100000, required=False, default=1000)
    time_taken_seconds = serializers.IntegerField(
        min_value=0, required=False, allow_null=True, default=None
    )
