from datetime import datetime, timezone
from types import SimpleNamespace
import unittest
from unittest.mock import patch
from uuid import UUID, uuid4

from fastapi import FastAPI, Header, HTTPException
from fastapi.testclient import TestClient

from app.api.deps import get_db
from app.api.v1.endpoints import products as products_api
from app.schemas.auth import AuthenticatedUser
from app.security.dependencies import get_current_user


USER_ID = UUID("26f4c578-261a-4cb0-a3c8-2305ea351cab")


class ProductsApiTests(unittest.TestCase):
    def setUp(self):
        self.products = {}
        self.app = FastAPI()
        self.app.include_router(products_api.router, prefix="/api/v1")
        self.app.dependency_overrides[get_db] = lambda: None
        self.app.dependency_overrides[get_current_user] = self.current_user
        self.client = TestClient(self.app)

        patches = (
            ("create_product", self.create_product),
            ("get_product", self.get_product),
            ("get_products", self.get_products),
            ("update_product", self.update_product),
            ("audit_event", lambda **kwargs: None),
            ("snapshot", self.snapshot),
            ("diff_changes", lambda old, new: {}),
            ("publish_stock_update", lambda *args: None),
        )
        self.patchers = []
        for name, replacement in patches:
            patcher = patch.object(products_api, name, replacement)
            patcher.start()
            self.patchers.append(patcher)

    def tearDown(self):
        for patcher in self.patchers:
            patcher.stop()

    @staticmethod
    def current_user(x_test_role: str | None = Header(default=None)):
        if not x_test_role:
            raise HTTPException(status_code=401, detail="No autorizado")
        return AuthenticatedUser(
            userId=USER_ID,
            username="demo-admin",
            email="demo@example.com",
            roles=[x_test_role],
        )

    def create_product(self, _db, payload):
        now = datetime.now(timezone.utc)
        product = SimpleNamespace(
            id=uuid4(),
            **payload.model_dump(),
            fecha_creacion=now,
            fecha_actualizacion=now,
            fecha_eliminacion=None,
        )
        self.products[product.id] = product
        return product

    def get_product(self, _db, product_id):
        return self.products.get(product_id)

    def get_products(self, _db, skip=0, limit=20):
        products = sorted(self.products.values(), key=lambda item: item.nombre)
        return products[skip : skip + limit]

    def update_product(self, _db, product, payload):
        for key, value in payload.model_dump(exclude_unset=True).items():
            setattr(product, key, value)
        product.fecha_actualizacion = datetime.now(timezone.utc)
        return product

    @staticmethod
    def snapshot(product):
        return {
            key: getattr(product, key)
            for key in (
                "sku",
                "nombre",
                "precio_venta",
                "stock",
                "stock_minimo",
                "estado",
            )
        }

    @staticmethod
    def product_payload():
        return {
            "sku": "TEST-001",
            "nombre": "Producto de prueba",
            "descripcion": "Producto usado en pruebas automatizadas",
            "marca": "SecureShop",
            "precio_venta": "19.99",
            "stock": 12,
            "stock_minimo": 2,
            "estado": True,
        }

    def test_create_list_consult_and_update_product(self):
        created = self.client.post(
            "/api/v1/products",
            json=self.product_payload(),
            headers={"X-Test-Role": "OPERADOR"},
        )

        self.assertEqual(created.status_code, 201)
        created_product = created.json()
        self.assertEqual(created_product["sku"], "TEST-001")
        self.assertEqual(created_product["precio_venta"], "19.99")
        product_id = created_product["id"]

        listed = self.client.get(
            "/api/v1/products?page=1&limit=10",
            headers={"X-Test-Role": "CLIENTE"},
        )
        self.assertEqual(listed.status_code, 200)
        self.assertEqual([item["id"] for item in listed.json()], [product_id])

        consulted = self.client.get(
            f"/api/v1/products/{product_id}",
            headers={"X-Test-Role": "OPERADOR"},
        )
        self.assertEqual(consulted.status_code, 200)
        self.assertEqual(consulted.json()["nombre"], "Producto de prueba")

        updated = self.client.patch(
            f"/api/v1/products/{product_id}",
            json={"precio_venta": "24.50", "stock": 8},
            headers={"X-Test-Role": "OPERADOR"},
        )
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(updated.json()["precio_venta"], "24.50")
        self.assertEqual(updated.json()["stock"], 8)

    def test_product_writes_require_operator_and_authentication(self):
        payload = self.product_payload()

        unauthenticated = self.client.post("/api/v1/products/", json=payload)
        self.assertEqual(unauthenticated.status_code, 401)

        admin_create = self.client.post(
            "/api/v1/products/",
            json=payload,
            headers={"X-Test-Role": "ADMIN"},
        )
        self.assertEqual(admin_create.status_code, 403)

        customer_create = self.client.post(
            "/api/v1/products/",
            json=payload,
            headers={"X-Test-Role": "CLIENTE"},
        )
        self.assertEqual(customer_create.status_code, 403)

        admin_update = self.client.patch(
            f"/api/v1/products/{uuid4()}",
            json={"stock": 5},
            headers={"X-Test-Role": "ADMIN"},
        )
        self.assertEqual(admin_update.status_code, 403)
        self.assertEqual(self.products, {})

    def test_invalid_product_data_is_rejected(self):
        payload = self.product_payload()
        payload["precio_venta"] = "0"

        response = self.client.post(
            "/api/v1/products/",
            json=payload,
            headers={"X-Test-Role": "OPERADOR"},
        )

        self.assertEqual(response.status_code, 422)
        self.assertEqual(self.products, {})


if __name__ == "__main__":
    unittest.main()
