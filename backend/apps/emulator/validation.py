"""Authoritative state comparison and challenge restriction checks."""

from __future__ import annotations

import re

from .assembler import assemble
from .machine import parse_content_number, to_hex
from .specs import SUPPORTED_MNEMONICS

MEMORY_KEY = re.compile(r"^memory:([0-9A-Fa-f]+)$")

REGISTER_KEYS = {"A", "B", "C", "D", "E", "H", "L", "SP", "PC"}
FLAG_KEYS = {"S", "Z", "AC", "P", "CY"}
DIRECT_MEMORY_OPS = {"LDA", "STA", "LHLD", "SHLD"}
IMPLICIT_ACCUMULATOR_OPS = {
    "ADD", "ADC", "ADI", "ACI", "SUB", "SBB", "SUI", "SBI",
    "INR", "DCR", "DAA", "CMA", "ANA", "ANI", "ORA", "ORI",
    "XRA", "XRI", "CMP", "CPI", "RLC", "RRC", "RAL", "RAR",
    "STC", "CMC", "IN", "OUT", "RIM", "SIM",
}


def _state_value(state, key: str):
    if hasattr(state, "regs"):
        if key == "PC":
            return state.pc
        if key in state.regs:
            return state.regs[key]
        if key in state.flags:
            return state.flags[key]
        return None
    if key == "PC":
        return state.get("pc")
    return state.get("regs", {}).get(key)


def _state_flag(state, key: str):
    if hasattr(state, "flags"):
        return state.flags.get(key)
    return state.get("flags", {}).get(key)


def _state_memory(state, address: int):
    if hasattr(state, "memory"):
        return state.memory[address]
    memory = state.get("memory", {})
    return parse_content_number(memory.get(to_hex(address, 4)))


def compare_state(state, expected: dict | None = None) -> dict:
    """Compare final machine state against a content-defined expected state."""

    failures: list[str] = []
    if not isinstance(expected, dict):
        expected = {}
    if hasattr(state, "error") and state.error:
        failures.append(f"Execution error: {state.error}")

    for key, raw in expected.items():
        name = str(key).upper()
        if name in REGISTER_KEYS:
            wanted = parse_content_number(raw)
            actual = _state_value(state, name)
            if wanted is None or actual is None:
                failures.append(f"Cannot compare {name}: invalid expected value.")
            elif actual != (wanted & (0xFFFF if name in {"SP", "PC"} else 0xFF)):
                failures.append(
                    f"{name} expected {wanted & (0xFFFF if name in {'SP', 'PC'} else 0xFF):02X}H, "
                    f"got {actual:02X}H."
                )
            continue
        if name == "FLAGS":
            if not isinstance(raw, dict):
                failures.append("FLAGS expectation must be an object.")
                continue
            for flag, flag_value in raw.items():
                flag_name = str(flag).upper()
                if flag_name not in FLAG_KEYS:
                    continue
                wanted = 1 if parse_content_number(flag_value) else 0
                actual = _state_flag(state, flag_name)
                if actual != wanted:
                    failures.append(
                        f"Flag {flag_name} expected {wanted}, got {actual}."
                    )
            continue
        match = MEMORY_KEY.match(str(key))
        if match:
            address = int(match.group(1), 16) & 0xFFFF
            wanted = parse_content_number(raw)
            actual = _state_memory(state, address)
            if wanted is None or actual is None:
                failures.append(f"Cannot compare memory:{address:04X}.")
            elif actual != (wanted & 0xFF):
                failures.append(
                    f"Memory {address:04X}H expected {wanted & 0xFF:02X}H, "
                    f"got {actual:02X}H."
                )
            continue
        if name == "HALTED":
            wanted = bool(parse_content_number(raw))
            actual = bool(state.halted) if hasattr(state, "halted") else bool(state.get("halted"))
            if actual != wanted:
                failures.append(f"HALTED expected {wanted}, got {actual}.")
            continue
        if name == "OUTPUT":
            if not isinstance(raw, list):
                failures.append("OUTPUT expectation must be a list.")
                continue
            actual_output = list(state.output) if hasattr(state, "output") else list(state.get("output", []))
            actual_values = [item.get("value") if isinstance(item, dict) else item
                             for item in actual_output]
            wanted_values = [str(item).upper().removesuffix("H") for item in raw]
            if actual_values != wanted_values:
                failures.append(
                    f"Output expected {wanted_values}, got {actual_values}."
                )
            continue

    return {"ok": not failures, "failures": failures}


