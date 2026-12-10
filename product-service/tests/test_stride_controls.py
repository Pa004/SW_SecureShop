import json
import logging
import re
import unittest
from uuid import UUID

from app.core.audit import audit_event
from app.core.request_context import (
    client_ip_var,
    request_id_var,
    resolve_request_id,
)


class ProductStrideControlTests(unittest.TestCase):
    def test_request_id_validation_reuses_only_safe_values(self):
        self.assertEqual(resolve_request_id("stride-product-01"), "stride-product-01")
        generated = resolve_request_id("invalid request id")
        self.assertTrue(re.fullmatch(r"[0-9a-f-]{36}", generated))
        self.assertEqual(str(UUID(generated)), generated)

    def test_audit_event_records_actor_resource_request_and_outcome_as_json(self):
        request_id_token = request_id_var.set("stride-product-audit-01")
        client_ip_token = client_ip_var.set("192.0.2.20")
        try:
            with self.assertLogs("audit", level=logging.INFO) as captured:
                audit_event(
                    action="product.update",
                    resource="product",
                    resource_id="product-demo-id",
                    actor_id="operator-demo-id",
                    changes={"stock": {"old": 5, "new": 4}},
                )
        finally:
            request_id_var.reset(request_id_token)
            client_ip_var.reset(client_ip_token)

        event = json.loads(captured.records[0].getMessage())
        self.assertEqual(event["type"], "AUDIT")
        self.assertEqual(event["action"], "product.update")
        self.assertEqual(event["actorId"], "operator-demo-id")
        self.assertEqual(event["resourceId"], "product-demo-id")
        self.assertEqual(event["requestId"], "stride-product-audit-01")
        self.assertEqual(event["ip"], "192.0.2.20")
        self.assertEqual(event["outcome"], "success")
        self.assertEqual(event["changes"], {"stock": {"old": 5, "new": 4}})

    def test_audit_serialization_does_not_interpret_input_as_extra_log_lines(self):
        request_id_token = request_id_var.set("stride-log-injection-01")
        try:
            with self.assertLogs("audit", level=logging.INFO) as captured:
                audit_event(
                    action="product.update",
                    resource="product",
                    resource_id="product-demo-id",
                    actor_id="operator-demo-id",
                    changes={"nombre": {"old": "normal", "new": "name\nforged-event"}},
                )
        finally:
            request_id_var.reset(request_id_token)

        self.assertEqual(len(captured.output), 1)
        event = json.loads(captured.records[0].getMessage())
        self.assertEqual(event["changes"]["nombre"]["new"], "name\nforged-event")


if __name__ == "__main__":
    unittest.main()
