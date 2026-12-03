import importlib.util
from pathlib import Path
import unittest

spec=importlib.util.spec_from_file_location("validator",Path(__file__).resolve().parents[1]/"scripts"/"validate-pdfua.py")
v=importlib.util.module_from_spec(spec)
spec.loader.exec_module(v)

def report(profile="PDF/UA-2 validation profile", compliant="true", details='passedRules="12" failedRules="0" passedChecks="25" failedChecks="0"'):
    return f'<report><jobs><job><validationReport profileName="{profile}" isCompliant="{compliant}"><details {details}/></validationReport></job></jobs></report>'.encode()

class PDFUAValidationTests(unittest.TestCase):
    def test_pass(self):
        self.assertTrue(v.parse_report(report())["machineChecksPassed"])
    def test_nonconforming(self):
        self.assertFalse(v.parse_report(report(compliant="false",details='passedRules="12" failedRules="1" passedChecks="25" failedChecks="2"'))["machineChecksPassed"])
    def test_invalid_evidence(self):
        for data in (report(profile="PDF/UA-1"),report(compliant="unknown"),
                     report(details='passedRules="0" failedRules="0" passedChecks="0" failedChecks="0"'),
                     report(details='passedRules="12" failedRules="1" passedChecks="25" failedChecks="0"'),
                     report(details='passedRules="12"'),b'<report/>',
                     b'<!DOCTYPE report [<!ENTITY e "x">]><report>&e;</report>',
                     b'<report>'+report()+report()+b'</report>'):
            with self.subTest(data=data),self.assertRaises(ValueError):
                v.parse_report(data)

if __name__=="__main__":
    unittest.main()