def compare_prediction(state, submitted, targets=None) -> dict:
    """Validate a detective prediction against real machine state.

    Keys follow the seeded state convention: ``A``, ``FLAGS.CY``,
    ``memory:2500``, ``PC`` and ``SP``. Hex, ``0x`` and decimal submissions are
    accepted so learners can answer in the notation they are practising.
    """

    failures: list[str] = []
    actual: dict = {}
    if not isinstance(submitted, dict):
        return {
            "ok": False,
            "failures": ["Prediction must be an object of processor values."],
            "actual": {},
        }

    keys = list(submitted.keys())
    if not keys and targets:
        keys = list(targets)
    if not keys:
        return {
            "ok": False,
            "failures": ["No prediction values were submitted."],
            "actual": {},
        }

    for raw_key in keys:
        name = str(raw_key).upper()
        wanted = parse_content_number(submitted.get(raw_key))
        if wanted is None:
            failures.append(f"Invalid prediction for {raw_key}.")
            continue

        if name.startswith("FLAGS.") or name.startswith("FLAG:"):
            flag_name = name.split(".", 1)[-1].split(":", 1)[-1]
            if flag_name not in FLAG_KEYS:
                failures.append(f"Unknown flag target '{raw_key}'.")
                continue
            value = _state_flag(state, flag_name)
            actual[raw_key] = value
            if value != (1 if wanted else 0):
                failures.append(f"{flag_name} expected {1 if wanted else 0}, predicted {wanted}.")
            continue

        if name in FLAG_KEYS:
            value = _state_flag(state, name)
            actual[raw_key] = value
            if value != (1 if wanted else 0):
                failures.append(f"{name} expected {1 if wanted else 0}, predicted {wanted}.")
            continue

        if name in REGISTER_KEYS:
            value = _state_value(state, name)
            mask = 0xFFFF if name in {"SP", "PC"} else 0xFF
            if value is None:
                failures.append(f"Cannot read {name} from the emulator.")
                continue
            actual[raw_key] = to_hex(value, 4 if mask == 0xFFFF else 2)
            if value != (wanted & mask):
                failures.append(
                    f"{name} is {to_hex(value, 4 if mask == 0xFFFF else 2)}H, "
                    f"not {to_hex(wanted, 4 if mask == 0xFFFF else 2)}H."
                )
            continue

        match = MEMORY_KEY.match(str(raw_key))
        if match:
            address = int(match.group(1), 16) & 0xFFFF
            value = _state_memory(state, address)
            if value is None:
                failures.append(f"Cannot read memory:{address:04X} from the emulator.")
                continue
            actual[raw_key] = to_hex(value)
            if value != (wanted & 0xFF):
                failures.append(
                    f"Memory {address:04X}H is {to_hex(value)}H, not {to_hex(wanted)}H."
                )
            continue

        if name == "HALTED":
            value = bool(state.halted) if hasattr(state, "halted") else bool(state.get("halted"))
            actual[raw_key] = value
            if value != bool(wanted):
                failures.append(f"HALTED is {value}, not {bool(wanted)}.")
            continue

        failures.append(f"Unsupported prediction target '{raw_key}'.")

    return {"ok": not failures, "failures": failures, "actual": actual}


def check_constraints(source: str, constraints: dict | None = None) -> dict:
    """Check instruction limits and advanced challenge restrictions."""

    constraints = constraints or {}
    program = assemble(source or "")
    instructions = program.instructions
    count = len(instructions)
    failures: list[str] = []
    errors = list(program.errors)

    limit = constraints.get("instruction_limit", constraints.get("instructionLimit"))
    if limit is not None:
        try:
            limit = int(limit)
            if count > limit:
                failures.append(f"Instruction limit: used {count}, maximum {limit}.")
        except (TypeError, ValueError):
            errors.append("Invalid instruction limit in challenge data.")

    minimum = constraints.get("minimum_instructions", constraints.get("minimumInstructions"))
    if minimum is not None:
        try:
            minimum = int(minimum)
            if count < minimum:
                failures.append(f"Shortest-program rule: used {count}, minimum {minimum}.")
        except (TypeError, ValueError):
            errors.append("Invalid minimum instruction count in challenge data.")

    banned = constraints.get("banned_instructions", constraints.get("bannedInstructions")) or []
    allowed = constraints.get("allowed_instructions", constraints.get("allowedInstructions")) or []
    used_mnemonics = [item["mnemonic"] for item in instructions]
    for name in banned:
        name = str(name).upper()
        if name == "M":
            if any("M" in item["operands"] for item in instructions):
                failures.append("Memory operand M is banned for this challenge.")
        elif name in used_mnemonics:
            failures.append(f"Instruction {name} is banned for this challenge.")
    if allowed:
        unknown = [name for name in used_mnemonics if name not in {str(item).upper() for item in allowed}]
        if unknown:
            failures.append(
                "Instructions not allowed here: " + ", ".join(sorted(set(unknown))) + "."
            )

    max_acc = constraints.get("max_accumulator_uses", constraints.get("maxAccumulatorUses"))
    if max_acc is not None:
        try:
            max_acc = int(max_acc)
            uses = sum(
                1 for item in instructions
                if "A" in item["operands"] or item["mnemonic"] in IMPLICIT_ACCUMULATOR_OPS
            )
            if uses > max_acc:
                failures.append(f"Accumulator used {uses} times; maximum is {max_acc}.")
        except (TypeError, ValueError):
            errors.append("Invalid accumulator-use limit in challenge data.")

    if constraints.get("no_temporary_memory", constraints.get("noTemporaryMemory")):
        offenders = [
            item["mnemonic"] for item in instructions
            if "M" in item["operands"] or item["mnemonic"] in DIRECT_MEMORY_OPS
        ]
        if offenders:
            failures.append(
                "Temporary memory is not allowed; found " + ", ".join(sorted(set(offenders))) + "."
            )

    required_pairs = constraints.get("required_pairs", constraints.get("requiredPairs")) or []
    if required_pairs:
        used = [operand for item in instructions for operand in item["operands"]]
        for pair in required_pairs:
            if str(pair).upper() not in used:
                failures.append(f"Register pair {str(pair).upper()} must be used.")

    if errors:
        failures.extend(errors)

    return {
        "ok": not failures,
        "failures": failures,
        "count": count,
        "limit": limit,
        "errors": errors,
        "supportedMnemonics": list(SUPPORTED_MNEMONICS),
    }
