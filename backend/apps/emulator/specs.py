"""Instruction specifications for the supported Intel 8085 subset.

The tables in this module are the single source of truth for:

* operand validation,
* opcode generation,
* opcode decoding,
* instruction size and cycle counts,
* which flags an instruction is allowed to change.

Mnemonic names and numeric encodings follow the Intel 8085 user manual.
"""

from dataclasses import dataclass


REGISTER_CODES = {
    "B": 0,
    "C": 1,
    "D": 2,
    "E": 3,
    "H": 4,
    "L": 5,
    "M": 6,
    "A": 7,
}

PAIR_CODES = {"B": 0, "D": 1, "H": 2, "SP": 3}
STACK_PAIR_CODES = {"B": 0, "D": 1, "H": 2, "PSW": 3}
MEMORY_PAIR_CODES = {"B": 0, "D": 1}

CONDITIONS = {
    "NZ": "Z == 0",
    "Z": "Z == 1",
    "NC": "CY == 0",
    "C": "CY == 1",
    "PO": "P == 0",
    "PE": "P == 1",
    "P": "S == 0",
    "M": "S == 1",
}

ARITHMETIC_FLAGS = ("S", "Z", "AC", "P", "CY")
LOGIC_FLAGS = ("S", "Z", "P", "CY", "AC")
INCREMENT_FLAGS = ("S", "Z", "AC", "P")
CARRY_ONLY_FLAGS = ("CY",)
NO_FLAGS = ()


@dataclass(frozen=True)
class Variant:
    """One concrete opcode form of an assembly mnemonic."""

    mnemonic: str
    opcode: int
    size: int
    cycles: int
    operation: str
    source_types: tuple
    fixed_operands: tuple
    byte_operands: tuple
    flags: tuple = NO_FLAGS
    condition: str | None = None
    note: str = ""

    @property
    def display(self) -> str:
        return self.mnemonic


VARIANTS: list[Variant] = []


def add_variant(
    mnemonic,
    opcode,
    operation,
    source_types=(),
    fixed_operands=(),
    byte_operands=(),
    cycles=4,
    flags=NO_FLAGS,
    condition=None,
    note="",
):
    """Register a variant and guard against accidental opcode collisions."""

    operand_bytes = sum(
        2 if kind in {"d16", "addr"} else 1 if kind in {"d8", "port"} else 0
        for kind in source_types
    )
    variant = Variant(
        mnemonic=mnemonic,
        opcode=opcode & 0xFF,
        size=1 + operand_bytes,
        cycles=cycles,
        operation=operation,
        source_types=tuple(source_types),
        fixed_operands=tuple(fixed_operands),
        byte_operands=tuple(byte_operands),
        flags=tuple(flags),
        condition=condition,
        note=note,
    )
    VARIANTS.append(variant)
    return variant


# ---------------------------------------------------------------------------
# Data transfer
# ---------------------------------------------------------------------------

for destination, dst_code in REGISTER_CODES.items():
    for source, src_code in REGISTER_CODES.items():
        if destination == "M" and source == "M":
            # 0x76 is HLT on the 8085; MOV M,M does not exist.
            continue
        add_variant(
            "MOV",
            0x40 + (dst_code << 3) + src_code,
            "MOV",
            source_types=("r", "r"),
            fixed_operands=(destination, source),
            cycles=7 if destination == "M" or source == "M" else 4,
            note="Copy the source into the destination; M addresses memory at HL.",
        )

for register, code in REGISTER_CODES.items():
    add_variant(
        "MVI",
        0x06 + (code << 3),
        "MVI",
        source_types=("r", "d8"),
        fixed_operands=(register, None),
        byte_operands=("d8",),
        cycles=10 if register == "M" else 7,
        note="Load an immediate 8-bit value.",
    )

for pair, code in PAIR_CODES.items():
    add_variant(
        "LXI",
        0x01 + (code << 4),
        "LXI",
        source_types=("rp", "d16"),
        fixed_operands=(pair, None),
        byte_operands=("d16",),
        cycles=10,
        note="Load a 16-bit immediate into a register pair.",
    )

add_variant("LDA", 0x3A, "LDA", ("addr",), (None,), ("addr",), 13)
add_variant("STA", 0x32, "STA", ("addr",), (None,), ("addr",), 13)
add_variant("LHLD", 0x2A, "LHLD", ("addr",), (None,), ("addr",), 16)
add_variant("SHLD", 0x22, "SHLD", ("addr",), (None,), ("addr",), 16)

for pair, code in MEMORY_PAIR_CODES.items():
    add_variant(
        "LDAX",
        0x0A + (code << 4),
        "LDAX",
        source_types=("rp_bd",),
        fixed_operands=(pair,),
        cycles=7,
    )
    add_variant(
        "STAX",
        0x02 + (code << 4),
        "STAX",
        source_types=("rp_bd",),
        fixed_operands=(pair,),
        cycles=7,
    )

