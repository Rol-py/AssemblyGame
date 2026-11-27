"""Load canonical JSON content into the database.

Run with: python manage.py seed_content
"""

import json
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand

from apps.content.models import Achievement, Challenge, Exercise, Instruction, Question


class Command(BaseCommand):
    help = "Seed instructions, exercises, challenges, and achievements from content_data JSON files."

    def add_arguments(self, parser):
        parser.add_argument(
            "--clear",
            action="store_true",
            help="Delete existing content rows before seeding.",
        )

    def load(self, filename):
        path = Path(settings.CONTENT_DATA_DIR) / filename
        with path.open("r", encoding="utf-8") as handle:
            return json.load(handle)

    def handle(self, *args, **options):
        if options["clear"]:
            for model in (Achievement, Challenge, Exercise, Instruction, Question):
                model.objects.all().delete()
            self.stdout.write(self.style.WARNING("Existing content cleared."))

        data_dir = Path(settings.CONTENT_DATA_DIR)
        if not data_dir.exists():
            self.stderr.write(self.style.ERROR(f"Missing content directory: {data_dir}"))
            return

        counts = {}

        instructions = self.load("instructions.json")
        for item in instructions:
            Instruction.objects.update_or_create(
                code=item["code"],
                defaults=item,
            )
        counts["instructions"] = len(instructions)

        exercises = self.load("exercises.json")
        for item in exercises:
            Exercise.objects.update_or_create(
                slug=item["slug"],
                defaults=item,
            )
        counts["exercises"] = len(exercises)

        questions_path = Path(settings.CONTENT_DATA_DIR) / "questions.json"
        if questions_path.exists():
            questions = self.load("questions.json")
            for item in questions:
                Question.objects.update_or_create(
                    slug=item["slug"],
                    defaults=item,
                )
            counts["questions"] = len(questions)

        challenges = self.load("challenges.json")
        for item in challenges:
            Challenge.objects.update_or_create(
                slug=item["slug"],
                defaults=item,
            )
        counts["challenges"] = len(challenges)

        achievements = self.load("achievements.json")
        for item in achievements:
            Achievement.objects.update_or_create(
                code=item["code"],
                defaults=item,
            )
        counts["achievements"] = len(achievements)

        self.stdout.write(
            self.style.SUCCESS(
                "Content seeded: "
                + ", ".join(f"{key}={value}" for key, value in counts.items())
            )
        )
