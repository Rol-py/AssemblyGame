"""Cycle-accurate-enough Intel 8085 CPU model.

Instructions are fetched as real opcodes from a 64 KB memory image produced
by :mod:`apps.emulator.assembler`. The assembler resolves labels; the CPU only
sees bytes, exactly as hardware would.
"""

from __future__ import annotations

import copy
import re

from .assembler import AssemblyProgram, assemble
from .explanations import describe_execution
from .specs import (
    OPCODE_TABLE,
    REGISTER_CODES,
    condition_met,
)

REGISTERS = ("A", "B", "C", "D", "E", "H", "L")
PAIRS = {"B": ("B", "C"), "D": ("D", "E"), "H": ("H", "L"), "SP": ("SP",)}
STACK_PAIRS = {**PAIRS, "PSW": ("A", "flags")}
FLAG_NAMES = ("S", "Z", "AC", "P", "CY")
MEMORY_KEY = re.compile(r"^memory:([0-9A-Fa-f]+)$")
INPUT_KEY = re.compile(r"^(?:input|port):([0-9A-Fa-f]+)$")
HEX_VALUE = re.compile(r"^[0-9A-Fa-f]+$")


def parse_content_number(value) -> int | None:
    """Parse the hex-first values used in seeded content (``"3C"``)."""

    if isinstance(value, bool):
        return int(value)
    if isinstance(value, int):
        return value
    if not isinstance(value, str):
        return None
    text = value.strip()
    try:
        if text.lower().startswith("0x"):
            return int(text, 16)
        if text.upper().endswith("H"):
            return int(text[:-1], 16)
        if HEX_VALUE.fullmatch(text):
            return int(text, 16)
        return int(text, 10)
    except ValueError:
        return None


def to_hex(value: int, width: int = 2) -> str:
    return f"{value & ((1 << (width * 4)) - 1):0{width}X}"


def set_szp(flags: dict, value: int) -> None:
    value &= 0xFF
    flags["S"] = 1 if value & 0x80 else 0
    flags["Z"] = 1 if value == 0 else 0
    flags["P"] = 1 if bin(value).count("1") % 2 == 0 else 0


def add_flags(flags: dict, left: int, right: int, carry_in: int = 0) -> int:
    total = (left & 0xFF) + (right & 0xFF) + carry_in
    result = total & 0xFF
    set_szp(flags, result)
    flags["CY"] = 1 if total > 0xFF else 0
    flags["AC"] = 1 if ((left & 0x0F) + (right & 0x0F) + carry_in) > 0x0F else 0
    return result


def subtract_flags(flags: dict, left: int, right: int, borrow_in: int = 0) -> int:
    difference = (left & 0xFF) - (right & 0xFF) - borrow_in
    result = difference & 0xFF
    set_szp(flags, result)
    flags["CY"] = 1 if difference < 0 else 0
    flags["AC"] = 1 if (left & 0x0F) < ((right & 0x0F) + borrow_in) else 0
    return result


def pack_flags(flags: dict) -> int:
    return (
        (flags["S"] << 7)
        | (flags["Z"] << 6)
        | (0 << 5)
        | (flags["AC"] << 4)
        | (0 << 3)
        | (flags["P"] << 2)
        | (1 << 1)
        | flags["CY"]
    )


def unpack_flags(value: int) -> dict:
    return {
        "S": (value >> 7) & 1,
        "Z": (value >> 6) & 1,
        "AC": (value >> 4) & 1,
        "P": (value >> 2) & 1,
        "CY": value & 1,
    }


class MachineError(Exception):
    """Raised for unrecoverable execution errors."""


