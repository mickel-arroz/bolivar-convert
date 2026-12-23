# Bolívar Convert

Billetera personal para Venezuela: registra dinero y compras en bolívares y divisas, y las convierte entre monedas usando tasas de cambio de distintas fuentes.

## Language

### Monedas y tasas

**Moneda de visualización**:
La moneda a la que se convierten los montos mostrados en un bloque de la UI. Distinta de la moneda propia de cada monto.
_Avoid_: moneda base, moneda del total

**Moneda de visualización preferida**:
La Moneda de visualización que el usuario eligió para toda la app. Es el default de cada bloque que convierte y la única que se guarda por usuario. De fábrica es el dólar.
_Avoid_: moneda global, moneda por defecto, moneda del perfil

**Override de moneda**:
La Moneda de visualización que un bloque concreto usa en vez de la preferida, porque el usuario se la cambió ahí. Un bloque sin override sigue a la preferida, también cuando esta cambia después; elegir la preferida en un bloque es precisamente quitarle el override. Hoy existen dos: el del Patrimonio neto y el del Precio total de una lista de compras.
_Avoid_: moneda local, moneda de la vista, excepción

**Fuente de tasa**:
De dónde sale la tasa usada en una conversión: BCV, Binance o personalizada (escrita a mano por el usuario).
_Avoid_: proveedor, origen

**Última tasa conocida**:
La tasa más reciente que recibió el dispositivo, mostrada con su fecha cuando no se puede obtener la actual. No caduca. Sirve para consultar y convertir en Tasas, Convertir y Dividir Factura; la billetera nunca la usa, para no registrar dinero con una tasa vieja.
_Avoid_: tasa guardada, tasa en caché, tasa offline

### Cuentas y planes de ahorro

**Plan de ahorro**:
Una alcancía con nombre donde el usuario aparta dinero. No depende del mes y puede tener Meta o no; sin Meta acumula indefinidamente.
_Avoid_: meta de ahorro, objetivo, ahorro, hucha

**Meta**:
La cifra opcional que el usuario quiere alcanzar en un Plan de ahorro. Alcanzarla no cierra el plan: puede seguir recibiendo aportes.
_Avoid_: objetivo, tope, límite

**Meta alcanzada**:
El estado de un Plan de ahorro con Meta cuyo dinero ahorrado llega a ella o la supera. Es reversible: un retiro que lo deja por debajo lo devuelve a en curso. Los planes con Meta alcanzada se muestran después de los demás. Un plan sin Meta nunca la alcanza.
_Avoid_: meta cumplida, plan lleno, objetivo logrado

**Plan completado**:
Un Plan de ahorro con Meta alcanzada que el usuario decide gastar. Deja un gasto en «Planes de ahorro» por cada cuenta que aportó y deja de mostrarse. No se puede mientras tenga Dinero sin cuenta. Eliminar cualquiera de esos gastos lo devuelve tal como estaba. Nunca ocurre solo.
_Avoid_: plan cerrado, plan terminado, meta cumplida

**Dinero sin cuenta**:
La parte de un Plan de ahorro que ninguna cuenta respalda. Ya no se genera: solo queda de datos anteriores al 2026-12-23. No se retira, mueve ni completa hasta asignarle una cuenta de la misma moneda con Disponible suficiente o quitarla del plan.

**Movimiento entre planes**:
Dinero que pasa de un Plan de ahorro a otro de la misma moneda sin pasar por una cuenta. Conserva la cuenta que lo aportó, así que no cambia el Saldo, el Disponible ni lo que hay En planes. Sale primero de la cuenta que más aportó; el Dinero sin cuenta no se mueve. Si uno de los dos planes está completado, no se edita ni se elimina.
_Avoid_: traspaso (es entre cuentas), retiro y aporte, transferencia

**Saldo de la cuenta**:
Todo el dinero que hay en una cuenta, planes incluidos: lo que diría el banco. Es la cifra que el usuario escribe al cuadrar una cuenta, y equivale a Disponible más En planes.
_Avoid_: saldo total, balance real

**Disponible**:
Lo que el usuario puede gastar de una cuenta: su Saldo de la cuenta menos lo que apartó en planes de ahorro.
_Avoid_: saldo libre, balance disponible

