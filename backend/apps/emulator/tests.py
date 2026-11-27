"""Automated tests for the Intel 8085 emulator, assembler, and APIs."""

import uuid

from django.core.management import call_command
from django.test import TestCase
from rest_framework.test import APITestCase

from apps.content.models import Challenge, DetectiveCase, Question

from .assembler import assemble
from .machine import Machine
from .validation import check_constraints, compare_state


def run(source, initial_state=None, max_steps=100):
    machine = Machine.from_source(source, initial_state or {})
    machine.run(max_steps)
    return machine


class AssemblerTests(TestCase):
    def test_common_instruction_sizes_and_opcodes(self):
        program = assemble("MVI A,35H\nMOV B,A\nLXI H,2500H\nSTA 2400H\nHLT\n")
        self.assertEqual(program.errors, [])
        self.assertEqual(
            [entry["bytes"] for entry in program.listing],
            [["3E", "35"], ["47"], ["21", "00", "25"], ["32", "00", "24"], ["76"]],
        )
        self.assertEqual(program.labels, {})

    def test_labels_and_directives(self):
        source = """
        MAX EQU 05H
        ORG 2000H
        START: MVI B,MAX
        LOOP: DCR B
        JNZ LOOP
        TABLE: DB 1,2,3
        END
        """
        program = assemble(source)
        self.assertEqual(program.errors, [])
        self.assertEqual(program.constants["MAX"], 5)
        self.assertEqual(program.labels["START"], 0x2000)
        self.assertEqual(program.labels["TABLE"], 0x2006)
        self.assertEqual(program.memory_image[0x2006], 1)
        self.assertEqual(program.memory_image[0x2008], 3)

    def test_invalid_syntax_and_operands(self):
        self.assertTrue(assemble("MVI,A 35H").errors)
        self.assertIn("MOV M,M", assemble("MOV M,M").errors[0])
        self.assertTrue(assemble("ADD B,C").errors)
        self.assertTrue(assemble("INR X").errors)
        self.assertTrue(assemble("LDAX H").errors)
        self.assertTrue(assemble("MVI A,100H").errors)


class ArithmeticTests(TestCase):
    def test_add_flags(self):
        machine = run("MVI A,0FH\nMVI B,01H\nADD B\nHLT\n")
        self.assertEqual(machine.regs["A"], 0x10)
        self.assertEqual(machine.flags["AC"], 1)
        self.assertEqual(machine.flags["CY"], 0)
        self.assertEqual(machine.flags["P"], 0)
        self.assertEqual(machine.flags["Z"], 0)

    def test_subtract_sets_carry_on_borrow(self):
        machine = run("SUB B\nHLT\n", {"A": "10", "B": "20"})
        self.assertEqual(machine.regs["A"], 0xF0)
        self.assertEqual(machine.flags["CY"], 1)

    def test_adc_uses_carry(self):
        machine = run("ADC B\nHLT\n", {"A": "FF", "B": "00", "FLAGS": {"CY": 1}})
        self.assertEqual(machine.regs["A"], 0)
        self.assertEqual(machine.flags["CY"], 1)
        self.assertEqual(machine.flags["AC"], 1)

    def test_sbb_uses_borrow_flag(self):
        machine = run("SBB D\nHLT\n", {"A": "12", "D": "00", "FLAGS": {"CY": 1}})
        self.assertEqual(machine.regs["A"], 0x11)
        machine = run("SBB D\nHLT\n", {"A": "12", "D": "00", "FLAGS": {"CY": 0}})
        self.assertEqual(machine.regs["A"], 0x12)

    def test_inr_preserves_carry(self):
        machine = run("INR A\nHLT\n", {"A": "FF", "FLAGS": {"CY": 1}})
        self.assertEqual(machine.regs["A"], 0)
        self.assertEqual(machine.flags["Z"], 1)
        self.assertEqual(machine.flags["AC"], 1)
        self.assertEqual(machine.flags["CY"], 1)

    def test_dcr_preserves_carry(self):
        machine = run("DCR A\nHLT\n", {"A": "00", "FLAGS": {"CY": 1}})
        self.assertEqual(machine.regs["A"], 0xFF)
        self.assertEqual(machine.flags["AC"], 1)
        self.assertEqual(machine.flags["CY"], 1)

    def test_dad_changes_only_carry(self):
        machine = run("DAD D\nHLT\n", {"H": "FF", "L": "FF", "D": "00", "E": "01",
                                      "FLAGS": {"Z": 1, "S": 1}})
        self.assertEqual(machine.pair("H"), 0)
        self.assertEqual(machine.flags["CY"], 1)
        self.assertEqual(machine.flags["Z"], 1)
        self.assertEqual(machine.flags["S"], 1)

    def test_daa_bcd_correction(self):
        machine = run("MVI A,15H\nMVI B,27H\nADD B\nDAA\nHLT\n")
        self.assertEqual(machine.regs["A"], 0x42)
        self.assertEqual(machine.flags["CY"], 0)

    def test_compare_does_not_change_accumulator(self):
        machine = run("CMP B\nHLT\n", {"A": "50", "B": "60"})
        self.assertEqual(machine.regs["A"], 0x50)
        self.assertEqual(machine.flags["CY"], 1)


