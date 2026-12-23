# 2. El dinero en metas no sale de la cuenta

- **Estado**: aceptado
- **Fecha**: 2026-09-21

## Contexto

Aportar a una meta de ahorro escribe una fila en `goal_contributions` con el monto
con signo y nada más: `moveToGoal` no crea transacción ni traspaso. El dinero
nunca se movió en el banco. La meta es una construcción interna de la app.

Pero `computeAccountBalances` sí resta esos aportes, así que la única cifra que la
UI mostraba por cuenta era el saldo ya descontado. El dinero apartado simplemente
desaparecía del saldo sin que nada dijera a dónde se fue.

De ahí salieron tres incoherencias que convivían en el código:

- El patrimonio neto de Resumen restaba las metas; la serie de patrimonio neto de
  `computeStats` no. Dos cifras con el mismo nombre que diferían exactamente en lo
  ahorrado.
- Al editar el saldo de una cuenta, el campo se prellenaba con el saldo descontado
  pero `setAccountBalance` recalculaba la apertura contando solo transacciones y
  traspasos. Abrir el diálogo y guardar sin tocar nada corría el saldo.
- No había forma de saber, mirando una cuenta, cuánto de ella estaba comprometido.

## Decisión

Hay tres cifras por cuenta y se llaman por su nombre (ver `CONTEXT.md`):

- **Saldo de la cuenta**: apertura + ingresos − gastos ± traspasos. Lo que diría el
  banco. Las metas no entran.
- **En metas**: la suma de los aportes de esa cuenta.
- **Disponible**: Saldo de la cuenta − En metas. Es un valor derivado, nunca
  almacenado.

De ahí se sigue el resto:

- El campo de editar saldo significa **Saldo de la cuenta**, porque quien lo abre
  está cuadrando contra su banco y su banco no sabe nada de sus metas. El cálculo
  de `setAccountBalance` ya era correcto; lo que se corrige es el prellenado.
- El dinero en metas **es patrimonio**: ahorrar no empobrece. El patrimonio neto de
  Resumen deja de restarlo y queda de acuerdo con `computeStats`.
- No hay columna nueva ni migración. El dato ya existía en `goal_contributions`.

## Consecuencias

- La cifra grande de cada tarjeta de cuenta pasa a ser el **Disponible**, que puede
  ser menor que lo que dice el banco. La línea "En metas" debajo explica la
  diferencia, y solo aparece cuando hay algo apartado.
- El patrimonio neto de Resumen sube, de golpe, por el monto de lo ahorrado. Se
  acompaña de una línea "de lo cual X en metas" para que el salto tenga explicación.
- Los aportes que vienen de un extra de presupuesto (un Tramo del Reparto del cierre hacia un plan) no
  tienen cuenta: ese dinero cuenta en la meta pero no aparece como **En metas** de
  ninguna cuenta. La suma de "En metas" sobre todas las cuentas puede ser menor que
  la suma de los saldos de las metas, y es correcto que así sea.
- Borrar una cuenta no cascadea sus aportes: los **desliga** (`accountId` queda sin
  definir), que es el mismo caso anterior. El saldo de la meta no se mueve — ahorrar
  y luego cerrar la cuenta de donde salió el dinero no debe hacer encoger la meta —
  y el aporte deja de atribuirse a ninguna cuenta. El diálogo de borrado lo dice
  cuando la cuenta tiene algo apartado.
- Si algún día hacen falta bloqueos manuales, sin meta detrás, esta decisión ya no
  alcanza: **En metas** dejaría de ser el nombre cierto y haría falta persistir algo.

## Nota (2026-10-12)

Las metas de ahorro pasaron a llamarse **Planes de ahorro** y la cifra **En metas**
pasó a **En planes** (ver `CONTEXT.md`). La Meta es ahora la cifra opcional de un
plan. La decisión no cambia: sigue sin columna nueva ni migración.

## Nota (2026-10-12): retiros de un plan

Un retiro hacia una cuenta saca primero lo que **esa** cuenta aportó al plan, y
después lo que llegó al plan sin cuenta (sobrante de un mes, o aportes de una cuenta
borrada). Esa segunda parte entra a la cuenta como un ingreso en «Otros», porque
nunca estuvo en su Saldo de la cuenta. Lo que aportó otra cuenta no se puede retirar
hacia esta: así En planes nunca queda negativo y el Disponible nunca supera el Saldo.

## Nota (2026-12-23): movimientos entre planes

Mover dinero de un plan a otro escribe una resta en el origen y una suma en el destino
por cada cuenta que lo aportó, todas con el mismo `movement_id`. La atribución a la
cuenta se conserva, así que ninguna cifra de la cuenta cambia y lo que llegó sin cuenta
sigue sin cuenta: no se registra ningún ingreso. Solo entre planes de la misma moneda.

Un movimiento no se puede deshacer si dejaría a un plan debiendo dinero de una cuenta
(p. ej. un aporte que ya se movió a otro plan). Al eliminar uno de los dos planes, el
otro conserva su parte como aportes o retiros sueltos.

## Nota (2026-12-23): el dinero de un plan siempre tiene cuenta

Reemplaza lo dicho arriba sobre aportes sin cuenta: permitirlos dejaba planes con dinero
que no estaba en ningún sitio y retiros que inventaban ingresos en «Otros».

- El sobrante que el Reparto del cierre manda a un plan sale de una cuenta elegida, y el
  total por cuenta no puede superar su Disponible.
- Borrar una cuenta con dinero En planes exige pasarlo a otra cuenta de la misma moneda o
  quitarlo de los planes. Se rechaza si deshacer sus traspasos deja otra cuenta en negativo.
- Un retiro solo devuelve lo que esa cuenta aportó; ya no registra ingresos.
- El Saldo no puede bajar de lo que hay En planes, y la moneda de una cuenta con
  movimientos o de un plan con aportes no se cambia.

`goal_contributions.account_id` sigue admitiendo nulos: los datos anteriores conservan su
**Dinero sin cuenta** hasta que el usuario lo asigne o lo quite. Los ingresos en «Otros»
que dejaron retiros viejos no se tocan.
