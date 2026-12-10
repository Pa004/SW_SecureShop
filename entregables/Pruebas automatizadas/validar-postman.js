import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const compose = fs.readFileSync(path.join(root, "compose.yaml"), "utf8");
const envExample = fs.readFileSync(path.join(root, ".env.example"), "utf8");
const gatewayRoutes = fs.readFileSync(path.join(root, "api-gateway", "routes.yml"), "utf8");
const gatewayPathRules = gatewayRoutes
  .split(/\r?\n/)
  .filter((line) => /^\s*Path(?:Regexp)?\(/.test(line))
  .join("\n");

assert.match(
  gatewayRoutes,
  /auth-rate-limit:\s*\r?\n\s+rateLimit:\s*\r?\n\s+average:\s*20\s*\r?\n\s+period:\s*1m/m,
  "Gateway debe conservar el rate limit estricto para rutas de autenticación.",
);
assert.match(
  gatewayRoutes,
  /body-limit:\s*\r?\n\s+buffering:\s*\r?\n\s+maxRequestBodyBytes:\s*5242880/m,
  "Gateway debe limitar el cuerpo de las solicitudes a 5 MiB.",
);
assert.doesNotMatch(
  gatewayPathRules,
  /\/api\/v1\/internal/i,
  "Las rutas internas no deben exponerse mediante Gateway.",
);
const exports = [
  {
    collection: "postman/SecureShop.postman_collection.json",
    environment: "postman/SecureShop.Local.postman_environment.json",
    mode: "totp",
    totp: true,
  },
  {
    collection: "postman/SecureShop.NoMFA.postman_collection.json",
    environment: "postman/SecureShop.Local.NoMFA.postman_environment.json",
    mode: "none",
    totp: false,
  },
];

for (const item of exports) {
  const collection = JSON.parse(
    fs.readFileSync(path.join(root, item.collection), "utf8"),
  );
  const environment = JSON.parse(
    fs.readFileSync(path.join(root, item.environment), "utf8"),
  );
  const requests = [];
  const requestsByName = new Map();

  function walk(items = []) {
    for (const entry of items) {
      if (entry.item) {
        walk(entry.item);
        continue;
      }

      requests.push(entry);
      requestsByName.set(entry.name, entry);
      for (const event of entry.event ?? []) {
        new Function(event.script.exec.join("\n"));
      }
    }
  }

  walk(collection.item);
  for (const event of collection.event ?? []) {
    new Function(event.script.exec.join("\n"));
  }

  if (!item.totp) {
    const collectionPreRequest = collection.event
      .filter(({ listen }) => listen === "prerequest")
      .map(({ script }) => script.exec.join("\n"))
      .join("\n");
    const collectionTests = collection.event
      .filter(({ listen }) => listen === "test")
      .map(({ script }) => script.exec.join("\n"))
      .join("\n");
    assert.match(
      collectionPreRequest,
      /completed\.includes\(pm\.info\.requestName\)/,
      "La colección sin MFA debe conservar los checkpoints completados.",
    );
    assert.match(
      collectionTests,
      /name\.startsWith\('Login '\)\s*&&\s*!pm\.response\.json\(\)\.accessToken/,
      "Un login sin sesión no debe marcarse como completado.",
    );
    for (const name of ["Login ADMIN", "Login OPERADOR", "Login CLIENTE"]) {
      const source = requestsByName
        .get(name)
        .event.map(({ script }) => script.exec.join("\n"))
        .join("\n");
      assert.match(source, /pm\.execution\.setNextRequest\(null\)/);
      assert.doesNotMatch(source, /JSON\.stringify\((?:login|session)\)/);
    }
  }
  if (item.totp) {
    const loginScripts = ["Login ADMIN", "Login OPERADOR", "Login CLIENTE"]
      .map((name) => requestsByName.get(name).event
        .map(({ script }) => script.exec.join("\n"))
        .join("\n"))
      .join("\n");
    assert.match(
      loginScripts,
      /requiresTotpEnrollment\s*\|\|\s*login\.requiresTotp/,
      "Los logins TOTP deben comprobar que el primer factor solo entrega un desafío.",
    );
    assert.match(
      loginScripts,
      /login\.accessToken\)\.to\.be\.undefined/,
      "El login TOTP no debe entregar accessToken antes del segundo factor.",
    );
    assert.doesNotMatch(
      loginScripts,
      /JSON\.stringify\((?:login|session)\)/,
      "Los errores del login no deben imprimir QR, secreto MFA, token ni sesión.",
    );
    assert.doesNotMatch(
      loginScripts,
      /pm\.expect\(\s*login\.(?:qrCode|secret)/,
      "Las aserciones TOTP deben comprobar valores booleanos y no imprimir QR o secretos.",
    );
  }

  assert.equal(
    environment.values.find(({ key }) => key === "mfa_method")?.value,
    item.mode,
  );
  if (item.mode === "none") {
    const seedPassword = environment.values.find(
      ({ key }) => key === "seed_password",
    )?.value;
    const exampleSeedPassword = envExample.match(/^SEED_USERS_PASSWORD=(.+)$/m)?.[1];

    assert.match(compose, /MFA_METHOD: \$\{MFA_METHOD:-none\}/);
    assert.match(compose, /NODE_ENV: \$\{USERS_NODE_ENV:-development\}/);
    assert.match(
      compose,
      /SEED_USERS_PASSWORD: \$\{SEED_USERS_PASSWORD:-replace_with_demo_password_2026\}/,
    );
    assert.match(envExample, /^MFA_METHOD=none$/m);
    assert.equal(seedPassword, exampleSeedPassword);
  }
  assert.equal(requests.filter(({ name }) => name.startsWith("Login ")).length, 3);
  assert.equal(
    requests.some(({ name }) => name.startsWith("Auth - verificar TOTP ")),
    item.totp,
  );
  assert.equal(
    new Set(requests.map(({ name }) => name)).size,
    requests.length,
    "Los nombres de request usados para el checkpoint deben ser únicos.",
  );

  const requiredOrderRequests = [
    "Órdenes - conteo previo a rechazos ADMIN",
    "Órdenes - creación sin token devuelve 401",
    "Órdenes - estado tras rechazo sin token",
    "Órdenes - ADMIN no puede crear orden",
    "Órdenes - estado tras rechazo ADMIN",
    "Órdenes - conteo previo a payload inválido",
    "Órdenes - rechazar cantidad cero",
    "Órdenes - estado tras payload inválido",
    "Órdenes - CLIENTE no puede cambiar estado",
    "Órdenes - estado tras rechazo de CLIENTE",
    "Órdenes - conteo previo a rechazo OPERADOR",
    "Órdenes - OPERADOR no puede crear orden",
    "Órdenes - estado tras rechazo OPERADOR",
    "Órdenes - OPERADOR rechaza transición inválida",
    "Órdenes - estado tras transición inválida",
    "Órdenes - OPERADOR rechaza versión obsoleta",
    "Órdenes - estado tras versión obsoleta",
    "Usuarios - POST users sin token responde 401",
    "Usuarios - registro requiere ADMIN",
    "Usuarios - verificar que el registro rechazado no creó usuario",
    "Usuarios - CLIENTE no puede registrar usuarios",
    "Usuarios - CLIENTE no puede listar usuarios",
    "Usuarios - OPERADOR no puede listar usuarios",
    "Productos - ADMIN no puede registrar productos",
    "Productos - listar catálogo",
    "Productos - actualizar producto como OPERADOR",
    "Órdenes - referencia de producto inexistente es rechazada",
    "Órdenes - estado tras referencia inexistente",
    "Órdenes - sort por campo interno es rechazado",
  ];
  for (const name of requiredOrderRequests) {
    assert.ok(requestsByName.has(name), `${item.collection} debe incluir "${name}".`);
  }

  const noTokenOrder = requestsByName.get("Órdenes - creación sin token devuelve 401");
  assert.equal(noTokenOrder.request.auth?.type, "noauth");
  assert.match(
    noTokenOrder.event.map(({ script }) => script.exec.join("\n")).join("\n"),
    /to\.have\.status\(401\)/,
  );
  const invalidQuantity = requestsByName.get("Órdenes - rechazar cantidad cero");
  assert.match(invalidQuantity.request.body.raw, /"quantity": 0/);
  assert.match(
    invalidQuantity.event.map(({ script }) => script.exec.join("\n")).join("\n"),
    /to\.have\.status\(400\)/,
  );
  for (const [name, status] of [
    ["Órdenes - ADMIN no puede crear orden", 403],
    ["Órdenes - CLIENTE no puede cambiar estado", 403],
    ["Órdenes - OPERADOR no puede crear orden", 403],
    ["Órdenes - OPERADOR rechaza transición inválida", 409],
    ["Órdenes - OPERADOR rechaza versión obsoleta", 409],
    ["Usuarios - POST users sin token responde 401", 401],
    ["Usuarios - registro requiere ADMIN", 401],
    ["Usuarios - CLIENTE no puede registrar usuarios", 403],
    ["Usuarios - CLIENTE no puede listar usuarios", 403],
    ["Usuarios - OPERADOR no puede listar usuarios", 403],
    ["Productos - ADMIN no puede registrar productos", 403],
    ["Productos - listar catálogo", 200],
    ["Productos - actualizar producto como OPERADOR", 200],
    ["Órdenes - referencia de producto inexistente es rechazada", 422],
    ["Órdenes - sort por campo interno es rechazado", 400],
  ]) {
    const source = requestsByName
      .get(name)
      .event.map(({ script }) => script.exec.join("\n"))
      .join("\n");
    assert.ok(
      source.includes(`pm.response.to.have.status(${status})`),
      `${name} debe comprobar el estado HTTP ${status}.`,
    );
  }
  for (const name of [
    "Órdenes - estado tras rechazo sin token",
    "Órdenes - estado tras rechazo ADMIN",
    "Órdenes - estado tras payload inválido",
    "Órdenes - estado tras rechazo OPERADOR",
  ]) {
    const source = requestsByName
      .get(name)
      .event.map(({ script }) => script.exec.join("\n"))
      .join("\n");
    assert.match(source, /page\.totalElements/);
    assert.match(source, /\.to\.equal\(Number\(pm\.environment\.get/);
  }
  const orderCreation = requestsByName.get("Órdenes - crear orden con el producto generado");
  const orderCreationTests = orderCreation.event
    .map(({ script }) => script.exec.join("\n"))
    .join("\n");
  assert.match(orderCreationTests, /to\.have\.status\(201\)/);
  assert.match(orderCreationTests, /order\.total/);
  assert.match(orderCreationTests, /order\.userId/);
  assert.match(orderCreationTests, /order\.items\[0\]\.unitPrice/);
  const forgedOrder = JSON.parse(orderCreation.request.body.raw);
  assert.equal(forgedOrder.userId, "00000000-0000-4000-8000-000000000001");
  assert.equal(forgedOrder.total, 0);
  assert.equal(forgedOrder.items[0].unitPrice, 0);
  assert.ok(orderCreation.request.header.some(({ key }) => key === "X-Request-Id"));
  const profileTests = requestsByName
    .get("Usuarios - mi perfil")
    .event.map(({ script }) => script.exec.join("\n"))
    .join("\n");
  const userListTests = requestsByName
    .get("Usuarios - listar")
    .event.map(({ script }) => script.exec.join("\n"))
    .join("\n");
  assert.match(profileTests, /passwordHash/);
  assert.match(userListTests, /totpSecretEncrypted/);
  assert.equal(
    requestsByName.get("Usuarios - registro requiere ADMIN").request.auth?.type,
    "noauth",
  );
  assert.equal(
    requestsByName.get("Usuarios - POST users sin token responde 401").request.url,
    "{{base_url}}/api/v1/users",
  );
  assert.equal(
    requestsByName.get("Usuarios - CLIENTE no puede registrar usuarios").request.auth?.bearer?.[0]?.value,
    "{{customer_token}}",
  );
  assert.equal(
    requestsByName.get("Productos - ADMIN no puede registrar productos").request.auth?.bearer?.[0]?.value,
    "{{admin_token}}",
  );
  for (const name of [
    "Productos - crear producto de prueba",
    "Productos - listar catálogo",
    "Productos - consultar producto creado",
    "Productos - actualizar producto como OPERADOR",
  ]) {
    assert.equal(
      requestsByName.get(name).request.auth?.bearer?.[0]?.value,
      "{{operator_token}}",
      `${name} debe usar la sesión de OPERADOR.`,
    );
  }

  console.log(`PASS: ${collection.info.name} (${requests.length} requests).`);
}

console.log("PASS: Gateway limita login a 20 solicitudes/minuto y cuerpos a 5 MiB.");
console.log("PASS: Gateway no publica rutas /api/v1/internal.");