**En planes**:
El dinero de una cuenta que el usuario apartó en planes de ahorro. Sigue siendo suyo y cuenta como patrimonio, pero no está Disponible.
_Avoid_: en metas, bloqueado, reservado, apartado, congelado

### Categorías y presupuestos

**Otros**:
La categoría de sistema que recibe lo que el usuario no clasificó. Hay una de gasto y una de ingreso; no se editan, no se borran y la de gasto no admite presupuesto. Los traspasos no tienen categoría.
_Avoid_: sin categoría, varios, misceláneo

**Déficit arrastrado**:
Lo que un presupuesto recibe como neto negativo al concluir el mes anterior. Arranca el mes como ya utilizado de su estimado, sin tope (puede superarlo), y el extra queda en 0: al empezar un mes el extra nunca es negativo. No es un gasto del mes: no crea movimientos ni cuenta en Estadísticas.
_Avoid_: extra negativo, deuda, déficit heredado

**Presupuesto sobrepasado**:
Un presupuesto cuyo gasto del mes es mayor que su límite efectivo (límite más arrastre). Con límite efectivo de cero o menos, cualquier gasto lo sobrepasa.
_Avoid_: excedido, roto, pasado

**Reparto del cierre**:
Lo que el usuario decide, al concluir un mes, sobre el sobrante o déficit de cada presupuesto. Se arma con uno o más Tramos, todos en % o todos en monto, y sus partes suman exactamente el sobrante o déficit. Por defecto, todo se arrastra a la misma categoría.
_Avoid_: distribución, asignación, cierre

**Tramo**:
Una parte del Reparto del cierre con un destino: el arrastre de una categoría el mes siguiente (la misma u otra de la misma moneda), un Plan de ahorro de la misma moneda (solo un sobrante, y sale de la cuenta que se elija) o descartarla. El último tramo de una fila absorbe el redondeo de céntimos.
_Avoid_: porción, división, partida

**Plantilla de presupuesto**:
Un grupo de presupuestos con nombre. Solo una está activa y solo sus presupuestos se ven. Cambiar de plantilla no toca cuentas, movimientos, Planes de ahorro ni compras: el gasto del mes cuenta una sola vez, en su categoría; el extra se mueve de una plantilla a la otra, no se copia; y cada plantilla concluye sus meses por separado.
_Avoid_: grupo, perfil, versión

### Lista de compras

**Lista de compras**:
Una agrupación con nombre y color de productos que el usuario piensa comprar.
_Avoid_: lista, carrito

**Producto**:
Un renglón de una lista de compras, con precio en su propia moneda y una prioridad.
_Avoid_: ítem, artículo, elemento

**Categoría de un producto**:
La categoría de gasto de un Producto. Mientras está pendiente es opcional y solo una intención; al marcarlo como Comprado es la categoría del gasto que se registra, y por ella ese gasto entra en el presupuesto de esa categoría **del mes de la compra**. Cambiarla después mueve el gasto de presupuesto sin tocar el monto ni el Saldo de la cuenta.
_Avoid_: rubro, etiqueta, tipo de gasto

**Prioridad**:
Qué tan pronto el usuario quiere comprar un producto, del 1 al 4, donde **1 es la más urgente**: 1 Alta, 2 Media, 3 Baja, 4 Mínima.
_Avoid_: importancia, urgencia, nivel

**Comprado**:
Un producto que el usuario ya pagó. Sigue contando en el Precio total, pero sale del Restante por pagar.
_Avoid_: completado, hecho, cerrado

### Totales de una lista

**Estimado**:
Los subtotales de una lista **sin convertir**, uno por cada moneda que aparece entre sus productos.
_Avoid_: subtotal, aproximado

**Precio total**:
Lo que cuesta la lista completa, comprados incluidos, convertido a la moneda de visualización.
_Avoid_: total a pagar, gran total

**Restante por pagar**:
Lo que falta por gastar en la lista: solo los productos no comprados, convertido a la moneda de visualización.
_Avoid_: pendiente, faltante, saldo

**Desglose por prioridad**:
El Precio total y el Restante por pagar de una lista, partidos en una cifra por cada prioridad presente.
_Avoid_: resumen por prioridad, breakdown

### Resumen de todas las listas

**Precio total de todas las listas**:
El Precio total de cada lista de compras, sumado, convertido a la moneda de visualización.
_Avoid_: precio total global, gran total

