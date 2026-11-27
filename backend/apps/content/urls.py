from django.urls import path

from .views import (
    AchievementList,
    ChallengeDetail,
    ChallengeList,
    DetectiveCaseList,
    ExerciseDetail,
    ExerciseList,
    InstructionDetail,
    InstructionList,
    QuestionDetail,
    QuestionList,
    check_detective_case,
    check_question,
    detective_stages,
)

urlpatterns = [
    path("instructions/", InstructionList.as_view(), name="instruction-list"),
    path("instructions/<str:code>/", InstructionDetail.as_view(), name="instruction-detail"),
    path("exercises/", ExerciseList.as_view(), name="exercise-list"),
    path("exercises/<str:slug>/", ExerciseDetail.as_view(), name="exercise-detail"),
    path("questions/", QuestionList.as_view(), name="question-list"),
    path("questions/<str:slug>/", QuestionDetail.as_view(), name="question-detail"),
    path("questions/<str:slug>/check/", check_question, name="question-check"),
    path("detective/cases/", DetectiveCaseList.as_view(), name="detective-case-list"),
    path("detective/stages/", detective_stages, name="detective-stages"),
    path("detective/cases/<str:slug>/check/", check_detective_case, name="detective-case-check"),
    path("challenges/", ChallengeList.as_view(), name="challenge-list"),
    path("challenges/<str:slug>/", ChallengeDetail.as_view(), name="challenge-detail"),
    path("achievements/", AchievementList.as_view(), name="achievement-list"),
]