class Machine:
    def __init__(self, program: AssemblyProgram | None = None):
        self.program = program
        self.regs = {name: 0 for name in REGISTERS}
        self.regs["SP"] = 0xFFFF
        self.pc = program.origin if program else 0
        self.flags = {name: 0 for name in FLAG_NAMES}
        self.memory = bytearray(0x10000)
        self.output: list[dict] = []
        self.input_ports: dict[int, int] = {}
        self.interrupts_enabled = False
        self.interrupt_mask = 0
        self.halted = False
        self.error: str | None = None
        self.trace: list[dict] = []
        self.cycles = 0
        self.steps = 0
        self.last_port: int | None = None
        self.origin = program.origin if program else 0

        if program:
            for address, value in program.memory_image.items():
                self.memory[address] = value & 0xFF

    # ------------------------------------------------------------------
    # Construction / state
    # ------------------------------------------------------------------

    @classmethod
    def from_source(cls, source: str, initial_state: dict | None = None, origin: int = 0):
        program = assemble(source, origin)
        machine = cls(program)
        machine.apply_initial_state(initial_state or {})
        if program.errors:
            machine.error = program.errors[0]
        return machine

    def apply_initial_state(self, state: dict) -> None:
        if not isinstance(state, dict):
            return
        for key, value in state.items():
            name = str(key).upper()
            if name in REGISTERS or name in {"SP", "PC"}:
                number = parse_content_number(value)
                if number is None:
                    continue
                if name == "PC":
                    self.pc = number & 0xFFFF
                else:
                    self.regs[name] = number & (0xFFFF if name == "SP" else 0xFF)
                continue
            if name == "FLAGS" and isinstance(value, dict):
                for flag, flag_value in value.items():
                    flag_name = str(flag).upper()
                    if flag_name in self.flags:
                        self.flags[flag_name] = 1 if parse_content_number(flag_value) else 0
                continue
            match = MEMORY_KEY.match(str(key))
            if match:
                number = parse_content_number(value)
                address = int(match.group(1), 16) & 0xFFFF
                if number is not None:
                    self.memory[address] = number & 0xFF
                continue
            match = INPUT_KEY.match(str(key))
            if match:
                number = parse_content_number(value)
                port = int(match.group(1), 16) & 0xFF
                if number is not None:
                    self.input_ports[port] = number & 0xFF
                continue

    def pair(self, name: str) -> int:
        name = name.upper()
        if name == "SP":
            return self.regs["SP"]
        high, low = PAIRS[name]
        return (self.regs[high] << 8) | self.regs[low]

    def set_pair(self, name: str, value: int) -> None:
        name = name.upper()
        value &= 0xFFFF
        if name == "SP":
            self.regs["SP"] = value
            return
        high, low = PAIRS[name]
        self.regs[high] = (value >> 8) & 0xFF
        self.regs[low] = value & 0xFF

    def read_register(self, name: str) -> int:
        name = name.upper()
        if name == "M":
            return self.memory[self.pair("H")]
        if name == "SP":
            return self.regs["SP"]
        return self.regs[name]

    def write_register(self, name: str, value: int) -> None:
        name = name.upper()
        if name == "M":
            self.memory[self.pair("H")] = value & 0xFF
            return
        if name == "SP":
            self.regs["SP"] = value & 0xFFFF
            return
        self.regs[name] = value & 0xFF

    def push_word(self, value: int) -> None:
        value &= 0xFFFF
        sp = (self.regs["SP"] - 1) & 0xFFFF
        self.memory[sp] = value >> 8
        sp = (sp - 1) & 0xFFFF
        self.memory[sp] = value & 0xFF
        self.regs["SP"] = sp

    def pop_word(self) -> int:
        low = self.memory[self.regs["SP"]]
        high = self.memory[(self.regs["SP"] + 1) & 0xFFFF]
        self.regs["SP"] = (self.regs["SP"] + 2) & 0xFFFF
        return (high << 8) | low

    # ------------------------------------------------------------------
    # Fetch / decode
    # ------------------------------------------------------------------

    def decode(self):
        opcode = self.memory[self.pc]
        variant = OPCODE_TABLE.get(opcode)
        if variant is None:
            raise MachineError(
                f"Invalid opcode {opcode:02X}H at {self.pc:04X}H."
            )
        operands: list[str] = []
        values: dict[str, int] = {}
        cursor = self.pc + 1
        for index, kind in enumerate(variant.source_types):
            fixed = variant.fixed_operands[index] if index < len(variant.fixed_operands) else None
            if kind == "r":
                name = str(fixed).upper()
                operands.append(name)
                values[name] = self.read_register(name)
            elif kind == "rp":
                name = str(fixed).upper()
                operands.append(name)
                values[name] = self.pair(name)
            elif kind == "rp_stack":
                name = str(fixed).upper()
                operands.append(name)
            elif kind == "rp_bd":
                name = str(fixed).upper()
                operands.append(name)
            elif kind == "n":
                restart = int(fixed)
                operands.append(str(restart))
                values["n"] = restart
            elif kind == "d8":
                value = self.memory[cursor & 0xFFFF]
                cursor += 1
                operands.append(f"{value:02X}H")
                values["d8"] = value
            elif kind == "port":
                value = self.memory[cursor & 0xFFFF]
                cursor += 1
                operands.append(f"{value:02X}H")
                values["port"] = value
            elif kind in {"addr", "d16"}:
                low = self.memory[cursor & 0xFFFF]
                high = self.memory[(cursor + 1) & 0xFFFF]
                value = low | (high << 8)
                cursor += 2
                operands.append(f"{value:04X}H")
                values["addr"] = value
                values["d16"] = value
        return variant, tuple(operands), values

    def line_for_address(self, address: int) -> int | None:
        if not self.program:
            return None
        for entry in self.program.listing:
            if int(entry["address"], 16) == address:
                return entry["line"]
        return None

    # ------------------------------------------------------------------
    # Execute
    # ------------------------------------------------------------------

    def step(self) -> dict | None:
        if self.halted or self.error:
            return None
        if self.pc < 0 or self.pc > 0xFFFF:
            self.error = f"Program counter {self.pc:04X}H is outside memory."
            return None

        address = self.pc
        try:
            variant, operands, values = self.decode()
        except MachineError as exc:
            self.error = str(exc)
            return None

        before_regs = dict(self.regs)
        before_regs["PC"] = self.pc
        before_flags = dict(self.flags)
        detail: dict = {}

        # Fetch always advances PC before execution, matching the hardware.
        self.pc = (self.pc + variant.size) & 0xFFFF
        self.cycles += variant.cycles
        self.steps += 1

        try:
            detail = self.execute(variant, operands, values, address)
        except (MachineError, KeyError, IndexError) as exc:
            self.error = str(exc) or "Instruction failed."
            return None

        after_regs = dict(self.regs)
        after_regs["PC"] = self.pc
        after_flags = dict(self.flags)
        instruction_text = " ".join([variant.mnemonic, *operands]).strip()
        entry = {
            "step": self.steps,
            "address": to_hex(address, 4),
            "line": self.line_for_address(address),
            "source": instruction_text,
            "mnemonic": variant.mnemonic,
            "operands": list(operands),
            "opcode": [to_hex(byte) for byte in self.memory[address:address + variant.size]],
            "cycles": variant.cycles,
            "before": {
                "regs": {key: to_hex(value, 2 if key != "PC" and key != "SP" else 4)
                         for key, value in before_regs.items()},
                "flags": before_flags,
            },
            "after": {
                "regs": {key: to_hex(value, 2 if key != "PC" and key != "SP" else 4)
                         for key, value in after_regs.items()},
                "flags": after_flags,
            },
            "halted": self.halted,
            "explanation": describe_execution(
                variant, operands, before_regs, before_flags,
                after_regs, after_flags, detail,
            ),
        }
        self.trace.append(entry)
        return entry

    def execute(self, variant, operands, values, address: int) -> dict:
        operation = variant.operation
        detail: dict = {}

        if operation == "MOV":
            source, destination = operands[1], operands[0]
            value = self.read_register(source)
            self.write_register(destination, value)
            detail.update(source=source, destination=destination, value=value)
        elif operation == "MVI":
            destination = operands[0]
            value = values["d8"]
            self.write_register(destination, value)
            detail.update(destination=destination, value=value)
        elif operation == "LXI":
            pair = operands[0]
            value = values["d16"]
            self.set_pair(pair, value)
            detail.update(pair=pair, value=value)
        elif operation == "LDA":
            address_value = values["addr"]
            value = self.memory[address_value]
            self.regs["A"] = value
            detail.update(address=address_value, value=value)
        elif operation == "STA":
            address_value = values["addr"]
            value = self.regs["A"]
            self.memory[address_value] = value
            detail.update(address=address_value, value=value)
        elif operation == "LHLD":
            address_value = values["addr"]
            self.regs["L"] = self.memory[address_value]
            self.regs["H"] = self.memory[(address_value + 1) & 0xFFFF]
            detail.update(address=address_value, value=self.pair("H"))
        elif operation == "SHLD":
            address_value = values["addr"]
            self.memory[address_value] = self.regs["L"]
            self.memory[(address_value + 1) & 0xFFFF] = self.regs["H"]
            detail.update(address=address_value, value=self.pair("H"))
        elif operation == "LDAX":
            pair = operands[0]
            address_value = self.pair(pair)
            value = self.memory[address_value]
            self.regs["A"] = value
            detail.update(pair=pair, address=address_value, value=value)
        elif operation == "STAX":
            pair = operands[0]
            address_value = self.pair(pair)
            value = self.regs["A"]
            self.memory[address_value] = value
            detail.update(pair=pair, address=address_value, value=value)
        elif operation == "XCHG":
            old_hl, old_de = self.pair("H"), self.pair("D")
            self.set_pair("H", old_de)
            self.set_pair("D", old_hl)
            detail.update(hl=old_de, de=old_hl)
        elif operation in {"ADD", "ADC", "ADI", "ACI"}:
            source = operands[0] if operation in {"ADD", "ADC"} else "d8"
            left = self.regs["A"]
            right = values.get(source, self.read_register(source) if operation in {"ADD", "ADC"} else values["d8"])
            carry_in = self.flags["CY"] if operation in {"ADC", "ACI"} else 0
            result = add_flags(self.flags, left, right, carry_in)
            self.regs["A"] = result
            detail.update(left=left, right=right, result=result, source=source, carry_in=carry_in)
        elif operation in {"SUB", "SBB", "SUI", "SBI", "CMP", "CPI"}:
            source = operands[0] if operation in {"SUB", "SBB", "CMP"} else "d8"
            register_value = self.read_register(source) if operation in {"SUB", "SBB", "CMP"} else values["d8"]
            left = self.regs["A"]
            borrow_in = self.flags["CY"] if operation in {"SBB", "SBI"} else 0
            result = subtract_flags(self.flags, left, register_value, borrow_in)
            if operation not in {"CMP", "CPI"}:
                self.regs["A"] = result
            detail.update(left=left, right=register_value, result=result,
                          source=source, borrow_in=borrow_in, compare=operation in {"CMP", "CPI"})
        elif operation in {"INR", "DCR"}:
            target = operands[0]
            old = self.read_register(target)
            carry = self.flags["CY"]
            if operation == "INR":
                result = (old + 1) & 0xFF
                self.flags["AC"] = 1 if (old & 0x0F) == 0x0F else 0
            else:
                result = (old - 1) & 0xFF
                self.flags["AC"] = 1 if (old & 0x0F) == 0 else 0
            set_szp(self.flags, result)
            self.flags["CY"] = carry
            self.write_register(target, result)
            detail.update(target=target, old=old, result=result)
        elif operation in {"INX", "DCX"}:
            pair = operands[0]
            old = self.pair(pair)
            self.set_pair(pair, old + 1 if operation == "INX" else old - 1)
            detail.update(pair=pair, old=old, result=self.pair(pair))
        elif operation == "DAD":
            pair = operands[0]
            left, right = self.pair("H"), self.pair(pair)
            result = left + right
            self.set_pair("H", result)
            self.flags["CY"] = 1 if result > 0xFFFF else 0
            detail.update(pair=pair, left=left, right=right, result=result & 0xFFFF)
        elif operation == "DAA":
            old = self.regs["A"]
            old_carry = self.flags["CY"]
            old_ac = self.flags["AC"]
            correction = 0
            if (old & 0x0F) > 9 or old_ac:
                correction += 0x06
            if old > 0x99 or old_carry:
                correction += 0x60
            result = (old + correction) & 0xFF
            set_szp(self.flags, result)
            self.flags["CY"] = 1 if old_carry or old > 0x99 else 0
            self.flags["AC"] = 1 if (old & 0x0F) > 9 or old_ac else 0
            self.regs["A"] = result
            detail.update(old=old, correction=correction, result=result)
        elif operation == "CMA":
            old = self.regs["A"]
            self.regs["A"] = (~old) & 0xFF
            detail.update(old=old, result=self.regs["A"])
        elif operation in {"ANA", "ANI", "ORA", "ORI", "XRA", "XRI"}:
            register_value = self.read_register(operands[0]) if operation in {"ANA", "ORA", "XRA"} else values["d8"]
            left = self.regs["A"]
            if operation in {"ANA", "ANI"}:
                result = left & register_value
            elif operation in {"ORA", "ORI"}:
                result = left | register_value
            else:
                result = left ^ register_value
            self.regs["A"] = result
            set_szp(self.flags, result)
            self.flags["CY"] = 0
            self.flags["AC"] = 0
            detail.update(left=left, right=register_value, result=result)
        elif operation in {"RLC", "RRC", "RAL", "RAR"}:
            old = self.regs["A"]
            old_carry = self.flags["CY"]
            if operation == "RLC":
                self.flags["CY"] = 1 if old & 0x80 else 0
                self.regs["A"] = ((old << 1) | (old >> 7)) & 0xFF
            elif operation == "RRC":
                self.flags["CY"] = 1 if old & 1 else 0
                self.regs["A"] = ((old >> 1) | ((old & 1) << 7)) & 0xFF
            elif operation == "RAL":
                self.flags["CY"] = 1 if old & 0x80 else 0
                self.regs["A"] = ((old << 1) | old_carry) & 0xFF
            else:
                self.flags["CY"] = 1 if old & 1 else 0
                self.regs["A"] = ((old >> 1) | (old_carry << 7)) & 0xFF
            detail.update(old=old, old_carry=old_carry, result=self.regs["A"])
        elif operation == "STC":
            self.flags["CY"] = 1
            detail.update(result=1)
        elif operation == "CMC":
            self.flags["CY"] ^= 1
            detail.update(result=self.flags["CY"])
        elif operation == "JMP":
            target = values["addr"]
            if condition_met(variant.condition, self.flags):
                self.pc = target
                detail.update(target=target, taken=True)
            else:
                detail.update(target=target, taken=False)
        elif operation == "CALL":
            target = values["addr"]
            if condition_met(variant.condition, self.flags):
                self.push_word(self.pc)
                self.pc = target
                detail.update(target=target, taken=True, return_address=self.pc)
            else:
                detail.update(target=target, taken=False)
        elif operation == "RET":
            if condition_met(variant.condition, self.flags):
                target = self.pop_word()
                self.pc = target
                detail.update(target=target, taken=True)
            else:
                detail.update(taken=False)
        elif operation == "RST":
            target = values["n"] * 8
            self.push_word(self.pc)
            self.pc = target
            detail.update(target=target, return_address=(self.regs["SP"] + 2) & 0xFFFF)
        elif operation == "PUSH":
            pair = operands[0]
            if pair == "PSW":
                value = (self.regs["A"] << 8) | pack_flags(self.flags)
            else:
                value = self.pair(pair)
            self.push_word(value)
            detail.update(pair=pair, value=value)
        elif operation == "POP":
            pair = operands[0]
            value = self.pop_word()
            if pair == "PSW":
                self.regs["A"] = (value >> 8) & 0xFF
                self.flags.update(unpack_flags(value & 0xFF))
            else:
                self.set_pair(pair, value)
            detail.update(pair=pair, value=value)
        elif operation == "XTHL":
            sp = self.regs["SP"]
            low, high = self.memory[sp], self.memory[(sp + 1) & 0xFFFF]
            self.memory[sp], self.memory[(sp + 1) & 0xFFFF] = self.regs["L"], self.regs["H"]
            self.regs["L"], self.regs["H"] = low, high
            detail.update(address=sp, memory_low=low, memory_high=high)
        elif operation == "SPHL":
            value = self.pair("H")
            self.regs["SP"] = value
            detail.update(value=value)
        elif operation == "PCHL":
            target = self.pair("H")
            self.pc = target
            detail.update(target=target)
        elif operation in {"IN", "OUT"}:
            port = values["port"]
            self.last_port = port
            if operation == "IN":
                value = self.input_ports.get(port, 0)
                self.regs["A"] = value
                detail.update(port=port, value=value)
            else:
                value = self.regs["A"]
                self.output.append({
                    "port": to_hex(port),
                    "value": to_hex(value),
                    "text": f"OUT {port:02X}H = {value:02X}H",
                })
                detail.update(port=port, value=value)
        elif operation == "NOP":
            detail.update(result="No operation")
        elif operation == "HLT":
            self.halted = True
            detail.update(result="Processor halted")
        elif operation == "DI":
            self.interrupts_enabled = False
            detail.update(result="Interrupts disabled")
        elif operation == "EI":
            self.interrupts_enabled = True
            detail.update(result="Interrupts enabled")
        elif operation == "RIM":
            value = self.interrupt_mask | (0x08 if self.interrupts_enabled else 0)
            self.regs["A"] = value
            detail.update(value=value)
        elif operation == "SIM":
            self.interrupt_mask = self.regs["A"] & 0x07
            self.interrupts_enabled = bool(self.regs["A"] & 0x08)
            detail.update(value=self.interrupt_mask)
        else:
            raise MachineError(f"Unsupported operation '{operation}'.")
        return detail

    def run(self, max_steps: int = 1000) -> None:
        if max_steps < 1 or max_steps > 100_000:
            raise MachineError("Execution limit must be between 1 and 100000 steps.")
        for _ in range(max_steps):
            if self.halted or self.error:
                return
            self.step()
        if not self.halted and not self.error:
            self.error = (
                f"Execution stopped after {max_steps} steps "
                "(possible infinite loop)."
            )

    # ------------------------------------------------------------------
    # Serialization
    # ------------------------------------------------------------------

    def memory_snapshot(self, addresses=None) -> dict:
        if addresses is None:
            addresses = (address for address, value in enumerate(self.memory) if value)
        return {
            to_hex(address, 4): to_hex(self.memory[address])
            for address in addresses
        }

    def serialize(self, include_trace: bool = True) -> dict:
        source = self.program.source if self.program else ""
        origin = self.origin
        line_by_address = {}
        if self.program:
            line_by_address = {
                entry["address"]: entry["line"] for entry in self.program.listing
            }
        regs = {name: to_hex(self.regs[name], 4 if name == "SP" else 2)
                for name in (*REGISTERS, "SP")}
        regs["PC"] = to_hex(self.pc, 4)
        data = {
            "regs": regs,
            "regsDecimal": {key: int(value, 16) for key, value in regs.items()},
            "flags": dict(self.flags),
            "pc": self.pc,
            "sp": self.regs["SP"],
            "memory": self.memory_snapshot(),
            "memoryBytes": sum(1 for value in self.memory if value),
            "output": list(self.output),
            "inputPorts": {to_hex(port): to_hex(value)
                           for port, value in self.input_ports.items()},
            "halted": self.halted,
            "error": self.error,
            "steps": self.steps,
            "cycles": self.cycles,
            "lastPort": to_hex(self.last_port) if self.last_port is not None else None,
            "currentLine": self.line_for_address(self.pc),
            "instructions": self.program.instructions if self.program else [],
            "labels": {key: to_hex(value, 4) for key, value in self.program.labels.items()}
            if self.program else {},
            "lineByAddress": line_by_address,
            "source": source,
            "origin": origin,
            "assemblerErrors": list(self.program.errors) if self.program else [],
        }
        if include_trace:
            data["trace"] = list(self.trace)
        return data

    def snapshot(self) -> dict:
        """Compact machine state that can be sent back for stateless stepping."""

        return {
            "version": 1,
            "regs": dict(self.regs),
            "pc": self.pc,
            "flags": dict(self.flags),
            "memory": {
                to_hex(address, 4): value
                for address, value in enumerate(self.memory) if value
            },
            "output": copy.deepcopy(self.output),
            "inputPorts": dict(self.input_ports),
            "interruptsEnabled": self.interrupts_enabled,
            "interruptMask": self.interrupt_mask,
            "halted": self.halted,
            "error": self.error,
            "trace": copy.deepcopy(self.trace),
            "cycles": self.cycles,
            "steps": self.steps,
            "lastPort": self.last_port,
            "source": self.program.source if self.program else "",
            "origin": self.origin,
        }

    @classmethod
    def restore(cls, snapshot: dict) -> "Machine":
        if not isinstance(snapshot, dict) or snapshot.get("version") != 1:
            raise MachineError("Invalid or unsupported machine state token.")
        program = assemble(snapshot.get("source", ""), snapshot.get("origin", 0))
        machine = cls(program)
        for name in REGISTERS + ("SP",):
            machine.regs[name] = int(snapshot.get("regs", {}).get(name, machine.regs[name]))
        machine.pc = int(snapshot.get("pc", 0)) & 0xFFFF
        machine.flags.update({
            name: int(snapshot.get("flags", {}).get(name, 0)) & 1
            for name in FLAG_NAMES
        })
        machine.memory = bytearray(0x10000)
        for address_text, value in snapshot.get("memory", {}).items():
            machine.memory[int(address_text, 16) & 0xFFFF] = int(value) & 0xFF
        machine.output = copy.deepcopy(snapshot.get("output", []))
        machine.input_ports = {
            int(port, 16) if isinstance(port, str) else int(port): int(value)
            for port, value in snapshot.get("inputPorts", {}).items()
        }
        machine.interrupts_enabled = bool(snapshot.get("interruptsEnabled", False))
        machine.interrupt_mask = int(snapshot.get("interruptMask", 0)) & 0xFF
        machine.halted = bool(snapshot.get("halted", False))
        machine.error = snapshot.get("error")
        machine.trace = copy.deepcopy(snapshot.get("trace", []))
        machine.cycles = int(snapshot.get("cycles", 0))
        machine.steps = int(snapshot.get("steps", 0))
        machine.last_port = snapshot.get("lastPort")
        return machine
