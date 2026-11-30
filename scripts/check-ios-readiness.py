"""Check iOS source and plists. CI also checks the generated Xcode project."""
import argparse
import json
import os
from pathlib import Path
import plistlib
import re
import subprocess
import unittest
import xml.etree.ElementTree as ET
from xml.parsers.expat import ExpatError

ROOT = Path(__file__).resolve().parents[1]
PROJECT = ROOT / "ClinicCaseManagerAgent.xcodeproj"
INFO = ROOT / "Supporting/Info.plist"
PRIVACY = ROOT / "Supporting/PrivacyInfo.xcprivacy"
CATEGORY_PREFIX = "NSPrivacyAccessedAPICategory"
ACCESS_TYPES = "NSPrivacyAccessedAPITypes"
API_TYPE = "NSPrivacyAccessedAPIType"
API_REASONS = "NSPrivacyAccessedAPITypeReasons"
EXPORT_KEY = "ITSAppUsesNonExemptEncryption"

# https://developer.apple.com/documentation/bundleresources/app-privacy-configuration/nsprivacyaccessedapitypes/nsprivacyaccessedapitype
APPROVED_REASONS = {
    "UserDefaults": {"CA92.1", "1C8F.1", "C56D.1", "AC6B.1"},
    "FileTimestamp": {"DDA9.1", "C617.1", "3B52.1", "0A2A.1"},
    "SystemBootTime": {"35F9.1", "8FFB.1", "3D61.1"},
    "DiskSpace": {"85F4.1", "E174.1", "7D9E.1", "B728.1"},
    "ActiveKeyboards": {"3EC4.1", "54BD.1"},
}

# Match source spellings, including common Swift aliases. The getattrlist
# family can access both timestamps and volume capacity.
API_PATTERNS = {
    "UserDefaults": re.compile(r"\b(?:NS)?UserDefaults\b|\b(?:AppStorage|defaultAppStorage)\b"),
    "FileTimestamp": re.compile(
        r"\b(?:creationDate(?:Key)?|contentModificationDate(?:Key)?|"
        r"file(?:Creation|Modification)Date|NSFile(?:Creation|Modification)Date|"
        r"attributesOfItem|getattrlist(?:at|bulk)?|fgetattrlist|fstat(?:at)?|lstat)\b"
        r"|\.\s*modificationDate\b|\bDarwin\s*\.\s*stat\b|:\s*stat\b|\bstat\s*(?=\(|\.self\b)"
    ),
    "SystemBootTime": re.compile(r"\b(?:systemUptime|mach_absolute_time)\b"),
    "DiskSpace": re.compile(
        r"\b(?:volumeAvailableCapacity\w*|volumeTotalCapacity(?:Key)?|"
        r"(?:NSFileSystem|system)(?:Free)?Size|attributesOfFileSystem|"
        r"(?:f)?stat(?:fs|vfs)|(?:f)?getattrlist|getattrlistat)\b"
    ),
    "ActiveKeyboards": re.compile(r"\b(?:activeInputModes|activeKeyboards)\b"),
}

# Skip comments while retaining line offsets and code inside interpolation.
# Quoted text and ambiguous property names can yield conservative matches.
COMMENTS_OR_STRINGS = re.compile(
    r'(?P<comment>//[^\n]*|/\*.*?\*/)'
    r'|(?P<hashes>#+)?(?P<quote>"""|")(?:\\.|[^\\])*?(?P=quote)(?(hashes)(?P=hashes))',
    re.DOTALL,
)


class UniqueKeys(dict):
    def __setitem__(self, key, value):
        if key in self:
            raise ValueError("repeated plist key")
        super().__setitem__(key, value)


def parse_plist(raw):
    if not raw.startswith(b"bplist00"):
        root = ET.fromstring(raw)
        plist_tags = {"dict", "array", "key", "string", "true", "false", "integer", "real", "data", "date"}
        if root.tag != "plist" or len(root) != 1 or any(
            node.tag not in plist_tags for node in root[0].iter()
        ):
            raise ValueError("invalid XML plist structure")
    return plistlib.loads(raw, dict_type=UniqueKeys)


def read_plist(path):
    try:
        data = parse_plist(path.read_bytes())
    except (OSError, ValueError, TypeError, OverflowError, IndexError, ExpatError, ET.ParseError):
        raise ValueError(f"{path.name} is unreadable or malformed") from None
    if not isinstance(data, dict):
        raise ValueError(f"{path.name} must contain a plist dictionary")
    return data


