"""Two-pass assembler for the supported Intel 8085 instruction subset.

Supports labels, ORG, DB, DS, EQU and END in addition to real instructions.
All numeric expressions use a hex-first convention so content authored as
``35H``, ``0x35`` and bare ``35`` all resolve to 0x35.
"""

import ast
import re
from dataclasses import dataclass, field

from .specs import (
    VARIANTS_BY_MNEMONIC,
    Variant,
    find_variant,
    operand_error,
)


class AssemblyError(Exception):
    def __init__(self, message: str, line: int | None = None):
        super().__init__(message)
        self.message = message
        self.line = line

    def __str__(self) -> str:
        if self.line is None:
            return self.message
        return f"Line {self.line}: {self.message}"


@dataclass
class Record:
    line: int
    address: int
    raw: str
    kind: str
    size: int
    variant: Variant | None = None
    operands: tuple[str, ...] = ()
    expressions: tuple[str, ...] = ()
    data: tuple[int, ...] = ()


@dataclass
class AssemblyProgram:
    source: str
    origin: int
    records: list[Record] = field(default_factory=list)
    instructions: list[dict] = field(default_factory=list)
    labels: dict[str, int] = field(default_factory=dict)
    constants: dict[str, int] = field(default_factory=dict)
    memory_image: dict[int, int] = field(default_factory=dict)
    listing: list[dict] = field(default_factory=list)
    errors: list[str] = field(default_factory=list)
    end_address: int = 0

    @property
    def ok(self) -> bool:
        return not self.errors

    @property
    def size(self) -> int:
        return len(self.memory_image)


_LABEL_LINE = re.compile(r"^\s*([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.*)$")
_HEX_SUFFIX = re.compile(r"\b([0-9A-Fa-f]+)H\b")
_BINARY_SUFFIX = re.compile(r"\b([01]+)B\b")
_BARE_HEX = re.compile(r"\b([0-9][0-9A-Fa-f]*)\b")


def strip_comment(line: str) -> str:
    """Remove a semicolon comment while respecting quoted DB strings."""

    quoted = False
    result = []
    for character in line:
        if character == '"':
            quoted = not quoted
        if character == ";" and not quoted:
            break
        result.append(character)
    return "".join(result).rstrip()


def split_operands(text: str) -> tuple[str, ...]:
    """Split on commas that are not inside a quoted string."""

    if not text.strip():
        return ()
    quoted = False
    current = []
    parts = []
    for character in text:
        if character == '"':
            quoted = not quoted
        if character == "," and not quoted:
            parts.append("".join(current).strip())
            current = []
        else:
            current.append(character)
    parts.append("".join(current).strip())
    return tuple(part for part in parts if part)


def normalize_expression(expression: str) -> str:
    value = expression.strip()
    value = _HEX_SUFFIX.sub(lambda match: "0x" + match.group(1), value)
    value = _BINARY_SUFFIX.sub(lambda match: "0b" + match.group(1), value)
    value = _BARE_HEX.sub(lambda match: "0x" + match.group(1), value)
    return value


_ALLOWED_BINOPS = {
    ast.Add: lambda left, right: left + right,
    ast.Sub: lambda left, right: left - right,
    ast.Mult: lambda left, right: left * right,
    ast.FloorDiv: lambda left, right: left // right,
    ast.Mod: lambda left, right: left % right,
    ast.LShift: lambda left, right: left << right,
    ast.RShift: lambda left, right: left >> right,
    ast.BitAnd: lambda left, right: left & right,
    ast.BitOr: lambda left, right: left | right,
    ast.BitXor: lambda left, right: left ^ right,
}

_ALLOWED_UNARY = {
    ast.UAdd: lambda value: +value,
    ast.USub: lambda value: -value,
    ast.Invert: lambda value: ~value,
}


def evaluate_expression(
    expression: str,
    labels: dict[str, int],
    constants: dict[str, int],
    line: int | None = None,
) -> int:
    """Safely evaluate a numeric assembler expression without using eval()."""

    raw = expression.strip()
    if not raw:
        raise AssemblyError("Empty numeric expression.", line)
    try:
        tree = ast.parse(normalize_expression(raw), mode="eval")
    except SyntaxError as exc:
        raise AssemblyError(f"Invalid numeric expression '{expression}'.", line) from exc

    def visit(node: ast.AST) -> int:
        if isinstance(node, ast.Expression):
            return visit(node.body)
        if isinstance(node, ast.Constant) and isinstance(node.value, int):
            return node.value
        if isinstance(node, ast.Name):
            name = node.id.upper()
            if name in constants:
                return constants[name]
            if name in labels:
                return labels[name]
            raise AssemblyError(f"Unknown symbol '{node.id}'.", line)
        if isinstance(node, ast.BinOp) and type(node.op) in _ALLOWED_BINOPS:
            return _ALLOWED_BINOPS[type(node.op)](visit(node.left), visit(node.right))
        if isinstance(node, ast.UnaryOp) and type(node.op) in _ALLOWED_UNARY:
            return _ALLOWED_UNARY[type(node.op)](visit(node.operand))
        raise AssemblyError(f"Unsupported expression syntax in '{expression}'.", line)

    return visit(tree)