add_variant("XCHG", 0xEB, "XCHG", cycles=4)

# ---------------------------------------------------------------------------
# Arithmetic
# ---------------------------------------------------------------------------

REGISTER_ARITHMETIC = {
    "ADD": 0x80,
    "ADC": 0x88,
    "SUB": 0x90,
    "SBB": 0x98,
    "ANA": 0xA0,
    "XRA": 0xA8,
    "ORA": 0xB0,
    "CMP": 0xB8,
}

for operation, base in REGISTER_ARITHMETIC.items():
    flags = LOGIC_FLAGS if operation in {"ANA", "XRA", "ORA"} else ARITHMETIC_FLAGS
    if operation == "CMP":
        flags = ARITHMETIC_FLAGS
    for register, code in REGISTER_CODES.items():
        add_variant(
            operation,
            base + code,
            operation,
            source_types=("r",),
            fixed_operands=(register,),
            cycles=7 if register == "M" else 4,
            flags=flags,
        )

IMMEDIATE_ARITHMETIC = {
    "ADI": 0xC6,
    "ACI": 0xCE,
    "SUI": 0xD6,
    "SBI": 0xDE,
    "ANI": 0xE6,
    "XRI": 0xEE,
    "ORI": 0xF6,
    "CPI": 0xFE,
}

for operation, opcode in IMMEDIATE_ARITHMETIC.items():
    flags = LOGIC_FLAGS if operation in {"ANI", "XRI", "ORI"} else ARITHMETIC_FLAGS
    add_variant(
        operation,
        opcode,
        operation,
        source_types=("d8",),
        fixed_operands=(None,),
        byte_operands=("d8",),
        cycles=7,
        flags=flags,
    )

for register, code in REGISTER_CODES.items():
    cycles = 10 if register == "M" else 4
    add_variant(
        "INR",
        0x04 + (code << 3),
        "INR",
        source_types=("r",),
        fixed_operands=(register,),
        cycles=cycles,
        flags=INCREMENT_FLAGS,
    )
    add_variant(
        "DCR",
        0x05 + (code << 3),
        "DCR",
        source_types=("r",),
        fixed_operands=(register,),
        cycles=cycles,
        flags=INCREMENT_FLAGS,
    )

for pair, code in PAIR_CODES.items():
    add_variant(
        "INX",
        0x03 + (code << 4),
        "INX",
        source_types=("rp",),
        fixed_operands=(pair,),
        cycles=6,
    )
    add_variant(
        "DCX",
        0x0B + (code << 4),
        "DCX",
        source_types=("rp",),
        fixed_operands=(pair,),
        cycles=6,
    )
    add_variant(
        "DAD",
        0x09 + (code << 4),
        "DAD",
        source_types=("rp",),
        fixed_operands=(pair,),
        cycles=10,
        flags=CARRY_ONLY_FLAGS,
    )

add_variant("DAA", 0x27, "DAA", cycles=4, flags=ARITHMETIC_FLAGS)
add_variant("CMA", 0x2F, "CMA", cycles=4)

# ---------------------------------------------------------------------------
# Logical / rotate
# ---------------------------------------------------------------------------

for mnemonic, opcode in {
    "RLC": 0x07,
    "RRC": 0x0F,
    "RAL": 0x17,
    "RAR": 0x1F,
}.items():
    add_variant(
        mnemonic,
        opcode,
        mnemonic,
        cycles=4,
        flags=CARRY_ONLY_FLAGS,
    )

add_variant("STC", 0x37, "STC", cycles=4, flags=CARRY_ONLY_FLAGS)
add_variant("CMC", 0x3F, "CMC", cycles=4, flags=CARRY_ONLY_FLAGS)

# ---------------------------------------------------------------------------
# Branching
# ---------------------------------------------------------------------------

JUMP_OPCODES = {
    "JMP": (0xC3, None),
    "JNZ": (0xC2, "NZ"),
    "JZ": (0xCA, "Z"),
    "JNC": (0xD2, "NC"),
    "JC": (0xDA, "C"),
    "JPO": (0xE2, "PO"),
    "JPE": (0xEA, "PE"),
    "JP": (0xF2, "P"),
    "JM": (0xFA, "M"),
}

CALL_OPCODES = {
    "CALL": (0xCD, None),
    "CNZ": (0xC4, "NZ"),
    "CZ": (0xCC, "Z"),
    "CNC": (0xD4, "NC"),
    "CC": (0xDC, "C"),
    "CPO": (0xE4, "PO"),
    "CPE": (0xEC, "PE"),
    "CP": (0xF4, "P"),
    "CM": (0xFC, "M"),
}

