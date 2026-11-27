"""Human-readable explanations for executed 8085 instructions."""

from __future__ import annotations

from .specs import CONDITIONS


def hx(value: int, width: int = 2) -> str:
    return f"{value & ((1 << (width * 4)) - 1):0{width}X}H"


def flag_text(before: dict, after: dict) -> dict:
    changed = {}
    for name in ("S", "Z", "AC", "P", "CY"):
        if before.get(name) != after.get(name):
            changed[name] = {"from": before.get(name), "to": after.get(name)}
    return changed


def describe_execution(variant, operands, before_regs, before_flags,
                       after_regs, after_flags, detail) -> dict:
    """Return a structured, student-facing explanation of one step."""

    operation = variant.operation
    mnemonic = variant.mnemonic
    instruction = " ".join([mnemonic, *operands]).strip()
    source = operands[0] if operands else ""

    previous: dict[str, str] = {}
    result: dict[str, str] = {}
    narrative = ""
    notation = ""

    def previous_reg(name: str) -> None:
        if name == "PC":
            previous["PC"] = hx(before_regs.get("PC", 0), 4)
        elif name == "SP":
            previous["SP"] = hx(before_regs.get("SP", 0), 4)
        else:
            previous[name] = hx(before_regs.get(name, 0))

    def result_reg(name: str, value: int | None = None) -> None:
        if value is None:
            value = after_regs.get(name, 0)
        result[name] = hx(value, 4 if name in {"PC", "SP"} else 2)

    if operation == "MOV":
        src, dst = detail.get("source", source), detail.get("destination", operands[0] if operands else "")
        previous_reg(src if src in before_regs else "A")
        result_reg(dst, detail.get("value"))
        narrative = (
            "The source operand is copied into the destination. The source itself is unchanged."
        )
        notation = f"{dst} ← {src}"
    elif operation == "MVI":
        dst = detail.get("destination", source)
        previous[f"Immediate"] = hx(detail.get("value", 0))
        result_reg(dst, detail.get("value"))
        narrative = "An immediate 8-bit value is loaded into the destination."
        notation = f"{dst} ← {hx(detail.get('value', 0))}"
    elif operation == "LXI":
        pair = detail.get("pair", source)
        previous["Immediate"] = hx(detail.get("value", 0), 4)
        result[pair] = hx(detail.get("value", 0), 4)
        narrative = "A 16-bit little-endian immediate is loaded into the register pair."
        notation = f"{pair} ← {hx(detail.get('value', 0), 4)}"
    elif operation in {"LDA", "STA", "LHLD", "SHLD", "LDAX", "STAX"}:
        address = detail.get("address", 0)
        previous["Address"] = hx(address, 4)
        if operation == "LDA":
            result_reg("A", detail.get("value"))
            narrative = "The byte stored at the direct address is loaded into the accumulator."
            notation = "A ← M[address]"
        elif operation == "STA":
            previous_reg("A")
            result[f"M[{hx(address, 4)}]"] = hx(detail.get("value", 0))
            narrative = "The accumulator is written to the direct memory address."
            notation = "M[address] ← A"
        elif operation == "LHLD":
            result["H"] = hx((detail.get("value", 0) >> 8), 2)
            result["L"] = hx(detail.get("value", 0), 2)
            narrative = "The low byte is loaded into L and the next byte into H from direct memory."
            notation = "L ← M[address], H ← M[address+1]"
        elif operation == "SHLD":
            result[f"M[{hx(address, 4)}]"] = hx(after_regs.get("L", 0))
            result[f"M[{hx((address + 1) & 0xFFFF, 4)}]"] = hx(after_regs.get("H", 0))
            narrative = "L is written to the address and H to the following address."
            notation = "M[address] ← L, M[address+1] ← H"
        elif operation == "LDAX":
            result_reg("A", detail.get("value"))
            narrative = "The byte addressed by the B or D register pair is loaded into A."
            notation = "A ← M[rp]"
        else:
            previous_reg("A")
            result[f"M[{hx(address, 4)}]"] = hx(detail.get("value", 0))
            narrative = "The accumulator is written to the memory address held in B or D."
            notation = "M[rp] ← A"
    elif operation == "XCHG":
        previous["HL"] = hx(detail.get("de", 0), 4)
        previous["DE"] = hx(detail.get("hl", 0), 4)
        result["HL"] = hx(detail.get("hl", 0), 4)
        result["DE"] = hx(detail.get("de", 0), 4)
        narrative = "The HL and DE register pairs exchange their 16-bit contents."
        notation = "HL ↔ DE"
    elif operation in {"ADD", "ADC", "ADI", "ACI"}:
        previous_reg("A")
        previous[source] = source if source.endswith("H") else hx(detail.get("right", 0))
        result_reg("A", detail.get("result"))
        if detail.get("carry_in"):
            previous["CY"] = "1"
        narrative = {
            "ADD": "The operand is added to the accumulator.",
            "ADC": "The operand and the previous carry flag are added to the accumulator.",
            "ADI": "An immediate byte is added to the accumulator.",
            "ACI": "An immediate byte and the previous carry flag are added to the accumulator.",
        }[operation]
        notation = "A ← A + " + (source if source else "d8")
        if detail.get("carry_in"):
            notation += " + CY"
    elif operation in {"SUB", "SBB", "SUI", "SBI", "CMP", "CPI"}:
        previous_reg("A")
        previous[source if source.endswith("H") else "Operand"] = hx(detail.get("right", 0))
        if detail.get("borrow_in"):
            previous["Borrow"] = "1 (CY was 1)"
        if detail.get("compare"):
            result["Difference"] = hx(detail.get("result", 0))
            narrative = (
                "The operand is subtracted from A only to set flags; "
                "the accumulator is not modified."
            )
        else:
            result_reg("A", detail.get("result"))
            narrative = "The operand is subtracted from the accumulator."
        notation = "A − " + (source if source else "d8")
        if detail.get("borrow_in"):
            notation += " − borrow"
        if detail.get("compare"):
            notation = "Flags ← A − " + (source if source else "d8")
    elif operation in {"INR", "DCR"}:
        target = detail.get("target", source)
        previous[target] = hx(detail.get("old", 0))
        result[target] = hx(detail.get("result", 0))
        previous["CY"] = str(before_flags.get("CY"))
        narrative = (
            "The target is incremented by one. The carry flag is preserved."
            if operation == "INR" else
            "The target is decremented by one. The carry flag is preserved."
        )
        notation = f"{target} ← {target} + 1" if operation == "INR" else f"{target} ← {target} − 1"
    elif operation in {"INX", "DCX"}:
        pair = detail.get("pair", source)
        previous[pair] = hx(detail.get("old", 0), 4)
        result[pair] = hx(detail.get("result", 0), 4)
        narrative = "The 16-bit register pair is adjusted; no flags are affected."
        notation = f"{pair} ← {pair} + 1" if operation == "INX" else f"{pair} ← {pair} − 1"
    elif operation == "DAD":
        pair = detail.get("pair", source)
        previous["HL"] = hx(detail.get("left", 0), 4)
        previous[pair] = hx(detail.get("right", 0), 4)
        result["HL"] = hx(detail.get("result", 0), 4)
        narrative = "The register pair is added to HL as a 16-bit value. Only CY changes."
        notation = f"HL ← HL + {pair}"
    elif operation == "DAA":
        previous["A"] = hx(detail.get("old", 0))
        previous["AC"] = str(before_flags.get("AC"))
        previous["CY"] = str(before_flags.get("CY"))
        result["A"] = hx(detail.get("result", 0))
        narrative = (
            "The accumulator is adjusted after BCD arithmetic. "
            f"Correction applied: {hx(detail.get('correction', 0))}."
        )
        notation = "A ← decimal-adjust(A)"
    elif operation == "CMA":
        previous_reg("A")
        result_reg("A", detail.get("result"))
        narrative = "Every bit of the accumulator is inverted. No flags are affected."
        notation = "A ← NOT A"
    elif operation in {"ANA", "ANI", "ORA", "ORI", "XRA", "XRI"}:
        previous_reg("A")
        previous[source if source.endswith("H") else "Operand"] = hx(detail.get("right", 0))
        result_reg("A", detail.get("result"))
        symbol = {"ANA": "AND", "ANI": "AND", "ORA": "OR", "ORI": "OR",
                  "XRA": "XOR", "XRI": "XOR"}[operation]
        narrative = f"A bitwise {symbol} is performed with the accumulator. CY and AC are cleared."
        notation = f"A ← A {symbol} " + (source if source else "d8")
    elif operation in {"RLC", "RRC", "RAL", "RAR"}:
        previous_reg("A")
        previous["CY"] = str(before_flags.get("CY"))
        result_reg("A", detail.get("result"))
        narrative = {
            "RLC": "The accumulator is rotated left; bit 7 moves into CY and back into bit 0.",
            "RRC": "The accumulator is rotated right; bit 0 moves into CY and back into bit 7.",
            "RAL": "The accumulator is rotated left through carry; old CY enters bit 0.",
            "RAR": "The accumulator is rotated right through carry; old CY enters bit 7.",
        }[operation]
        notation = f"A ← rotate-{operation[1:].lower()}(A)"
    elif operation in {"STC", "CMC"}:
        previous["CY"] = str(before_flags.get("CY"))
        result["CY"] = str(after_flags.get("CY"))
        narrative = "The carry flag is set." if operation == "STC" else "The carry flag is complemented."
        notation = "CY ← 1" if operation == "STC" else "CY ← NOT CY"
    elif operation == "JMP":
        previous["PC"] = hx(detail.get("target", 0), 4)
        if detail.get("taken"):
            result["PC"] = hx(detail.get("target", 0), 4)
            narrative = "Execution branches unconditionally to the target address."
        else:
            result["PC"] = hx(after_regs.get("PC", 0), 4)
            narrative = "The condition is false, so execution continues sequentially."
        notation = "PC ← target" if detail.get("taken") else "PC ← PC + size"
    elif operation in {"CALL", "RET", "RST"}:
        narrative = {
            "CALL": "The return address is pushed on the stack and execution branches to the subroutine.",
            "RET": "A return address is popped from the stack into PC.",
            "RST": "The return address is pushed and PC jumps to the fixed restart vector (n × 8).",
        }[operation]
        if "target" in detail:
            previous["PC"] = hx(before_regs.get("PC", 0), 4)
            result["PC"] = hx(detail["target"], 4)
        if "target" in detail and not detail.get("taken", True):
            narrative = "The condition is false, so no branch or stack operation occurs."
        notation = f"{operation} (n = {detail.get('target', 0) // 8})" if operation == "RST" else operation
    elif operation == "PUSH":
        pair = detail.get("pair", source)
        previous[pair] = hx(detail.get("value", 0), 4 if pair != "PSW" else 4)
        previous["SP"] = hx(before_regs.get("SP", 0), 4)
        result["SP"] = hx(after_regs.get("SP", 0), 4)
        narrative = "The value is written to the stack and SP is decremented by two."
        notation = f"SP ← SP − 2; M[SP] ← {pair}"
    elif operation == "POP":
        pair = detail.get("pair", source)
        result[pair] = hx(detail.get("value", 0), 4 if pair != "PSW" else 4)
        previous["SP"] = hx(before_regs.get("SP", 0), 4)
        result["SP"] = hx(after_regs.get("SP", 0), 4)
        narrative = "The value is read from the stack and SP is incremented by two."
        notation = f"{pair} ← M[SP]; SP ← SP + 2"
    elif operation == "XTHL":
        previous["HL"] = hx(before_regs["H"] << 8 | before_regs["L"], 4)
        result["HL"] = hx(after_regs["H"] << 8 | after_regs["L"], 4)
        narrative = "HL is exchanged with the two bytes at the top of the stack."
        notation = "HL ↔ M[SP], M[SP+1]"
    elif operation in {"SPHL", "PCHL"}:
        target = "SP" if operation == "SPHL" else "PC"
        previous["HL"] = hx(before_regs["H"] << 8 | before_regs["L"], 4)
        result[target] = hx(detail.get("value", detail.get("target", 0)), 4)
        narrative = "The 16-bit contents of HL are copied into the target pointer."
        notation = f"{target} ← HL"
    elif operation in {"IN", "OUT"}:
        previous["Port"] = hx(detail.get("port", 0))
        if operation == "IN":
            result["A"] = hx(detail.get("value", 0))
            narrative = "A byte is read from the selected input port into the accumulator."
            notation = "A ← input[port]"
        else:
            previous["A"] = hx(before_regs.get("A", 0))
            result["Output"] = hx(detail.get("value", 0))
            narrative = "The accumulator byte is sent to the selected output port."
            notation = "output[port] ← A"
    elif operation == "HLT":
        narrative = "The processor halts. No further instructions execute."
        notation = "HALT"
    elif operation in {"NOP", "DI", "EI", "RIM", "SIM"}:
        narrative = {
            "NOP": "No operation is performed; only PC and timing advance.",
            "DI": "Interrupt recognition is disabled.",
            "EI": "Interrupt recognition is enabled after the next instruction.",
            "RIM": "The interrupt mask and enable state are read into A.",
            "SIM": "The accumulator configures the interrupt mask and enable state.",
        }[operation]
        notation = operation
    else:
        narrative = f"{mnemonic} was executed."
        notation = instruction

    return {
        "instruction": instruction,
        "text": narrative,
        "operation": notation,
        "previous": previous,
        "result": result,
        "flags": flag_text(before_flags, after_flags),
        "mnemonic": mnemonic,
        "condition": variant.condition,
        "conditionMeaning": CONDITIONS.get(variant.condition) if variant.condition else None,
    }
