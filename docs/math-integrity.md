# Math Challenge Bank & Scoring Integrity Verifier

Herramienta offline para verificar bancos de desafíos matemáticos y sesiones de torneo. No modifica `index.html` ni MateAventura.

## Qué comprueba

- IDs únicos
- Corrección matemática exacta (sin deriva de punto flotante ni `NaN`)
- Unicidad de opciones en preguntas de elección múltiple
- Balance de dificultad por mundo
- Límites de puntaje, intentos, pistas y temporizador
- Rechazo de symlinks y path traversal (`O_NOFOLLOW` + ruta canónica)

Por defecto audita los 48 desafíos de `index.html` y los 180 ítems de MateAventura (`Index.html` y `Code.gs`).

## Ejemplos

```bash
node tools/verify-math-integrity.mjs
node tools/verify-math-integrity.mjs --format markdown --out audit.md
node tools/verify-math-integrity.mjs --bank tests/fixtures/math-integrity/valid-bank.json --session tests/fixtures/math-integrity/valid-session.json
node tools/verify-math-integrity.mjs --baseline baseline.json --fail-on-regression --format html --out audit.html
```

`--root` limita las lecturas/escrituras a un directorio real. Las rutas con `..`, symlinks o archivos fuera de esa raíz terminan con código `2`.

## Informes

`--format json|markdown|html`. El HTML es autocontenido, escapa todo el texto interpolado y no carga scripts ni recursos externos. El JSON incluye un digest SHA-256 canónico.

## Códigos de salida

| Código | Significado |
| --- | --- |
| 0 | Banco/sesión limpios; sin regresiones si se pidió `--fail-on-regression` |
| 1 | Violación de integridad o regresión respecto del baseline |
| 2 | Argumentos, JSON, ruta o archivo inválidos |
