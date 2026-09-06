"""Validate generated bundle/signing/test wiring without requiring an iOS SDK."""
import json
from pathlib import Path
import plistlib
import subprocess
import unittest
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
PROJECT = ROOT / "ClinicCaseManagerAgent.xcodeproj"


class IOSReadinessTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.info = plistlib.loads((ROOT / "Supporting/Info.plist").read_bytes())
        cls.privacy = plistlib.loads((ROOT / "Supporting/PrivacyInfo.xcprivacy").read_bytes())
        raw = subprocess.check_output(["plutil", "-convert", "json", "-o", "-", str(PROJECT / "project.pbxproj")])
        cls.objects = json.loads(raw)["objects"]
        cls.targets = {v["name"]: v for v in cls.objects.values() if v["isa"] == "PBXNativeTarget"}

    def test_permission_descriptions_are_present(self):
        for key in ["NSCameraUsageDescription", "NSPhotoLibraryUsageDescription", "NSFaceIDUsageDescription"]:
            self.assertTrue(self.info.get(key, "").strip(), key)

    def test_user_defaults_reason_is_declared(self):
        categories = {v["NSPrivacyAccessedAPIType"]: v["NSPrivacyAccessedAPITypeReasons"] for v in self.privacy["NSPrivacyAccessedAPITypes"]}
        self.assertIn("CA92.1", categories["NSPrivacyAccessedAPICategoryUserDefaults"])
        self.assertFalse(self.privacy["NSPrivacyTracking"])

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


if __name__ == "__main__":
    unittest.main()