def privacy_categories(privacy):
    expected_types = {
        "NSPrivacyTracking": bool,
        "NSPrivacyTrackingDomains": list,
        "NSPrivacyCollectedDataTypes": list,
        ACCESS_TYPES: list,
    }
    for key, value in privacy.items():
        if key not in expected_types or not isinstance(value, expected_types[key]):
            raise ValueError("PrivacyInfo.xcprivacy has an invalid top-level key or value type")
    domains = privacy.get("NSPrivacyTrackingDomains", [])
    if any(not isinstance(domain, str) or not domain.strip() for domain in domains):
        raise ValueError("PrivacyInfo.xcprivacy must use nonempty strings for tracking domains")
    if "NSPrivacyTracking" in privacy and privacy["NSPrivacyTracking"] != bool(domains):
        raise ValueError("PrivacyInfo.xcprivacy tracking and tracking domains disagree")

    categories = {}
    for entry in privacy.get(ACCESS_TYPES, []):
        if not isinstance(entry, dict) or set(entry) != {API_TYPE, API_REASONS}:
            raise ValueError(f"PrivacyInfo.xcprivacy has an invalid {ACCESS_TYPES} entry")
        api_type = entry[API_TYPE]
        if not isinstance(api_type, str) or not api_type.startswith(CATEGORY_PREFIX):
            raise ValueError(f"PrivacyInfo.xcprivacy has an invalid {API_TYPE}")
        category = api_type.removeprefix(CATEGORY_PREFIX)
        if category not in APPROVED_REASONS or category in categories:
            raise ValueError(f"PrivacyInfo.xcprivacy has an unknown or repeated {API_TYPE}")
        reasons = entry[API_REASONS]
        if not isinstance(reasons, list) or not reasons or any(
            not isinstance(reason, str) or reason not in APPROVED_REASONS[category]
            for reason in reasons
        ):
            raise ValueError(f"PrivacyInfo.xcprivacy has invalid reasons for {CATEGORY_PREFIX}{category}")
        categories[category] = reasons
    return categories


def missing_api_uses(source, categories):
    code = COMMENTS_OR_STRINGS.sub(
        lambda token: re.sub(r"[^\n]", " ", token[0]) if token["comment"] else token[0],
        source,
    )
    for category in categories:
        match = API_PATTERNS[category].search(code)
        if match:
            yield category, code.count("\n", 0, match.start()) + 1


def simulator_cleanup_valid(workflow):
    # Inspect this job's ordered steps, including unnamed ones after cleanup.
    _, _, job = workflow.partition("\n  test:\n")
    job = re.split(r"(?m)^(?:[^\s#]|  [^\s#])", job, maxsplit=1)[0]
    condition_key = r"""(?:if|'if'|"if")[ \t]*:"""
    if re.search(r"(?m)^    " + condition_key, job):
        return False
    steps = re.split(r"(?m)^      - ", job)[1:]
    cleanup = "name: Shut down test simulator"
    if not steps or steps[-1].splitlines()[0] != cleanup:
        return False
    shutdown = 'xcrun simctl shutdown "$TEST_SIMULATOR_UDID" || true'
    selected = "          TEST_SIMULATOR_UDID: ${{ steps.simulator.outputs.udid }}"
    for name in ("name: Run unit tests", "name: Run UI smoke tests", cleanup):
        matches = [step for step in steps if step.splitlines()[0] == name]
        if len(matches) != 1:
            return False
        step = matches[0]
        settings, separator, script = step.partition("\n        run: |\n")
        if not separator or selected not in settings.splitlines():
            return False
        # YAML permits step-level conditions on either side of the run block.
        conditions = re.findall(r"(?m)^        (" + condition_key + r".*)$", step)
        if name == cleanup:
            guarded = ['          if [[ -n "$TEST_SIMULATOR_UDID" ]]; then', "            " + shutdown, "          fi"]
            if conditions != ["if: always()"] or script.rstrip().splitlines() != guarded:
                return False
        else:
            # The shutdown and wait are the first commands, before any possible shell branch.
            preflight = ["          set -euo pipefail", "          " + shutdown, "          sleep 3"]
            if conditions or script.splitlines()[:3] != preflight or "\n          xcodebuild " not in script:
                return False
    return True


class RepositoryReadinessTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        try:
            cls.info = read_plist(INFO)
            cls.privacy = read_plist(PRIVACY)
            cls.categories = privacy_categories(cls.privacy)
        except ValueError as error:
            raise AssertionError(str(error)) from None

    def test_ios_test_job_shuts_down_its_selected_simulator(self):
        workflow = (ROOT / ".github/workflows/ios-tests.yml").read_text(encoding="utf-8")
        self.assertTrue(simulator_cleanup_valid(workflow))

    def test_permission_descriptions_are_present(self):
        for key in ["NSCameraUsageDescription", "NSPhotoLibraryUsageDescription", "NSFaceIDUsageDescription"]:
            value = self.info.get(key)
            self.assertTrue(isinstance(value, str) and value.strip(), key)

    def test_export_compliance_is_declared(self):
        self.assertIsInstance(self.info.get(EXPORT_KEY), bool, f"Info.plist requires a Boolean {EXPORT_KEY}")

    def test_user_defaults_reason_is_declared(self):
        self.assertIn("CA92.1", self.categories.get("UserDefaults", []))
        self.assertIs(self.privacy.get("NSPrivacyTracking"), False)

    def test_source_api_categories_are_declared(self):
        missing = API_PATTERNS.keys() - self.categories.keys()
        paths = sorted((ROOT / "Sources").rglob("*.swift"))
        self.assertTrue(paths, "Sources contains no Swift files")
        findings = []
        for path in paths:
            if not missing:
                break
            location = path.relative_to(ROOT).as_posix()[:160]
            try:
                source = path.read_text(encoding="utf-8")
            except (OSError, UnicodeError):
                self.fail(f"{location}: unable to read Swift source")
            for category, line in missing_api_uses(source, sorted(missing)):
                findings.append(f"{location}:{line}: missing {CATEGORY_PREFIX}{category}")
                missing.remove(category)
        if findings:
            self.fail("\n".join(findings))


class GeneratedProjectTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        raw = subprocess.check_output(["plutil", "-convert", "json", "-o", "-", str(PROJECT / "project.pbxproj")])
        cls.objects = json.loads(raw)["objects"]
        cls.targets = {v["name"]: v for v in cls.objects.values() if v["isa"] == "PBXNativeTarget"}

    def test_privacy_manifest_is_bundled_in_app(self):
        app = self.targets["ClinicCaseManagerAgent"]
        paths = []
        for phase_id in app["buildPhases"]:
            phase = self.objects[phase_id]
            if phase["isa"] == "PBXResourcesBuildPhase":
                for build_id in phase["files"]:
                    paths.append(self.objects[self.objects[build_id]["fileRef"]].get("path"))
        self.assertIn("PrivacyInfo.xcprivacy", paths)

    def test_local_app_signing_is_automatic(self):
        app = self.targets["ClinicCaseManagerAgent"]
        for config_id in self.objects[app["buildConfigurationList"]]["buildConfigurations"]:
            settings = self.objects[config_id]["buildSettings"]
            self.assertEqual(settings["CODE_SIGN_STYLE"], "Automatic")
            self.assertNotEqual(settings.get("CODE_SIGNING_ALLOWED"), "NO")
            self.assertNotEqual(settings.get("CODE_SIGNING_REQUIRED"), "NO")
            self.assertEqual(str(settings["IPHONEOS_DEPLOYMENT_TARGET"]), "17.0")

    def test_shared_test_schemes_reference_correct_bundles(self):
        for name, product in [("ClinicCaseManagerAgentTests", "unit-test"), ("ClinicCaseManagerAgentUITests", "ui-testing")]:
            target = self.targets[name]
            self.assertEqual(target["productType"], "com.apple.product-type.bundle." + product)
            scheme = ET.parse(PROJECT / "xcshareddata/xcschemes" / (name + ".xcscheme"))
            references = scheme.findall(".//TestableReference/BuildableReference")
            self.assertIn(name, [r.attrib["BlueprintName"] for r in references])