class LogicalTests(TestCase):
    def test_ani_clears_carry_and_auxiliary_carry(self):
        machine = run("ANI 0FH\nHLT\n", {"A": "F0", "FLAGS": {"CY": 1, "AC": 1}})
        self.assertEqual(machine.regs["A"], 0)
        self.assertEqual(machine.flags["Z"], 1)
        self.assertEqual(machine.flags["P"], 1)
        self.assertEqual(machine.flags["CY"], 0)
        self.assertEqual(machine.flags["AC"], 0)

    def test_cma_does_not_change_flags(self):
        machine = run("CMA\nHLT\n", {
            "A": "55",
            "FLAGS": {"S": 1, "Z": 1, "AC": 1, "P": 1, "CY": 1},
        })
        self.assertEqual(machine.regs["A"], 0xAA)
        self.assertTrue(all(value == 1 for value in machine.flags.values()))

    def test_rotates(self):
        machine = run("RLC\nRAL\nHLT\n", {"A": "81", "FLAGS": {"CY": 0}})
        # RLC: 81 -> 03, CY=1. RAL: 03 -> 07, CY=0.
        self.assertEqual(machine.regs["A"], 0x07)
        self.assertEqual(machine.flags["CY"], 0)

    def test_stc_cmc(self):
        machine = run("STC\nCMC\nHLT\n", {"FLAGS": {"CY": 0}})
        self.assertEqual(machine.flags["CY"], 0)


class DataTransferTests(TestCase):
    def test_mov_mvi_lxi(self):
        machine = run("MVI A,3CH\nMOV B,A\nLXI H,2500H\nHLT\n")
        self.assertEqual(machine.regs["A"], 0x3C)
        self.assertEqual(machine.regs["B"], 0x3C)
        self.assertEqual(machine.pair("H"), 0x2500)

    def test_direct_memory_transfer(self):
        machine = run("MVI A,5AH\nSTA 2500H\nMVI A,00H\nLDA 2500H\nHLT\n")
        self.assertEqual(machine.memory[0x2500], 0x5A)
        self.assertEqual(machine.regs["A"], 0x5A)

    def test_lhld_shld(self):
        machine = run("LXI H,1234H\nSHLD 3000H\nLXI H,0000H\nLHLD 3000H\nHLT\n")
        self.assertEqual(machine.pair("H"), 0x1234)
        self.assertEqual(machine.memory[0x3000], 0x34)
        self.assertEqual(machine.memory[0x3001], 0x12)

    def test_ldax_stax_and_xchg(self):
        machine = run("MVI A,77H\nLXI B,2100H\nSTAX B\nMVI A,00H\nLDAX B\n"
                      "LXI D,AAAAH\nXCHG\nHLT\n")
        self.assertEqual(machine.memory[0x2100], 0x77)
        self.assertEqual(machine.regs["A"], 0x77)
        self.assertEqual(machine.pair("H"), 0xAAAA)


