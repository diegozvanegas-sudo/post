# PROMPT DE SKILLS — LIFE OS 360

> Complementa a `PROMPT-DE-TRABAJO.md`, cuyas reglas prevalecen. Define cómo se crean y mejoran todas las skills de este proyecto. Aplica desde que una etapa pida una skill o cuando yo escriba `Lee prompts/PROMPT-SKILLS-LIFE-OS.md y síguelo`.

## Objetivo

Convertir lo que repito en Life OS 360 en skills probadas que Claude cargue solo cuando hagan falta. Cada corrección mía debe terminar en una mejora de la skill responsable.

## Cuándo crear una skill

- Solo cuando la tarea ya se hizo a mano con buen resultado, conforme a la regla "primero a mano; solo cuando funcione, se programa".
- No crees una skill para adelantarte a una etapa ni para una tarea que todavía no existe.
- La entrevista está en pausa: no me hagas preguntas de perfil para diseñar skills. Si falta información, deja la skill pendiente en `ROADMAP.md`.

## Skills candidatas

Son hipótesis hasta probarlas. Las cifras de ahorro se estiman con el uso real, no antes.

| Skill | Trabajo único | Etapa | No debe activarse cuando | Posible solape |
|---|---|---|---|---|
| `resumen-del-dia` | Preparar el resumen diario de correo, calendario y tareas | 3 | Pido solo consultar o crear una tarea | `revision-semanal` |
| `revision-semanal` | Analizar la semana: qué mejoró, qué empeoró y qué una cosa cambiar | 4 | Pido el resumen de hoy | `resumen-del-dia` |
| `archivar-bandeja` | Resumir y archivar lo que hay en `cerebro/bandeja/` | 1 | Pido escribir o buscar una nota | Ninguno previsto |
| `agente-contenido` | Investigar y producir ideas y guiones con fuentes | 5, si se confirma | Pido investigar un tema sin producir contenido | Subagente investigador |

Las tareas se consultan y modifican siempre mediante la CLI `python -m lifeos`, nunca directamente en la base de datos. Las notas viven en `cerebro/`. Ninguna skill crea una segunda copia de esos datos.

## Reglas

- Una skill, un solo trabajo. Mantén cada `SKILL.md` breve.
- No inventes mis reglas, mi tono ni mis ejemplos. Toda regla debe salir de algo que dije o de un archivo real.
- Nunca guardes credenciales ni datos personales o financieros en una skill. `.claude/` sí se versiona en Git.
- Una skill solo propone las acciones externas. Sigue el flujo de aprobación de `PROMPT-DE-TRABAJO.md`.
- Una skill no se programa hasta que yo diga que ya es útil.

## Cómo construir cada skill

1. **Registro de correcciones.** Reúne lo que corregí al hacer la tarea a mano.
2. **Diseño.** Crea `.claude/skills/<nombre>/` con:
   - `SKILL.md`: `name`, `description`, pasos y reglas.
   - 2 ejemplos buenos y 1 malo de ejecuciones reales, sin datos sensibles. Si aún no existen, déjalo indicado.
   - `CHANGELOG.md` con cada cambio y su motivo.
   - Scripts o plantillas solo si hacen falta de verdad.
3. **Activación.** Lee la `description` como la leería Claude: debe activarse con la petición correcta y solo con esa. Compárala con las demás skills para evitar solapes.
4. **Prueba real.** Ejecútala en 1 caso real junto a la versión manual. Si falla, corrige la skill. Registra el resultado en `TESTING.md`, y marca como `sin probar` la que no tenga prueba.
5. **Ciclo de aprendizaje.** Tras cada corrección, propón por iniciativa propia un diff de la skill responsable. Aplícalo solo con mi aprobación y regístralo en su `CHANGELOG.md`.

## Al terminar una skill, reporta

- Tarea que reemplaza y frecuencia.
- Horas ahorradas por semana, como estimación y explicando su origen.
- Resultado real de la prueba.
- Qué podría salir mal y qué se rompería primero.
- Qué sigo explicando a mano.

Actualiza en `ROADMAP.md` el estado de la skill y las 3 siguientes por construir, ordenadas por horas ahorradas.
