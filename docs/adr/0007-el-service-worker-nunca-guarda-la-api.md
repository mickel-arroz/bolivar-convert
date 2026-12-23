# 7. El service worker nunca guarda respuestas de `/api/`

- **Estado**: aceptado
- **Fecha**: 2026-12-23

## Contexto

La configuración por defecto de Serwist (`defaultCache`) guarda los GET de `/api/` durante
24 horas y los devuelve si no hay red o si esta tarda más de 10 segundos. Con la billetera
eso mostraría saldos viejos como actuales, la app podría sincronizar cambios calculados
sobre ellos, y los datos de un usuario quedarían en el dispositivo tras cerrar sesión.

Excluir solo `/api/wallet/` no basta: el service worker devolvería tasas viejas sin que la
app supiera que lo son.

## Decisión

El service worker guarda páginas y archivos de la app. Toda petición a `/api/` va siempre a
la red.

## Consecuencias

- Sin conexión, la billetera no muestra datos.
- La Última tasa conocida la guarda la propia app con su fecha, no el service worker. Así
  puede avisar que no es la actual y no usarla en la billetera.
