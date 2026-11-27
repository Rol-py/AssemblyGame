"""Canonical learning content served to the React client."""

from django.db import models


class Instruction(models.Model):
    CATEGORY_CHOICES = [
        ("Data Transfer", "Data Transfer"),
        ("Arithmetic", "Arithmetic"),
        ("Logical", "Logical"),
        ("Branching", "Branching"),
        ("Stack Operations", "Stack Operations"),
        ("I/O Operations", "I/O Operations"),
        ("Machine Control", "Machine Control"),
    ]

    code = models.CharField(max_length=12, unique=True)
    name = models.CharField(max_length=120)
    category = models.CharField(max_length=40, choices=CATEGORY_CHOICES)
    syntax = models.CharField(max_length=160)
    description = models.TextField()
    operands = models.TextField(blank=True)
    opcode = models.CharField(max_length=80, blank=True)
    byte_count = models.CharField(max_length=40, blank=True)
    cycle_count = models.CharField(max_length=40, blank=True)
    example = models.CharField(max_length=160, blank=True)
    example_result = models.CharField(max_length=200, blank=True)
    flags_affected = models.JSONField(default=list, blank=True)
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["sort_order", "code"]

    def __str__(self):
        return self.code


class Exercise(models.Model):
    MODE_CHOICES = [
        ("mnemonic", "Mnemonic Training"),
        ("gamemode", "GameMode"),
        ("execution", "Execution Lab"),
    ]
    DIFFICULTY_CHOICES = [
        ("Beginner", "Beginner"),
        ("Intermediate", "Intermediate"),
        ("Advanced", "Advanced"),
    ]

    slug = models.SlugField(max_length=100, unique=True)
    mode = models.CharField(max_length=20, choices=MODE_CHOICES)
    title = models.CharField(max_length=160)
    difficulty = models.CharField(max_length=20, choices=DIFFICULTY_CHOICES)
    prompt = models.TextField()
    question_type = models.CharField(max_length=40, default="multiple_choice")
    options = models.JSONField(default=list, blank=True)
    answer = models.CharField(max_length=200, blank=True)
    explanation = models.TextField(blank=True)
    hints = models.JSONField(default=list, blank=True)
    starter_code = models.TextField(blank=True)
    initial_state = models.JSONField(default=dict, blank=True)
    expected_state = models.JSONField(default=dict, blank=True)
    instruction_limit = models.PositiveIntegerField(null=True, blank=True)
    instruction_code = models.CharField(max_length=12, blank=True)
    xp_reward = models.PositiveIntegerField(default=10)
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["sort_order", "slug"]

    def __str__(self):
        return self.title


class Challenge(models.Model):
    MODE_CHOICES = [
        ("challenge", "Challenge Arena"),
        ("boss", "Boss Challenge"),
    ]
    DIFFICULTY_CHOICES = [
        ("Beginner", "Beginner"),
        ("Intermediate", "Intermediate"),
        ("Advanced", "Advanced"),
    ]

    slug = models.SlugField(max_length=100, unique=True)
    mode = models.CharField(max_length=20, choices=MODE_CHOICES)
    title = models.CharField(max_length=160)
    difficulty = models.CharField(max_length=20, choices=DIFFICULTY_CHOICES)
    description = models.TextField()
    objective = models.TextField(blank=True)
    starter_code = models.TextField(blank=True)
    initial_state = models.JSONField(default=dict, blank=True)
    expected_state = models.JSONField(default=dict, blank=True)
    time_limit_seconds = models.PositiveIntegerField(null=True, blank=True)
    instruction_limit = models.PositiveIntegerField(null=True, blank=True)
    banned_instructions = models.JSONField(default=list, blank=True)
    allowed_instructions = models.JSONField(default=list, blank=True)
    required_pairs = models.JSONField(default=list, blank=True)
    max_accumulator_uses = models.PositiveIntegerField(null=True, blank=True)
    no_temporary_memory = models.BooleanField(default=False)
    minimum_instructions = models.PositiveIntegerField(null=True, blank=True)
    explanation = models.TextField(blank=True)
    hints = models.JSONField(default=list, blank=True)
    tags = models.JSONField(default=list, blank=True)
    is_daily = models.BooleanField(default=False)
    recommended_level = models.PositiveIntegerField(default=1)
    xp_reward = models.PositiveIntegerField(default=30)
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["sort_order", "slug"]

    def __str__(self):
        return self.title