**Restante total por pagar**:
El Restante por pagar de cada lista, sumado, convertido a la moneda de visualización.
_Avoid_: restante global, pendiente total

**Comprados** / **Por comprar**:
Los dos conteos de productos de una lista: cuántos ya se pagaron y cuántos no.
_Avoid_: completados, pendientes, hechos

### Estadísticas

**Periodo**:
El tramo de tiempo que miran las Estadísticas. Hoy está fijo en «todo» (desde el primer movimiento) y no hay selector; el cálculo sigue soportando el último mes, los últimos 6 meses y el último año. Toda card de Estadísticas lo respeta; las cifras que son estado de hoy (lo ahorrado frente a la Meta, el Restante por pagar) lo acompañan sin depender de él.
_Avoid_: rango, filtro, intervalo, fechas

**Agrupación**:
Cada cuánto junta una gráfica de Estadísticas sus cifras: por semana en el último mes, por mes en los demás Periodos, y por trimestre en «todo» cuando hay más de dos años de historia.
_Avoid_: granularidad, resolución, cubeta, corte

**Tasa de ahorro**:
La parte de los ingresos que no se gastó: ingresos menos gastos, sobre ingresos. Sin ingresos no hay Tasa de ahorro (no es 0%), y nunca se calcula por semana: necesita al menos un mes para comparar lo que entra con lo que sale.
_Avoid_: porcentaje de ahorro, ahorro %, margen

**Aportado en el periodo**:
Lo que entró a un Plan de ahorro menos lo que se retiró, con fecha dentro del Periodo. Distinto de lo ahorrado, que es todo lo que el plan tiene hoy.
_Avoid_: ahorrado en el periodo, depositado, abonado

**Comprado en el periodo**:
El precio de los productos que se marcaron Comprados con fecha de compra dentro del Periodo, convertido a la moneda de visualización. Distinto del Restante por pagar, que es lo pendiente hoy.
_Avoid_: gastado en la lista, pagado en el periodo

**Presupuesto vs gastado del periodo**:
Lo presupuestado y lo gastado en cada categoría sumando los meses del Periodo; en el último mes es solo el mes actual. Lo que un mes le arrastra al siguiente cuenta una sola vez (ver ADR 0006).
_Avoid_: uso del presupuesto, consumo, ejecución

### Consejos

**Consejo**:
Un párrafo corto generado a partir de los datos agregados del usuario, que se muestra arriba de una pestaña. Hay dos: el de Estadísticas mira hacia atrás (resume ingresos, gastos totales y patrimonio, comenta el avance de sus planes de ahorro y lo que le falta por pagar en sus listas de compras, y recomienda a dónde asignar el dinero, sin enumerar gastos menores) y el de Presupuestos hacia adelante. El de Estadísticas es un solo texto sobre todo el historial (el mismo Periodo «todo» que muestran las Estadísticas); los dos salen de la misma petición. Hay a lo sumo uno nuevo por día del usuario, y solo si entra a alguna de esas dos pestañas; lo nuevo reemplaza en pantalla al anterior apenas llega. El prompt le pone un límite de largo, pero el consejo nunca se recorta: una respuesta que pasa del triple de ese límite se descarta y se prueba el siguiente modelo. Mientras se lee lo guardado, su tarjeta muestra un skeleton.
_Avoid_: recomendación, insight, tip, análisis

**Cifras del consejo**:
Toda cifra de dinero que el Consejo menciona dice a qué moneda se refiere (bolívares, dólares o euros) y todo porcentaje lleva su «%». Vive en `buildAdvicePrompt`, igual que la Voz del consejo.
_Avoid_: cifra suelta, número sin moneda

**Voz del consejo**:
La de un asesor financiero venezolano que tutea y es cercano, con a lo sumo un modismo venezolano por consejo. Es una decisión de producto, no un accidente del modelo: vive en `buildAdvicePrompt`.
_Avoid_: tono neutro, español internacional, formal, jerga recargada

**Texto genérico**:
El consejo que vive en el código y se muestra cuando no hay nada guardado, cuando el usuario no tiene datos suficientes o cuando la generación falla. Nunca es un error ni un espacio vacío.
_Avoid_: placeholder, fallback, texto por defecto
