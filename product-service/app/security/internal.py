import hmac

from fastapi import (
    Header,
    HTTPException,
    Request,
    status,
)

from app.core.config import (
    settings,
)
from app.core.request_context import (
    internal_actor_var,
)


# ============================================
# Clave exclusiva de Order Service
# ============================================


def require_internal_key(
    request: Request,
    x_internal_api_key: str | None = Header(default=None),
) -> None:

    # compare_digest: comparación de tiempo constante
    if x_internal_api_key is None or not hmac.compare_digest(
        x_internal_api_key.encode(),
        settings.ORDERS_API_KEY.encode(),
    ):

        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Acceso no autorizado",
        )

    # El actor se resuelve de la clave aceptada, no se asume
    # un valor fijo: solo Order Service posee esta clave.
    internal_actor_var.set("order-service")
