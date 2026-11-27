"""Stateless 8085 execution and authoritative validation APIs."""

from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from apps.content.models import Challenge, Exercise

from .assembler import assemble
from .machine import Machine, MachineError, parse_content_number, to_hex
from .serializers import (
    AssembleRequest,
    InstructionRequest,
    MachineRequest,
    MemoryRequest,
    StepRequest,
    ValidateRequest,
)
from .specs import SUPPORTED_MNEMONICS, instruction_schemas
from .validation import check_constraints, compare_state


def invalid(serializer):
    return Response({"detail": "Invalid request.", "errors": serializer.errors},
                    status=status.HTTP_400_BAD_REQUEST)


@api_view(["POST"])
def assemble_view(request):
    serializer = AssembleRequest(data=request.data)
    if not serializer.is_valid():
        return invalid(serializer)
    data = serializer.validated_data
    try:
        program = assemble(data["source"], data["origin"])
    except Exception as exc:  # defensive: assembler must never crash the API
        return Response(
            {"detail": "Assembly failed.", "errors": [str(exc)]},
            status=status.HTTP_400_BAD_REQUEST,
        )
    return Response({
        "ok": program.ok,
        "errors": program.errors,
        "instructions": program.instructions,
        "listing": program.listing,
        "labels": {key: to_hex(value, 4) for key, value in program.labels.items()},
        "constants": {key: to_hex(value, 4) for key, value in program.constants.items()},
        "origin": to_hex(program.origin, 4),
        "endAddress": to_hex(program.end_address, 4),
        "size": program.size,
        "supportedMnemonics": list(SUPPORTED_MNEMONICS),
    })


@api_view(["GET"])
def instruction_schema_view(request):
    """Operand-control metadata derived from the authoritative opcode specs."""

    return Response({
        "ok": True,
        "schemas": instruction_schemas(),
        "supportedMnemonics": list(SUPPORTED_MNEMONICS),
    })


@api_view(["POST"])
def instruction_view(request):
    """Validate one assembled instruction for the GameMode tile configurator."""

    serializer = InstructionRequest(data=request.data)
    if not serializer.is_valid():
        return invalid(serializer)
    try:
        program = assemble(serializer.validated_data["source"].strip())
    except Exception as exc:
        return Response({"ok": False, "errors": [str(exc)]},
                        status=status.HTTP_400_BAD_REQUEST)

    errors = list(program.errors)
    if len(program.instructions) != 1:
        errors.append("Configure exactly one instruction.")
    entry = program.instructions[0] if program.instructions else None
    return Response({
        "ok": not errors and program.ok,
        "errors": errors,
        "instruction": entry,
        "bytes": [f"{value:02X}" for value in program.memory_image.values()],
        "size": entry["size"] if entry else 0,
    })


def _build_machine(data) -> Machine:
    return Machine.from_source(data.get("source", ""), data.get("initial_state") or {},
                               data.get("origin", 0))


@api_view(["POST"])
def execute_view(request):
    serializer = MachineRequest(data=request.data)
    if not serializer.is_valid():
        return invalid(serializer)
    data = serializer.validated_data
    try:
        machine = _build_machine(data)
        machine.run(data["max_steps"])
        state = machine.serialize()
    except (MachineError, ValueError) as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

    watches = data.get("watch_addresses") or []
    if watches:
        addresses = []
        for token in watches:
            value = parse_content_number(token)
            if value is not None:
                addresses.append(value & 0xFFFF)
        state["watchedMemory"] = machine.memory_snapshot(addresses)
    state["machine"] = machine.snapshot()
    return Response(state)


@api_view(["POST"])
def step_view(request):
    serializer = StepRequest(data=request.data)
    if not serializer.is_valid():
        return invalid(serializer)
    data = serializer.validated_data
    try:
        if isinstance(data.get("machine"), dict):
            machine = Machine.restore(data["machine"])
        else:
            machine = _build_machine(data)
        entry = machine.step()
        state = machine.serialize()
    except (MachineError, ValueError) as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    state["machine"] = machine.snapshot()
    state["lastStep"] = entry
    return Response(state)


