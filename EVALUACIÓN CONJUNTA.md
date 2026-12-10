## EVALUACIÓN CONJUNTA

## Objetivo

Desarrollar el microservicio de Órdenes de SecureShop, analizar sus amenazas mediante STRIDE e implementar controles de seguridad verificables. Garantizar la integridad de las órdenes y sus ítems mediante validaciones en el backend y restricciones en la base de datos.

## 1. Modelar las amenazas mediante STRIDE

- 1. Describir el alcance del microservicio, los actores, los activos, los puntos de entrada, las dependencias y los límites de confianza entre servicios y bases de datos.

- 2. Presentar el modelado exclusivamente mediante análisis escrito y tablas. Omitir los diagramas.

- 3. Identificar al menos tres amenazas distintas en cada categoría STRIDE, para un mínimo de 18 amenazas.

| Categoría STRIDE | Mínimo |
| --- | --- |
| S · Suplantación de identidad (Spoofing) | 3 |
| T · Manipulación de datos (Tampering) | 3 |
| R · Repudio (Repudiation) | 3 |
| I · Divulgación de información (Information Disclosure) | 3 |
| D · Denegación de servicio (Denial of Service) | 3 |


| E · Elevación de privilegios (Elevation of Privilege) | 3 |
| --- | --- |

- 4. Relacionar cada amenaza con al menos un identificador CWE y justificar cómo la debilidad seleccionada permite o facilita el escenario descrito.

- 5. Definir al menos un control de mitigación por amenaza. Vincular cada control con su ubicación en el código o en la base de datos y con una prueba que permita verificarlo. Si un control cubre varias amenazas, justificar su aplicación en cada fila.

## Columnas mínimas de la matriz

|   | ID Categoría STRIDE | Activo u operación | Escenario e impacto | CWE y justificación | Control de mitigación | Evidencia de implementación | Prueba y resultado esperado |
| --- | --- | --- | --- | --- | --- | --- | --- |

## 2. Desarrollar el backend e implementar los controles

- Implementar la creación y consulta de órdenes con sus ítems. Definir las operaciones disponibles, los roles autorizados y las reglas de acceso a cada orden.

- Aplicar Zero Trust al verificar la identidad y los permisos en cada solicitud protegida, comprobar el acceso a la orden concreta y validar las respuestas de los servicios de los que depende Órdenes.

- Aplicar mínimo privilegio al limitar los permisos de cada rol de aplicación y utilizar una cuenta de base de datos con los permisos necesarios para ejecutar el servicio.

- Aplicar Shift Left al incorporar pruebas automatizadas de seguridad e integridad desde el desarrollo y ejecutarlas antes de integrar cambios.

- Aplicar defensa en profundidad al combinar controles de aplicación y base de datos. Registrar los eventos relevantes para auditoría con identificadores de correlación y evitar almacenar contraseñas, tokens o secretos en los registros.

- Implementar los controles definidos en la matriz y demostrar su funcionamiento con pruebas reproducibles.

## 3. Validar la integridad en el backend y en la base de datos

| Nivel | Requisitos mínimos |
| --- | --- |
| Backend | Validar los campos obligatorios, formatos, límites, cantidades positivas y presencia de al menos un ítem. Obtener la identidad del solicitante a partir de sus credenciales verificadas. Comprobar los productos y precios con el servicio correspondiente. Calcular los subtotales y el total en el servidor con aritmética decimal. |


| Base de datos | Definir claves primarias y la clave foránea entre órdenes e ítems. Aplicar restricciones NOT NULL, CHECK y UNIQUE donde correspondan. Persistir la orden y sus ítems en una sola transacción para impedir registros parciales. |
| --- | --- |
| Consistencia entre servicios | Validar las referencias a usuarios y productos mediante sus respectivos servicios. Definir el comportamiento de Órdenes cuando una referencia sea inválida o una dependencia se encuentre indisponible. Conservar el precio unitario aplicado al momento de registrar la orden. |

Probar al menos una creación válida, un rechazo por falta de autorización, un rechazo por datos inválidos, la aplicación directa de una restricción de base de datos y la reversión de una transacción ante un fallo. Verificar el estado final de la base de datos después de cada operación rechazada.

## 4. Entregar un repositorio público reproducible

Publicar un único repositorio por equipo e incluir:

- Identificar a los dos integrantes y describir sus aportes en el README.md.

- Incluir el código fuente, los Dockerfiles y un archivo compose.yaml en la raíz para levantar Órdenes, Usuarios, Productos y sus bases de datos.

- Incluir los archivos o scripts de seed de cada microservicio. Cargar usuarios y roles de prueba, productos y órdenes de ejemplo con datos coherentes entre servicios. Documentar el orden de ejecución y los comandos desde una base vacía.

- Documentar los pasos para levantar el entorno, ejecutar los seeds y las pruebas, y consultar los endpoints de Órdenes. Incluir ejemplos de solicitudes, respuestas esperadas y credenciales exclusivamente de demostración.

- Adjuntar la matriz STRIDE en Markdown, las pruebas automatizadas y sus evidencias. Proporcionar un .env.example con valores de ejemplo y mantener los secretos reales fuera del repositorio público.

## Rúbrica de calificación

| Criterio | Evidencia esperada | Puntos |
| --- | --- | --- |
| Modelado STRIDE y asociación con CWE | Presentar el análisis y al menos 18 amenazas distintas, con tres por categoría y un CWE justificado por amenaza. | 5 |
| Controles y principios de seguridad | Definir, implementar y vincular al menos un control por amenaza. Demostrar la aplicación de Zero Trust, Shift Left, mínimo privilegio y defensa en profundidad. | 5 |
| Backend e integridad de datos | Implementar las operaciones de Órdenes, validar las reglas en el backend y garantizar la consistencia mediante restricciones y transacciones. | 5 |


| Pruebas y evidencias | Demostrar los resultados de las pruebas funcionales, de seguridad, de restricciones y de reversión de transacciones. | 3 |
| --- | --- | --- |
| Entrega reproducible | Publicar el repositorio con Compose, seeds, documentación de ejecución e identificación de ambos integrantes. | 2 |
| Total |   | 20 |

## Referencias técnicas

- Consultar las seis categorías de amenazas. Modelo STRIDE de Microsoft [URL 🔗](https://learn.microsoft.com/en-us/azure/security/develop/threat-modeling-tool-threats)

- Seleccionar los identificadores a partir de las debilidades aplicables a cada escenario. Catálogo CWE de MITRE [URL 🔗](https://cwe.mitre.org/)

- Fundamentar las decisiones de confianza y las prácticas de desarrollo seguro. NIST SP 800-207 · Zero Trust Architecture · NIST SP 800-218 · Secure Software Development Framework [URL 🔗](https://csrc.nist.gov/pubs/sp/800/218/final)