class MemoryAndStackTests(TestCase):
    def test_push_pop_psw(self):
        machine = run("MVI A,3CH\nSTC\nPUSH PSW\nMVI A,00H\nPOP PSW\nHLT\n")
        self.assertEqual(machine.regs["A"], 0x3C)
        self.assertEqual(machine.flags["CY"], 1)
        self.assertEqual(machine.regs["SP"], 0xFFFF)

    def test_xthl(self):
        machine = run("XTHL\nHLT\n", {
            "H": "12", "L": "34", "SP": "2000",
            "memory:2000": "AA", "memory:2001": "BB",
        })
        self.assertEqual(machine.pair("H"), 0xBBAA)
        self.assertEqual(machine.memory[0x2000], 0x34)
        self.assertEqual(machine.memory[0x2001], 0x12)

    def test_sphl(self):
        machine = run("SPHL\nHLT\n", {"H": "20", "L": "00", "SP": "FFFF"})
        self.assertEqual(machine.regs["SP"], 0x2000)


class BranchingTests(TestCase):
    def test_jnz_loop(self):
        machine = run("MVI B,03H\nLOOP: INR A\nDCR B\nJNZ LOOP\nHLT\n")
        self.assertEqual(machine.regs["A"], 3)
        self.assertEqual(machine.regs["B"], 0)

    def test_conditional_call_and_ret(self):
        machine = run("MVI B,01H\nCZ ROUTINE\nHLT\nROUTINE: MVI C,AAH\nRET\n")
        self.assertEqual(machine.regs["C"], 0)
        machine = run("MVI B,00H\nCZ ROUTINE\nHLT\nROUTINE: MVI C,AAH\nRET\n",
                      {"FLAGS": {"Z": 1}})
        self.assertEqual(machine.regs["C"], 0xAA)

    def test_rst_vector(self):
        machine = run("MVI A,01H\nRST 1\nHLT\nORG 8\nMVI A,7EH\nRET\n",
                      {"SP": "2000"})
        self.assertEqual(machine.regs["A"], 0x7E)
        self.assertEqual(machine.regs["SP"], 0x2000)


class InvalidInstructionTests(TestCase):
    def test_invalid_opcode_stops_execution(self):
        program = assemble("NOP\nHLT\n")
        program.memory_image[program.origin + 1] = 0xDD
        machine = Machine(program)
        machine.run(10)
        self.assertIn("Invalid opcode DD", machine.error or "")

    def test_assembler_errors_surface_in_machine(self):
        machine = Machine.from_source("MOV M,M\n")
        self.assertIsNotNone(machine.error)

    def test_run_limit(self):
        machine = run("LOOP: JMP LOOP\n", max_steps=25)
        self.assertIn("after 25 steps", machine.error or "")


class ValidationTests(TestCase):
    def test_compare_state(self):
        machine = run("MVI A,3CH\nSTA 2500H\nHLT\n")
        result = compare_state(machine, {"A": "3C", "memory:2500": "3C"})
        self.assertTrue(result["ok"], result["failures"])
        result = compare_state(machine, {"A": "3D"})
        self.assertFalse(result["ok"])
        self.assertIn("A expected", result["failures"][0])

    def test_constraints(self):
        result = check_constraints("MVI A,1\nADD B\nHLT\n", {
            "instruction_limit": 3,
            "banned_instructions": ["SUB"],
        })
        self.assertTrue(result["ok"], result["failures"])
        result = check_constraints("MOV M,A\nHLT\n", {"no_temporary_memory": True})
        self.assertFalse(result["ok"])
        result = check_constraints("MOV B,C\nHLT\n", {"minimum_instructions": 3})
        self.assertFalse(result["ok"])


class EmulatorApiTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("seed_content", verbosity=0)

    def test_assemble_api(self):
        response = self.client.post("/api/emulator/assemble/", {
            "source": "MVI A,35H\nHLT\n",
        }, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["listing"][0]["bytes"], ["3E", "35"])
        self.assertTrue(response.data["ok"])

    def test_execute_and_step_api(self):
        launch = self.client.post("/api/emulator/execute/", {
            "source": "MVI A,3CH\nINR A\nHLT\n",
            "max_steps": 10,
        }, format="json")
        self.assertEqual(launch.status_code, 200)
        self.assertEqual(launch.data["regs"]["A"], "3D")
        self.assertTrue(launch.data["halted"])

        first = self.client.post("/api/emulator/step/", {
            "source": "MVI A,3CH\nINR A\nHLT\n",
        }, format="json")
        self.assertEqual(first.status_code, 200)
        self.assertEqual(first.data["regs"]["A"], "3C")
        second = self.client.post("/api/emulator/step/", {
            "machine": first.data["machine"],
        }, format="json")
        self.assertEqual(second.status_code, 200)
        self.assertEqual(second.data["regs"]["A"], "3D")
        self.assertEqual(second.data["lastStep"]["explanation"]["mnemonic"], "INR")

    def test_memory_api(self):
        executed = self.client.post("/api/emulator/execute/", {
            "source": "MVI A,7FH\nLXI H,2600H\nMOV M,A\nHLT\n",
        }, format="json")
        response = self.client.post("/api/emulator/memory/", {
            "machine": executed.data["machine"],
            "start": "2600",
            "length": 2,
        }, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["memory"]["2600"], "7F")

    def test_validate_api(self):
        response = self.client.post("/api/emulator/validate/", {
            "slug": "challenge-sum-three",
            "source": "ADD B\nADD C\nHLT\n",
            "content_type": "challenge",
        }, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["ok"], response.data["failures"])

    def test_validate_api_accepts_exercise_content(self):
        response = self.client.post("/api/emulator/validate/", {
            "slug": "gamemode-add-two-registers",
            "source": "MVI A,3CH\nHLT\n",
            "content_type": "exercise",
        }, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.data["ok"])
        self.assertTrue(response.data["failures"])

    def test_question_bank_hides_answers_until_check(self):
        questions = self.client.get("/api/content/questions/?mode=mnemonic")
        self.assertEqual(questions.status_code, 200)
        self.assertNotIn("answer", questions.data[0])
        self.assertNotIn("explanation", questions.data[0])
        checked = self.client.post("/api/content/questions/q-decimal-to-hex-92/check/", {
            "answer": "5C",
        }, format="json")
        self.assertEqual(checked.status_code, 200)
        self.assertTrue(checked.data["correct"])
        self.assertIn("explanation", checked.data)

        numeric = self.client.post("/api/content/questions/q-hex-to-decimal-FF/check/", {
            "answer": "255",
        }, format="json")
        self.assertTrue(numeric.data["correct"], numeric.data["failures"])

    def test_question_check_executes_program(self):
        checked = self.client.post("/api/content/questions/q-trace-memory-pointer/check/", {
            "answer": "3CH",
        }, format="json")
        self.assertEqual(checked.status_code, 200)
        self.assertTrue(checked.data["correct"], checked.data["failures"])
        self.assertTrue(checked.data["trace"])

    def test_prediction_answer_is_compared_to_executed_result(self):
        correct = self.client.post("/api/content/questions/q-predict-add-result/check/", {
            "answer": "2EH",
        }, format="json")
        self.assertTrue(correct.data["correct"], correct.data["failures"])

        wrong = self.client.post("/api/content/questions/q-predict-add-result/check/", {
            "answer": "2DH",
        }, format="json")
        self.assertFalse(wrong.data["correct"])
        self.assertTrue(any("prediction" in item.lower() for item in wrong.data["failures"]))

        missing = self.client.post("/api/content/questions/q-predict-add-result/check/", {}, format="json")
        self.assertFalse(missing.data["correct"])
        self.assertTrue(any("prediction" in item.lower() for item in missing.data["failures"]))

    def test_question_progress_is_recorded_for_guest_profile(self):
        question = Question.objects.get(slug="q-decimal-to-hex-92")
        key = str(uuid.uuid4())
        response = self.client.post("/api/progress/attempts/", {
            "content_type": "question",
            "content_id": question.id,
            "status": "completed",
            "score": 100,
            "metadata": {"mode": question.mode, "title": question.title},
        }, format="json", HTTP_X_PROFILE_KEY=key)
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["xp_awarded"], question.xp_reward)
        mnemonic_total = next(
            item["total"] for item in response.data["dashboard"]["mode_stats"]
            if item["mode"] == "mnemonic"
        )
        self.assertGreaterEqual(mnemonic_total, 1)

        dashboard = self.client.get("/api/progress/dashboard/", HTTP_X_PROFILE_KEY=key)
        self.assertEqual(dashboard.status_code, 200)
        self.assertTrue(any(
            item["content_type"] == "question" and item["title"] == question.title
            for item in dashboard.data["recent_activity"]
        ))

    def test_challenge_restrictions_are_serialized(self):
        challenge = Challenge.objects.get(slug="boss-multibyte-addition")
        response = self.client.get(f"/api/content/challenges/{challenge.slug}/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["required_pairs"], ["H", "D"])
        self.assertTrue(Question.objects.filter(slug="q-write-program-two-instructions").exists())

    def test_detective_cases_hide_sensitive_fields(self):
        response = self.client.get("/api/content/detective/cases/")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data)
        for hidden in ("answer", "explanation", "correction", "culprit_line", "expected_state"):
            self.assertNotIn(hidden, response.data[0])

    def test_all_five_detective_stages_check_correctly(self):
        for stage in range(1, 6):
            with self.subTest(stage=stage):
                cases = list(DetectiveCase.objects.filter(stage=stage).order_by("sort_order"))
                self.assertTrue(cases)
                for case in cases:
                    response = self.client.post(
                        f"/api/content/detective/cases/{case.slug}/check/",
                        {"answer": case.answer},
                        format="json",
                    )
                    self.assertEqual(response.status_code, 200)
                    self.assertTrue(response.data["correct"], (case.slug, response.data["failures"]))
                    self.assertIn("explanation", response.data)
                    self.assertIsNotNone(response.data["state"])
                    if not response.data["assemblerErrors"]:
                        self.assertTrue(response.data["trace"])

    def test_detective_wrong_prediction_uses_emulator_result(self):
        case = DetectiveCase.objects.get(slug="det-predict-add")
        wrong = self.client.post(
            f"/api/content/detective/cases/{case.slug}/check/",
            {"answer": {"A": "09", "CY": "0"}},
            format="json",
        )
        self.assertFalse(wrong.data["correct"])
        self.assertTrue(any("08H" in item for item in wrong.data["failures"]))
        self.assertEqual(wrong.data["actual"]["A"], "08")

    def test_detective_culprit_requires_correct_line(self):
        case = DetectiveCase.objects.get(slug="det-culprit-wrong-register")
        wrong = self.client.post(
            f"/api/content/detective/cases/{case.slug}/check/",
            {"answer": {"line": 2}},
            format="json",
        )
        self.assertFalse(wrong.data["correct"])
        right = self.client.post(
            f"/api/content/detective/cases/{case.slug}/check/",
            {"answer": {"line": 3}},
            format="json",
        )
        self.assertTrue(right.data["correct"])
        self.assertEqual(right.data["correctAnswer"]["correction"], "ADD B")

    def test_detective_progress_awards_bonus_once(self):
        case = DetectiveCase.objects.get(slug="det-identify-mvi")
        key = str(uuid.uuid4())
        payload = {
            "content_type": "detective",
            "content_id": case.id,
            "status": "completed",
            "score": 96,
            "bonus_xp": 4,
            "metadata": {"mode": "detective", "title": case.title, "correct": True},
        }
        first = self.client.post(
            "/api/progress/attempts/", payload, format="json", HTTP_X_PROFILE_KEY=key
        )
        self.assertEqual(first.status_code, 201)
        self.assertEqual(first.data["xp_awarded"], case.xp_reward + 4)
        replay = self.client.post(
            "/api/progress/attempts/", payload, format="json", HTTP_X_PROFILE_KEY=key
        )
        self.assertEqual(replay.data["xp_awarded"], 0)

    def test_instruction_schemas_and_single_instruction_validation(self):
        schemas = self.client.get("/api/emulator/instruction-schemas/")
        self.assertEqual(schemas.status_code, 200)
        self.assertEqual(schemas.data["schemas"]["MVI"]["operands"][0]["choices"],
                         ["A", "B", "C", "D", "E", "H", "L", "M"])
        valid = self.client.post("/api/emulator/instruction/", {"source": "MVI A,35H"}, format="json")
        self.assertTrue(valid.data["ok"])
        self.assertEqual(valid.data["size"], 2)
        invalid = self.client.post("/api/emulator/instruction/", {"source": "MOV M,M"}, format="json")
        self.assertFalse(invalid.data["ok"])