def _parse_addresses(machine: Machine, data: dict) -> list[int]:
    addresses: list[int] = []
    for token in data.get("addresses") or []:
        value = parse_content_number(token)
        if value is not None:
            addresses.append(value & 0xFFFF)
    start = data.get("start")
    if start:
        value = parse_content_number(start)
        if value is not None:
            addresses.extend(
                (value + offset) & 0xFFFF for offset in range(data.get("length", 32))
            )
    if not addresses:
        center = machine.pair("H")
        addresses = [(center + offset - 16) & 0xFFFF for offset in range(32)]
    return addresses


@api_view(["POST"])
def memory_view(request):
    serializer = MemoryRequest(data=request.data)
    if not serializer.is_valid():
        return invalid(serializer)
    data = serializer.validated_data
    try:
        machine = Machine.restore(data["machine"])
    except (MachineError, ValueError) as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    addresses = _parse_addresses(machine, data)
    return Response({
        "addresses": [to_hex(address, 4) for address in addresses],
        "values": [to_hex(machine.memory[address]) for address in addresses],
        "memory": machine.memory_snapshot(addresses),
        "hl": to_hex(machine.pair("H"), 4),
        "sp": to_hex(machine.regs["SP"], 4),
    })


def _content_for(data: dict):
    content_type = data.get("content_type", "challenge")
    slug = (data.get("slug") or "").strip()
    content_id = data.get("content_id")
    if content_type == "exercise":
        queryset = Exercise.objects.all()
    else:
        queryset = Challenge.objects.all()
        if content_type == "boss":
            queryset = queryset.filter(mode="boss")
    if slug:
        return queryset.filter(slug=slug).first()
    if content_id:
        return queryset.filter(pk=content_id).first()
    return None


@api_view(["POST"])
def validate_view(request):
    serializer = ValidateRequest(data=request.data)
    if not serializer.is_valid():
        return invalid(serializer)
    data = serializer.validated_data
    content = _content_for(data)

    source = data.get("source") or (content.starter_code if content else "")
    initial_state = data.get("initial_state") or (content.initial_state if content else {})
    expected_state = data.get("expected_state") or (content.expected_state if content else {})
    constraints = dict(data.get("constraints") or {})
    if content:
        base = {
            "instruction_limit": getattr(content, "instruction_limit", None),
            "banned_instructions": getattr(content, "banned_instructions", []) or [],
        }
        if hasattr(content, "allowed_instructions"):
            base.update({
                "allowed_instructions": content.allowed_instructions,
                "required_pairs": content.required_pairs,
                "max_accumulator_uses": content.max_accumulator_uses,
                "no_temporary_memory": content.no_temporary_memory,
                "minimum_instructions": content.minimum_instructions,
            })
        for key, value in base.items():
            constraints.setdefault(key, value)

    try:
        machine = Machine.from_source(source, initial_state, data["origin"])
        machine.run(data["max_steps"])
    except (MachineError, ValueError) as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

    comparison = compare_state(machine, expected_state)
    restriction_check = check_constraints(source, constraints)
    failures = comparison["failures"] + restriction_check["failures"]

    time_limit = getattr(content, "time_limit_seconds", None) if content else None
    time_taken = data.get("time_taken_seconds")
    if time_limit and time_taken is not None and time_taken > time_limit:
        failures.append(
            f"Time limit exceeded: {time_taken}s used, {time_limit}s allowed."
        )

    state = machine.serialize()
    explanations = [entry["explanation"] for entry in machine.trace]
    ok = not failures and not machine.error
    return Response({
        "ok": ok,
        "correct": ok,
        "failures": failures,
        "state": state,
        "trace": state.get("trace", []),
        "explanations": explanations,
        "constraints": restriction_check,
        "stateCheck": comparison,
        "contentId": content.pk if content else None,
        "xpReward": getattr(content, "xp_reward", 0) if content else 0,
        "explanation": getattr(content, "explanation", "") if ok else "",
    })