class ReadinessSelfTests(unittest.TestCase):
    def test_shutdown_wait_must_be_three_seconds_for_each_suite(self):
        workflow = (ROOT / ".github/workflows/ios-tests.yml").read_text(encoding="utf-8")
        waits = list(re.finditer(r"(?m)^          sleep 3$", workflow))
        self.assertEqual(len(waits), 2)
        for wait in waits:
            with self.subTest(offset=wait.start()):
                self.assertFalse(simulator_cleanup_valid(workflow[:wait.start()] + "          sleep 1" + workflow[wait.end():]))

    def test_cleanup_must_follow_the_tests_and_all_other_steps(self):
        workflow = (ROOT / ".github/workflows/ios-tests.yml").read_text(encoding="utf-8")
        prefix, marker, cleanup = workflow.partition("      - name: Shut down test simulator")
        self.assertTrue(marker)
        before, unit, tests = prefix.partition("      - name: Run unit tests")
        self.assertTrue(unit)
        self.assertFalse(simulator_cleanup_valid(before + marker + cleanup + "\n" + unit + tests))
        self.assertFalse(simulator_cleanup_valid(workflow + "      - run: echo late\n"))

    def test_false_conditional_cannot_hide_any_shutdown(self):
        workflow = (ROOT / ".github/workflows/ios-tests.yml").read_text(encoding="utf-8")
        commands = list(re.finditer(r"(?m)^( +)xcrun simctl shutdown .+$", workflow))
        self.assertEqual(len(commands), 3)
        for command in commands:
            with self.subTest(offset=command.start()):
                indent = command[1]
                wrapped = indent + "if false; then\n" + command[0] + "\n" + indent + "fi"
                self.assertFalse(simulator_cleanup_valid(workflow[:command.start()] + wrapped + workflow[command.end():]))
        for next_step in ("Run UI smoke tests", "Upload test logs"):
            with self.subTest(before=next_step):
                marker = "      - name: " + next_step
                self.assertIn(marker, workflow)
                self.assertFalse(simulator_cleanup_valid(workflow.replace(marker, "        if: false\n\n" + marker)))
        self.assertFalse(simulator_cleanup_valid(workflow.replace("\n  test:\n", "\n  test:\n    if: false\n")))

    def test_cleanup_rejects_trailing_failure(self):
        workflow = (ROOT / ".github/workflows/ios-tests.yml").read_text(encoding="utf-8")
        self.assertFalse(simulator_cleanup_valid(workflow.rstrip() + "\n          exit 1\n"))

    def test_commented_shutdown_is_rejected_for_each_step(self):
        workflow = (ROOT / ".github/workflows/ios-tests.yml").read_text(encoding="utf-8")
        for match in re.finditer(r"(?m)^ +(?=xcrun simctl shutdown )", workflow):
            with self.subTest(offset=match.end()):
                self.assertFalse(simulator_cleanup_valid(workflow[:match.end()] + "# " + workflow[match.end():]))

    def test_cleanup_condition_must_be_exact(self):
        workflow = (ROOT / ".github/workflows/ios-tests.yml").read_text(encoding="utf-8")
        for condition in ("# if: always()", "if: always() && success()", "if: success()"):
            with self.subTest(condition=condition):
                self.assertFalse(simulator_cleanup_valid(workflow.replace("if: always()", condition)))

    def test_undeclared_apis_report_source_line(self):
        examples = {
            "UserDefaults": 'UserDefaults.standard.bool(forKey: "SampleFlag")',
            "FileTimestamp": "url.resourceValues(forKeys: [.contentModificationDateKey])",
            "SystemBootTime": "ProcessInfo.processInfo.systemUptime",
            "DiskSpace": "url.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey])",
            "ActiveKeyboards": "UITextInputMode.activeInputModes",
        }
        for category, example in examples.items():
            with self.subTest(category=category):
                source = f"// Ignore an example: {example}\nlet value = {example}\n"
                self.assertEqual(list(missing_api_uses(source, sorted(API_PATTERNS))), [(category, 2)])

    def test_manifest_rejects_reason_from_another_category(self):
        with self.assertRaisesRegex(ValueError, "invalid reasons for .*FileTimestamp"):
            privacy_categories({
                ACCESS_TYPES: [{API_TYPE: CATEGORY_PREFIX + "FileTimestamp", API_REASONS: ["CA92.1"]}]
            })

    def test_malformed_plist_is_rejected(self):
        with self.assertRaises(ET.ParseError):
            parse_plist(b"<plist><dict>")
        with self.assertRaisesRegex(ValueError, "repeated plist key"):
            parse_plist(b"<plist><dict><key>Sample</key><true/><key>Sample</key><false/></dict></plist>")
        with self.assertRaisesRegex(ValueError, "invalid XML plist structure"):
            parse_plist(b"<plist><dict><unknown/></dict></plist>")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--self-test", action="store_true", help="exercise the scan with fictional source")
    mode.add_argument("--generated-project", action="store_true", help="also check XcodeGen output using plutil")
    args = parser.parse_args()
    test_classes = [RepositoryReadinessTests]
    if args.self_test:
        test_classes = [ReadinessSelfTests]
    elif args.generated_project or os.environ.get("GITHUB_ACTIONS") == "true":
        test_classes.append(GeneratedProjectTests)
    loader = unittest.TestLoader()
    suite = unittest.TestSuite(loader.loadTestsFromTestCase(group) for group in test_classes)
    result = unittest.TextTestRunner().run(suite)
    raise SystemExit(0 if result.wasSuccessful() else 1)