RETURN_OPCODES = {
    "RET": (0xC9, None),
    "RNZ": (0xC0, "NZ"),
    "RZ": (0xC8, "Z"),
    "RNC": (0xD0, "NC"),
    "RC": (0xD8, "C"),
    "RPO": (0xE0, "PO"),
    "RPE": (0xE8, "PE"),
    "RP": (0xF0, "P"),
    "RM": (0xF8, "M"),
}

for mnemonic, (opcode, condition) in JUMP_OPCODES.items():
    add_variant(
        mnemonic,
        opcode,
        "JMP",
        source_types=("addr",),
        fixed_operands=(None,),
        byte_operands=("addr",),
        cycles=10,
        condition=condition,
    )

for mnemonic, (opcode, condition) in CALL_OPCODES.items():
    add_variant(
        mnemonic,
        opcode,
        "CALL",
        source_types=("addr",),
        fixed_operands=(None,),
        byte_operands=("addr",),
        cycles=18 if condition is None else 18,
        condition=condition,
    )

for mnemonic, (opcode, condition) in RETURN_OPCODES.items():
    add_variant(
        mnemonic,
        opcode,
        "RET",
        cycles=10 if condition is None else 12,
        condition=condition,
    )

for restart in range(8):
    add_variant(
        "RST",
        0xC7 + (restart << 3),
        "RST",
        source_types=("n",),
        fixed_operands=(restart,),
        cycles=12,
    )

# ---------------------------------------------------------------------------
# Stack operations
# ---------------------------------------------------------------------------

for pair, code in STACK_PAIR_CODES.items():
    add_variant(
        "PUSH",
        0xC5 + (code << 4),
        "PUSH",
        source_types=("rp_stack",),
        fixed_operands=(pair,),
        cycles=12,
    )
    add_variant(
        "POP",
        0xC1 + (code << 4),
        "POP",
        source_types=("rp_stack",),
        fixed_operands=(pair,),
        cycles=10,
    )

add_variant("XTHL", 0xE3, "XTHL", cycles=18)
add_variant("SPHL", 0xF9, "SPHL", cycles=6)
add_variant("PCHL", 0xE9, "PCHL", cycles=6)

# ---------------------------------------------------------------------------
# I/O and machine control
# ---------------------------------------------------------------------------

add_variant(
    "IN",
    0xDB,
    "IN",
    source_types=("port",),
    fixed_operands=(None,),
    byte_operands=("port",),
    cycles=10,
)
add_variant(
    "OUT",
    0xD3,
    "OUT",
    source_types=("port",),
    fixed_operands=(None,),
    byte_operands=("port",),
    cycles=10,
)

add_variant("NOP", 0x00, "NOP", cycles=4)
add_variant("HLT", 0x76, "HLT", cycles=7)
add_variant("DI", 0xF3, "DI", cycles=4)
add_variant("EI", 0xFB, "EI", cycles=4)
add_variant("RIM", 0x20, "RIM", cycles=4)
add_variant("SIM", 0x30, "SIM", cycles=4)

# ---------------------------------------------------------------------------
# Indexes and helpers
# ---------------------------------------------------------------------------

VARIANTS_BY_MNEMONIC: dict[str, tuple[Variant, ...]] = {}
for _variant in VARIANTS:
    VARIANTS_BY_MNEMONIC[_variant.mnemonic] = VARIANTS_BY_MNEMONIC.get(
        _variant.mnemonic, ()
    ) + (_variant,)

OPCODE_TABLE: dict[int, Variant] = {}
for _variant in VARIANTS:
    _existing = OPCODE_TABLE.get(_variant.opcode)
    if _existing is not None and _existing != _variant:
        raise RuntimeError(
            f"Opcode collision at 0x{_variant.opcode:02X}: "
            f"{_existing.mnemonic} vs {_variant.mnemonic}"
        )
    OPCODE_TABLE[_variant.opcode] = _variant

SUPPORTED_MNEMONICS = tuple(sorted(VARIANTS_BY_MNEMONIC))