class Question(models.Model):
    """Structured question-bank item whose answer is never sent before submission."""

    QUESTION_TYPE_CHOICES = [
        ("multiple_choice", "Multiple choice"),
        ("identify_function", "Identify the function"),
        ("select_mnemonic", "Select the mnemonic"),
        ("predict_register", "Predict register contents"),
        ("predict_flags", "Predict flag changes"),
        ("complete_instruction", "Complete the instruction"),
        ("find_error", "Find the error"),
        ("decimal_to_hex", "Decimal to hexadecimal"),
        ("hex_to_decimal", "Hexadecimal to decimal"),
        ("trace_execution", "Trace execution"),
        ("write_program", "Write a program"),
        ("true_false", "True or false"),
    ]
    MODE_CHOICES = [
        ("mnemonic", "Mnemonic Training"),
        ("gamemode", "GameMode"),
        ("execution", "Execution Lab"),
    ]
    DIFFICULTY_CHOICES = [
        ("Beginner", "Beginner"),
        ("Intermediate", "Intermediate"),
        ("Advanced", "Advanced"),
    ]

    slug = models.SlugField(max_length=120, unique=True)
    mode = models.CharField(max_length=20, choices=MODE_CHOICES, default="mnemonic")
    question_type = models.CharField(max_length=40, choices=QUESTION_TYPE_CHOICES)
    title = models.CharField(max_length=160)
    difficulty = models.CharField(max_length=20, choices=DIFFICULTY_CHOICES, default="Beginner")
    prompt = models.TextField()
    options = models.JSONField(default=list, blank=True)
    answer = models.JSONField(default=dict, blank=True)
    explanation = models.TextField(blank=True)
    hints = models.JSONField(default=list, blank=True)
    starter_code = models.TextField(blank=True)
    initial_state = models.JSONField(default=dict, blank=True)
    expected_state = models.JSONField(default=dict, blank=True)
    constraints = models.JSONField(default=dict, blank=True)
    instruction_code = models.CharField(max_length=12, blank=True)
    xp_reward = models.PositiveIntegerField(default=10)
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["sort_order", "slug"]

    def __str__(self):
        return self.title


class DetectiveCase(models.Model):
    """Structured case file for the Instruction Detective game mode."""

    STAGE_CHOICES = [
        (1, "Instruction Identification"),
        (2, "Find the Culprit"),
        (3, "Predict the Processor"),
        (4, "Execution Detective"),
        (5, "Master Detective"),
    ]
    DIFFICULTY_CHOICES = [
        ("Beginner", "Beginner"),
        ("Intermediate", "Intermediate"),
        ("Advanced", "Advanced"),
    ]

    slug = models.SlugField(max_length=120, unique=True)
    stage = models.PositiveIntegerField(choices=STAGE_CHOICES)
    mode = models.CharField(max_length=20, default="detective")
    title = models.CharField(max_length=160)
    difficulty = models.CharField(max_length=20, choices=DIFFICULTY_CHOICES, default="Beginner")
    prompt = models.TextField()
    source = models.TextField(blank=True)
    initial_state = models.JSONField(default=dict, blank=True)
    options = models.JSONField(default=list, blank=True)
    # Answers, corrections and explanations are intentionally never serialized
    # until a submission has been checked.
    answer = models.JSONField(default=dict, blank=True)
    check_type = models.CharField(
        max_length=20,
        choices=[
            ("options", "Answer options"),
            ("culprit", "Find the culprit"),
            ("prediction", "Predict processor state"),
            ("checkpoints", "Step-by-step investigation"),
        ],
        default="options",
    )
    targets = models.JSONField(default=list, blank=True)
    checkpoints = models.JSONField(default=list, blank=True)
    culprit_line = models.PositiveIntegerField(null=True, blank=True)
    error_category = models.CharField(max_length=60, blank=True)
    correction = models.TextField(blank=True)
    expected_state = models.JSONField(default=dict, blank=True)
    explanation = models.TextField(blank=True)
    hints = models.JSONField(default=list, blank=True)
    constraints = models.JSONField(default=dict, blank=True)
    time_limit_seconds = models.PositiveIntegerField(null=True, blank=True)
    xp_reward = models.PositiveIntegerField(default=15)
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["stage", "sort_order", "slug"]

    def __str__(self):
        return self.title


class Achievement(models.Model):
    TIER_CHOICES = [
        ("bronze", "Bronze"),
        ("silver", "Silver"),
        ("gold", "Gold"),
    ]

    code = models.CharField(max_length=60, unique=True)
    name = models.CharField(max_length=120)
    description = models.TextField()
    icon = models.CharField(max_length=60, default="Trophy")
    tier = models.CharField(max_length=20, choices=TIER_CHOICES)
    criteria = models.JSONField(default=dict)
    xp_reward = models.PositiveIntegerField(default=0)
    is_secret = models.BooleanField(default=False)
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["sort_order", "code"]

    def __str__(self):
        return self.name
