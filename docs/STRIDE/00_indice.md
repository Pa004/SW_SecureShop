# Índice del modelado de amenazas STRIDE

Los archivos están numerados en el orden en que se hizo el trabajo. La numeración es solo de ordenación; la "Tabla 6" sigue siendo el número de tabla del paper.

| Orden | Archivo | Fase | Contenido |
|---|---|---|---|
| 00 | `00_indice.md` | Índice | Este documento |
| 01 | `01_analisis_stride.md` | Fase 1 | Análisis STRIDE inicial: 36 amenazas, 6 categorías, 3 zonas, sin CWE. IDs `A1-…` a `A3-…` |
| 02 | `02_tabla_stride.md` | Fases 2-4 | **Fuente canónica**: 44 amenazas con CWE, causa raíz, control, evidencia en código y demostración; apéndices A-D |
| 03 | `03_tabla_stride.tex` | Entregable | Tabla compacta de 6 columnas para el paper (se regenera) |
| 03 | `03_tabla_stride.docx` | Entregable | La misma tabla en Word (se regenera) |
| 03 | `03_tabla_stride.pdf` | Entregable | La misma tabla en PDF (se regenera) |
| 04 | `04_mfa_backend.md` | Control transversal | Amenazas STRIDE vinculadas a CWE, flujo MFA, controles implementados y verificación solo en backend |

Herramientas, sin numerar: `generar_artefactos.py` (genera los tres entregables desde `02_tabla_stride.md`) y `requirements.txt` (sus dependencias).

Para regenerar los entregables desde la raíz del proyecto:

```bash
python docs/STRIDE/generar_artefactos.py
```

La trazabilidad completa está en `02_tabla_stride.md`: sección 0 (fases), apéndice C (puente de las 36 amenazas a las 44 filas y estado de la demostración) y apéndice D (decisiones de consolidación).