def validate_operand_types(variant: Variant, operands: tuple[str, ...]) -> str | None:
    """Return an error message when operand tokens do not fit the variant."""

    if len(operands) != len(variant.source_types):
        expected = len(variant.source_types)
        return (
            f"{variant.mnemonic} expects {expected} operand"
            f"{'' if expected == 1 else 's'}; got {len(operands)}."
        )

    for index, (kind, token) in enumerate(zip(variant.source_types, operands)):
        upper = token.upper()
        if kind == "r" and upper not in REGISTER_CODES:
            return f"Invalid register '{token}' for {variant.mnemonic}."
        if kind == "rp" and upper not in PAIR_CODES:
            return f"Invalid register pair '{token}' for {variant.mnemonic}."
        if kind == "rp_stack" and upper not in STACK_PAIR_CODES:
            return f"Invalid stack operand '{token}' for {variant.mnemonic}."
        if kind == "rp_bd" and upper not in MEMORY_PAIR_CODES:
            return f"{variant.mnemonic} only accepts B or D, not '{token}'."
        if kind == "n":
            try:
                value = int(upper, 16) if any(c in "ABCDEF" for c in upper) else int(upper)
            except ValueError:
                return f"Invalid restart number '{token}'."
            if value < 0 or value > 7:
                return f"RST number must be 0 through 7; got '{token}'."
    return None


def find_variant(mnemonic: str, operands: tuple[str, ...]) -> Variant | None:
    """Find the concrete opcode form matching a parsed instruction."""

    for variant in VARIANTS_BY_MNEMONIC.get(mnemonic.upper(), ()):
        if validate_operand_types(variant, operands) is not None:
            continue
        matches = True
        for fixed, token in zip(variant.fixed_operands, operands):
            if fixed is None:
                continue
            if isinstance(fixed, int):
                try:
                    parsed = int(token, 16) if any(c in "ABCDEF" for c in token.upper()) else int(token)
                except ValueError:
                    matches = False
                    break
                if parsed != fixed:
                    matches = False
                    break
            elif str(fixed).upper() != token.upper():
                matches = False
                break
        if matches:
            return variant
    return None


def operand_error(mnemonic: str, operands: tuple[str, ...]) -> str:
    """Build a useful error when no concrete opcode form matches."""

    candidates = VARIANTS_BY_MNEMONIC.get(mnemonic.upper())
    if not candidates:
        return f"Unknown mnemonic '{mnemonic}'."
    if mnemonic.upper() == "MOV" and len(operands) == 2:
        if [token.upper() for token in operands] == ["M", "M"]:
            return "MOV M,M is invalid on the 8085 (opcode 0x76 is HLT)."
    if len(operands) != len(candidates[0].source_types):
        expected = len(candidates[0].source_types)
        return (
            f"{mnemonic} expects {expected} operand"
            f"{'' if expected == 1 else 's'}; got {len(operands)}."
        )
    return f"Invalid operand combination for {mnemonic}: {', '.join(operands)}."


def instruction_schemas() -> dict:
    """Describe UI controls for every supported mnemonic.

    The descriptors are derived from :data:`VARIANTS_BY_MNEMONIC`, so the
    GameMode tile builder cannot drift away from the assembler's own operand
    rules. This is presentation metadata only; assembly remains authoritative.
    """

    labels = {
        "r": "Register",
        "rp": "Register pair",
        "rp_stack": "Stack operand",
        "rp_bd": "Memory pair",
        "d8": "8-bit value",
        "d16": "16-bit value",
        "addr": "Address",
        "port": "Port",
        "n": "Restart",
    }
    result: dict = {}
    for mnemonic, variants in VARIANTS_BY_MNEMONIC.items():
        representative = variants[0]
        fields = []
        for index, kind in enumerate(representative.source_types):
            if kind in {"r", "rp", "rp_stack", "rp_bd"}:
                choices = []
                for variant in variants:
                    if index >= len(variant.fixed_operands):
                        continue
                    fixed = variant.fixed_operands[index]
                    if fixed is not None:
                        choices.append(str(fixed).upper())
                fields.append({
                    "kind": "select",
                    "type": kind,
                    "label": labels[kind],
                    "choices": sorted(set(choices)),
                })
            elif kind == "n":
                fields.append({
                    "kind": "select",
                    "type": kind,
                    "label": labels[kind],
                    "choices": [str(number) for number in range(8)],
                })
            else:
                bits = 8 if kind in {"d8", "port"} else 16
                fields.append({
                    "kind": "number",
                    "type": kind,
                    "label": labels[kind],
                    "bits": bits,
                    "min": 0,
                    "max": (1 << bits) - 1,
                })
        result[mnemonic] = {
            "mnemonic": mnemonic,
            "operands": fields,
            "size": representative.size,
            "cycles": representative.cycles,
            "note": representative.note,
        }
    return result


def condition_met(condition: str | None, flags: dict) -> bool:
    """Evaluate an 8085 condition code against the current flags."""

    if condition is None:
        return True
    return {
        "NZ": flags["Z"] == 0,
        "Z": flags["Z"] == 1,
        "NC": flags["CY"] == 0,
        "C": flags["CY"] == 1,
        "PO": flags["P"] == 0,
        "PE": flags["P"] == 1,
        "P": flags["S"] == 0,
        "M": flags["S"] == 1,
    }[condition]