def parse_immediate(expression: str, line: int) -> int:
    try:
        return evaluate_expression(expression, {}, {}, line)
    except AssemblyError:
        # RST operands are plain 0-7 numbers in almost every assembler.
        try:
            return int(expression.strip(), 10)
        except ValueError as exc:
            raise AssemblyError(f"Invalid immediate '{expression}'.", line) from exc


def encode_variant(
    variant: Variant,
    operands: tuple[str, ...],
    labels: dict[str, int],
    constants: dict[str, int],
    line: int,
) -> tuple[int, ...]:
    bytes_out = [variant.opcode]
    cursor = 0
    for kind in variant.source_types:
        token = operands[cursor]
        if kind in {"d8", "port"}:
            value = evaluate_expression(token, labels, constants, line)
            if not 0 <= value <= 0xFF:
                raise AssemblyError(
                    f"Value '{token}' is outside the 8-bit range 00H-FFH.", line
                )
            bytes_out.append(value & 0xFF)
        elif kind in {"d16", "addr"}:
            value = evaluate_expression(token, labels, constants, line)
            if not 0 <= value <= 0xFFFF:
                raise AssemblyError(
                    f"Address '{token}' is outside the 16-bit range 0000H-FFFFH.", line
                )
            bytes_out.extend([value & 0xFF, (value >> 8) & 0xFF])
        cursor += 1
    if len(bytes_out) != variant.size:
        raise AssemblyError(
            f"Internal size mismatch for {variant.mnemonic} (expected "
            f"{variant.size} bytes, built {len(bytes_out)}).",
            line,
        )
    return tuple(bytes_out)


def parse_db_values(expression: str, line: int) -> tuple[int, ...]:
    values: list[int] = []
    for token in split_operands(expression):
        if token.startswith('"') and token.endswith('"'):
            values.extend(ord(character) & 0xFF for character in token[1:-1])
            continue
        value = evaluate_expression(token, {}, {}, line)
        if not 0 <= value <= 0xFF:
            raise AssemblyError(f"DB value '{token}' is outside 00H-FFH.", line)
        values.append(value)
    if not values:
        raise AssemblyError("DB requires at least one value.", line)
    return tuple(values)


