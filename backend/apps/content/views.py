"""Read-only content endpoints and authoritative question checking."""

from django.db.models import Q
from rest_framework import generics, status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from apps.emulator.machine import Machine, parse_content_number
from apps.emulator.validation import check_constraints, compare_state

from .models import (
    Achievement,
    Challenge,
    DetectiveCase,
    Exercise,
    Instruction,
    Question,
)
from .serializers import (
    AchievementSerializer,
    ChallengeSerializer,
    DetectiveCaseSerializer,
    ExerciseSerializer,
    InstructionSerializer,
    QuestionSerializer,
)
from .services import answers_match, check_detective_case as evaluate_detective_case


class InstructionList(generics.ListAPIView):
    serializer_class = InstructionSerializer
    queryset = Instruction.objects.all()

    def get_queryset(self):
        queryset = super().get_queryset()
        search = self.request.query_params.get("search", "").strip()
        category = self.request.query_params.get("category", "").strip()
        if search:
            queryset = queryset.filter(
                Q(code__icontains=search)
                | Q(name__icontains=search)
                | Q(description__icontains=search)
                | Q(syntax__icontains=search)
            )
        if category:
            queryset = queryset.filter(category=category)
        return queryset


class InstructionDetail(generics.RetrieveAPIView):
    serializer_class = InstructionSerializer
    queryset = Instruction.objects.all()
    lookup_field = "code"


class ExerciseList(generics.ListAPIView):
    serializer_class = ExerciseSerializer
    queryset = Exercise.objects.all()

    def get_queryset(self):
        queryset = super().get_queryset()
        mode = self.request.query_params.get("mode", "").strip()
        difficulty = self.request.query_params.get("difficulty", "").strip()
        question_type = self.request.query_params.get("question_type", "").strip()
        if mode:
            queryset = queryset.filter(mode=mode)
        if difficulty:
            queryset = queryset.filter(difficulty=difficulty)
        if question_type:
            queryset = queryset.filter(question_type=question_type)
        return queryset


class ExerciseDetail(generics.RetrieveAPIView):
    serializer_class = ExerciseSerializer
    queryset = Exercise.objects.all()
    lookup_field = "slug"


class ChallengeList(generics.ListAPIView):
    serializer_class = ChallengeSerializer
    queryset = Challenge.objects.all()

    def get_queryset(self):
        queryset = super().get_queryset()
        mode = self.request.query_params.get("mode", "").strip()
        daily = self.request.query_params.get("daily", "").strip().lower()
        if mode:
            queryset = queryset.filter(mode=mode)
        if daily in {"true", "1", "yes"}:
            queryset = queryset.filter(is_daily=True)
        return queryset


class ChallengeDetail(generics.RetrieveAPIView):
    serializer_class = ChallengeSerializer
    queryset = Challenge.objects.all()
    lookup_field = "slug"


class QuestionList(generics.ListAPIView):
    serializer_class = QuestionSerializer
    queryset = Question.objects.all()

    def get_queryset(self):
        queryset = super().get_queryset()
        params = self.request.query_params
        for field in ("mode", "difficulty", "question_type"):
            value = params.get(field, "").strip()
            if value:
                queryset = queryset.filter(**{field: value})
        return queryset


class QuestionDetail(generics.RetrieveAPIView):
    serializer_class = QuestionSerializer
    queryset = Question.objects.all()
    lookup_field = "slug"


class DetectiveCaseList(generics.ListAPIView):
    """Public case files: answers, corrections and explanations stay server-side."""

    serializer_class = DetectiveCaseSerializer
    queryset = DetectiveCase.objects.all()

    def get_queryset(self):
        queryset = super().get_queryset()
        stage = self.request.query_params.get("stage", "").strip()
        difficulty = self.request.query_params.get("difficulty", "").strip()
        if stage:
            queryset = queryset.filter(stage=stage)
        if difficulty:
            queryset = queryset.filter(difficulty=difficulty)
        return queryset


@api_view(["GET"])
def detective_stages(request):
    return Response({
        "ok": True,
        "stages": [
            {"stage": value, "label": label}
            for value, label in DetectiveCase.STAGE_CHOICES
        ],
    })


@api_view(["POST"])
def check_detective_case(request, slug):
    """Check an Instruction Detective submission through the shared emulator."""

    try:
        case = DetectiveCase.objects.get(slug=slug)
    except DetectiveCase.DoesNotExist:
        return Response({"detail": "Case not found."}, status=status.HTTP_404_NOT_FOUND)
    return Response(evaluate_detective_case(case, request.data))


@api_view(["POST"])
def check_question(request, slug):
    """Check a submitted answer using the emulator where execution matters."""

    try:
        question = Question.objects.get(slug=slug)
    except Question.DoesNotExist:
        return Response({"detail": "Question not found."}, status=status.HTTP_404_NOT_FOUND)

    submitted = request.data.get("answer")
    source = request.data.get("source")
    failures: list[str] = []
    state_payload = None
    trace: list = []

    execution_types = {
        "predict_register", "predict_flags", "trace_execution", "write_program",
    }

    if question.question_type in execution_types or (isinstance(source, str) and source.strip()):
        program_source = source if isinstance(source, str) and source.strip() else question.starter_code
        machine = Machine.from_source(
            program_source,
            question.initial_state or {},
            (question.constraints or {}).get("origin", 0),
        )
        if not machine.error:
            machine.run(int((question.constraints or {}).get("max_steps", 1000)))
        comparison = compare_state(machine, question.expected_state or {})
        constraints = check_constraints(program_source, question.constraints or {})
        failures = comparison["failures"] + constraints["failures"]
        correct = not failures and not machine.error
        if question.question_type in {"predict_register", "predict_flags", "trace_execution"}:
            expected_answer = question.answer
            if isinstance(expected_answer, dict) and "value" in expected_answer:
                expected_answer = expected_answer["value"]
            if submitted in (None, "") or not answers_match(submitted, expected_answer):
                failures.append("Your prediction does not match the executed result.")
                correct = False
        state_payload = machine.serialize(include_trace=False)
        trace = machine.serialize(include_trace=True).get("trace", [])
    else:
        expected = question.answer
        if isinstance(expected, dict) and "value" in expected:
            expected = expected["value"]
        correct = answers_match(submitted, expected)
        if not correct:
            failures.append("The submitted answer does not match the expected result.")

    return Response({
        "ok": correct,
        "correct": correct,
        "explanation": question.explanation,
        "correctAnswer": question.answer,
        "failures": failures,
        "state": state_payload,
        "trace": trace,
        "xpReward": question.xp_reward,
    })


class AchievementList(generics.ListAPIView):
    serializer_class = AchievementSerializer
    queryset = Achievement.objects.all()
