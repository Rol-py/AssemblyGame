from django.urls import path

from .views import (
    assemble_view,
    execute_view,
    instruction_schema_view,
    instruction_view,
    memory_view,
    step_view,
    validate_view,
)

urlpatterns = [
    path("assemble/", assemble_view, name="emulator-assemble"),
    path("instruction-schemas/", instruction_schema_view, name="emulator-instruction-schemas"),
    path("instruction/", instruction_view, name="emulator-instruction"),
    path("execute/", execute_view, name="emulator-execute"),
    path("step/", step_view, name="emulator-step"),
    path("memory/", memory_view, name="emulator-memory"),
    path("validate/", validate_view, name="emulator-validate"),
]