def assemble(source: str, origin: int = 0) -> AssemblyProgram:
    """Assemble source text into a 64 KB memory image."""

    if not isinstance(source, str):
        raise AssemblyError("Source must be text.")
    if not 0 <= origin <= 0xFFFF:
        raise AssemblyError("ORG must be between 0000H and FFFFH.")

    program = AssemblyProgram(source=source, origin=origin)
    address = origin
    records: list[Record] = []
    stopped = False

    for line_number, original in enumerate(source.splitlines(), start=1):
        if stopped:
            break
        text = strip_comment(original).strip()
        if not text:
            continue

        label = None
        match = _LABEL_LINE.match(text)
        if match:
            label = match.group(1).upper()
            text = match.group(2).strip()
            if not text:
                if label in program.labels or label in program.constants:
                    program.errors.append(
                        f"Line {line_number}: duplicate symbol '{label}'."
                    )
                else:
                    program.labels[label] = address
                continue

        if not text:
            continue

        head, _, tail = text.partition(" ")
        head = head.strip().upper()
        tail = tail.strip()

        if head == "END":
            stopped = True
            continue

        if head == "ORG":
            if not tail:
                program.errors.append(f"Line {line_number}: ORG requires an address.")
                continue
            try:
                new_address = evaluate_expression(tail, program.labels, program.constants, line_number)
            except AssemblyError as exc:
                program.errors.append(str(exc))
                continue
            if not 0 <= new_address <= 0xFFFF:
                program.errors.append(
                    f"Line {line_number}: ORG address outside 0000H-FFFFH."
                )
                continue
            address = new_address
            continue

        tail_is_equ = tail.upper().startswith("EQU ")
        if head == "EQU" or tail_is_equ:
            # Accepted forms: NAME EQU value   /   EQU NAME, value
            if head == "EQU":
                operands = split_operands(tail)
                if len(operands) != 2:
                    program.errors.append(
                        f"Line {line_number}: EQU expects NAME, value."
                    )
                    continue
                name, expression = operands[0].upper(), operands[1]
            else:
                expression = tail.split(None, 1)[1].strip()
                name = label or head
            if label and head != "EQU":
                name = label
            if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", name):
                program.errors.append(
                    f"Line {line_number}: invalid symbol name '{name}'."
                )
                continue
            try:
                value = evaluate_expression(
                    expression, program.labels, program.constants, line_number
                )
            except AssemblyError as exc:
                program.errors.append(str(exc))
                continue
            if name in program.labels or name in program.constants:
                program.errors.append(
                    f"Line {line_number}: duplicate symbol '{name}'."
                )
                continue
            program.constants[name] = value & 0xFFFF
            continue

        if head == "DB":
            try:
                data = parse_db_values(tail, line_number)
            except AssemblyError as exc:
                program.errors.append(str(exc))
                continue
            if label:
                if label in program.labels or label in program.constants:
                    program.errors.append(
                        f"Line {line_number}: duplicate symbol '{label}'."
                    )
                else:
                    program.labels[label] = address
            records.append(
                Record(
                    line=line_number,
                    address=address,
                    raw=text,
                    kind="db",
                    size=len(data),
                    data=data,
                )
            )
            address += len(data)
            continue

        if head == "DS":
            try:
                count = evaluate_expression(tail, program.labels, program.constants, line_number)
            except AssemblyError as exc:
                program.errors.append(str(exc))
                continue
            if count < 0:
                program.errors.append(f"Line {line_number}: DS count cannot be negative.")
                continue
            if label:
                if label in program.labels or label in program.constants:
                    program.errors.append(
                        f"Line {line_number}: duplicate symbol '{label}'."
                    )
                else:
                    program.labels[label] = address
            records.append(
                Record(
                    line=line_number,
                    address=address,
                    raw=text,
                    kind="ds",
                    size=count,
                    data=(0,) * count,
                )
            )
            address += count
            continue

        if "," in head:
            program.errors.append(
                f"Line {line_number}: invalid syntax '{head}'. "
                "A mnemonic must be separated from its operands by whitespace."
            )
            continue

        if head not in VARIANTS_BY_MNEMONIC:
            program.errors.append(f"Line {line_number}: unknown mnemonic '{head}'.")
            continue

        operands = split_operands(tail)
        variant = find_variant(head, operands)
        if variant is None:
            program.errors.append(
                f"Line {line_number}: {operand_error(head, operands)}"
            )
            continue

        if label:
            if label in program.labels or label in program.constants:
                program.errors.append(
                    f"Line {line_number}: duplicate symbol '{label}'."
                )
            else:
                program.labels[label] = address

        records.append(
            Record(
                line=line_number,
                address=address,
                raw=text,
                kind="instruction",
                size=variant.size,
                variant=variant,
                operands=operands,
                expressions=operands,
            )
        )
        address += variant.size

    if address > 0x10000:
        program.errors.append("Program extends past the 64 KB address space.")

    program.end_address = address
    program.records = records

    for record in records:
        if record.address + record.size > 0x10000:
            program.errors.append(
                f"Line {record.line}: instruction extends past FFFFH."
            )
            continue
        if record.kind in {"db", "ds"}:
            data = record.data
        else:
            try:
                data = encode_variant(
                    record.variant, record.expressions, program.labels,
                    program.constants, record.line,
                )
            except AssemblyError as exc:
                program.errors.append(str(exc))
                continue

        for offset, value in enumerate(data):
            target = record.address + offset
            if target in program.memory_image:
                program.errors.append(
                    f"Line {record.line}: overlapping definition at "
                    f"{target:04X}H."
                )
                continue
            program.memory_image[target] = value

        program.listing.append(
            {
                "line": record.line,
                "address": f"{record.address:04X}",
                "bytes": [f"{value:02X}" for value in data],
                "source": record.raw,
                "mnemonic": record.variant.mnemonic if record.variant else record.kind.upper(),
                "operands": list(record.operands) if record.operands else [],
                "cycles": record.variant.cycles if record.variant else 0,
            }
        )
        if record.kind == "instruction":
            program.instructions.append(
                {
                    "line": record.line,
                    "address": record.address,
                    "mnemonic": record.variant.mnemonic,
                    "operands": list(record.operands),
                    "raw": record.raw,
                    "size": record.size,
                    "cycles": record.variant.cycles,
                    "operation": record.variant.operation,
                    "flags": list(record.variant.flags),
                }
            )

    return program
