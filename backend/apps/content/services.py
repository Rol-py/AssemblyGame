"""Authoritative checking services for structured learning content."""

from __future__ import annotations

import json

from apps.emulator.assembler import assemble
from apps.emulator.machine import Machine
from apps.emulator.validation import (
    check_constraints,
    compare_prediction,
    compare_state,
)


def normalize_answer(value):
    """Canonicalise learner answers so 5CH, 0x5c and 5c all compare equal."""

    if isinstance(value, dict):
        return json.dumps(
            {str(key).upper(): normalize_answer(item) for key, item in sorted(value.items())},
            sort_keys=True,
        )
    if isinstance(value, list):
        return [normalize_answer(item) for item in value]
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return str(value).strip()
    if value is None:
        return None
    text = str(value).strip().upper().replace(" ", "")
    if text.startswith("0X"):
        text = text[2:]
    if text.endswith("H") and all(character in "0123456789ABCDEF" for character in text[:-1]):
        text = text[:-1]
    return text


def answers_match(submitted, expected) -> bool:
    return normalize_answer(submitted) == normalize_answer(expected)


def unwrap_answer(value):
    if isinstance(value, dict) and "value" in value:
        return value["value"]
    return value


def _machine_for_case(case, source=None):
    program_source = source if isinstance(source, str) and source.strip() else case.source
    constraints = case.constraints or {}
    machine = Machine.from_source(
        program_source,
        case.initial_state or {},
        constraints.get("origin", 0),
    )
    return machine, constraints


def _prediction_dict(submitted, targets):
    if isinstance(submitted, dict):
        return submitted
    if targets and len(targets) == 1:
        return {str(targets[0]): submitted}
    return {"value": submitted}


def _checkpoint_answer(submitted, step):
    if not isinstance(submitted, dict):
        return {}
    for key in (str(step), step, f"step_{step}"):
        if key in submitted:
            return submitted[key]
    answers = submitted.get("checkpoints")
    if isinstance(answers, dict):
        for key in (str(step), step):
            if key in answers:
                return answers[key]
    if isinstance(answers, list) and 0 < step <= len(answers):
        return answers[step - 1]
    return {}


def check_detective_case(case, payload=None) -> dict:
    """Evaluate one Instruction Detective case with the shared 8085 engine."""

    payload = payload or {}
    submitted = payload.get("answer")
    source = payload.get("source")
    failures: list[str] = []
    state_payload = None
    trace: list = []
    actual: dict = {}
    checkpoint_results: dict = {}
    assembler_errors: list[str] = []

    if case.check_type == "culprit":
        selected = submitted
        if isinstance(submitted, dict):
            selected = (
                submitted.get("line")
                if submitted.get("line") is not None
                else submitted.get("selectedLine")
                if submitted.get("selectedLine") is not None
                else submitted.get("value")
            )
        try:
            selected_line = int(str(selected).strip())
        except (TypeError, ValueError):
            selected_line = None
        if selected_line is None:
            failures.append("Select a suspicious instruction line.")
        elif selected_line != case.culprit_line:
            failures.append(
                f"Line {selected_line} is not the culprit. Investigate the operand rules again."
            )
        program = assemble(case.source or "")
        assembler_errors = list(program.errors)
        correct = not failures
        reveal = {
            "line": case.culprit_line,
            "correction": case.correction,
            "errorCategory": case.error_category,
        }
    elif case.check_type == "options":
        expected = unwrap_answer(case.answer)
        correct = answers_match(unwrap_answer(submitted), expected)
        if not correct:
            failures.append("That explanation does not match the instruction's behaviour.")
        reveal = case.answer or {}
    else:
        machine, constraints = _machine_for_case(case, source)
        max_steps = int(constraints.get("max_steps", 1000))
        state_integrity = {"ok": True, "failures": []}

        if case.check_type == "prediction":
            if machine.error:
                failures.append(machine.error)
            else:
                machine.run(max_steps)
                prediction = _prediction_dict(submitted, case.targets)
                prediction_check = compare_prediction(machine, prediction, case.targets)
                failures.extend(prediction_check["failures"])
                actual = prediction_check["actual"]
                state_integrity = compare_state(machine, case.expected_state or {})
                failures.extend(state_integrity["failures"])
            restriction_check = check_constraints(case.source or "", constraints)
            failures.extend(restriction_check["failures"])
        else:
            checkpoints = list(case.checkpoints or [])
            if not checkpoints:
                failures.append("This investigation has no checkpoints.")
            else:
                ordered = sorted(
                    checkpoints,
                    key=lambda item: int(item.get("step", 0)),
                )
                last_step = max(int(item.get("step", 0)) for item in ordered)
                while machine.steps < last_step and not machine.halted and not machine.error:
                    machine.step()
                    for item in ordered:
                        step = int(item.get("step", 0))
                        if machine.steps != step or str(step) in checkpoints:
                            continue
                        targets = item.get("targets") or case.targets
                        prediction = _prediction_dict(
                            _checkpoint_answer(submitted, step), targets
                        )
                        result = compare_prediction(machine, prediction, targets)
                        checkpoint_results[str(step)] = {
                            "targets": targets,
                            "actual": result["actual"],
                            "ok": result["ok"],
                            "state": machine.serialize(include_trace=False),
                        }
                        failures.extend(result["failures"])
                for item in ordered:
                    step = int(item.get("step", 0))
                    if str(step) not in checkpoint_results:
                        failures.append(
                            f"Execution stopped before checkpoint {step}; check the program."
                        )
                if not machine.halted and not machine.error:
                    machine.run(max_steps)
                if machine.error:
                    failures.append(machine.error)
                state_integrity = compare_state(machine, case.expected_state or {})
                failures.extend(state_integrity["failures"])

        state_payload = machine.serialize(include_trace=False)
        trace = machine.serialize(include_trace=True).get("trace", [])
        correct = not failures
        reveal = case.answer or {}

    # Identification and culprit cases are checked without executing the case,
    # but their evidence locker still shows the real machine result after a
    # submission. This keeps every stage backed by the same emulator output.
    if state_payload is None:
        machine, constraints = _machine_for_case(case, source)
        if not machine.error:
            machine.run(int(constraints.get("max_steps", 1000)))
        state_payload = machine.serialize(include_trace=False)
        trace = machine.serialize(include_trace=True).get("trace", [])

    return {
        "ok": correct,
        "correct": correct,
        "failures": failures,
        "explanation": case.explanation,
        "correctAnswer": reveal,
        "correction": case.correction,
        "errorCategory": case.error_category,
        "actual": actual,
        "checkpoints": checkpoint_results,
        "state": state_payload,
        "trace": trace,
        "assemblerErrors": assembler_errors,
        "xpReward": case.xp_reward,
        "timeLimitSeconds": case.time_limit_seconds,
        "stage": case.stage,
    }
