# Publicación programada de artículos

Un artículo `scheduled` se publica solo cuando llega su instante UTC. El editor convierte la hora de pared; un cron interno hace el cambio de estado.

## Precisión

- El cron `publish-due-scheduled-posts` corre cada **1 minuto** (`convex/crons.ts`).
- Un artículo vencido se publica en la siguiente ejecución. En condiciones normales eso ocurre en menos de 2 minutos desde el instante programado.
- Cada ejecución publica como máximo **25** artículos y revisa como máximo **200** candidatos del índice, los más antiguos primero.
- Si el lote se llena o la ventana de 200 se agota, `hasMore` queda en verdadero y el minuto siguiente continúa. No hay que relanzar nada a mano.
- Si la mutación falla, Convex revierte el lote. El siguiente minuto vuelve a leer los mismos pendientes. No queda una publicación a medias.

## Zona horaria

- `scheduledFor` se guarda como instante UTC canónico: `YYYY-MM-DDTHH:mm:ss.sssZ`.
- El editor pide fecha, hora y una zona IANA. La zona de partida es `scheduledTimeZone` del artículo o, si no hay, la zona de la cuenta.
- `scheduledTimeZone` solo sirve para volver a mostrar esa hora. La comparación del cron usa el instante UTC.
- Una hora que no existe o que ocurre dos veces por el cambio de horario se rechaza. Hay que elegir el otro lado del cambio.
- Programar sin fecha, con una fecha inválida o con una zona IANA desconocida también se rechaza.
- Pasar a borrador o publicar ahora borra `scheduledFor` y `scheduledTimeZone`. El cron deja de ver ese artículo.

## Qué escribe la publicación

Dentro de la transacción el cron relee el documento y publica solo si sigue en `scheduled` y el instante ya venció (`scheduledFor <= now`).

- `status` pasa a `published`.
- `publishedAt` se escribe una sola vez, con la fecha UTC del momento de publicación (`YYYY-MM-DD`), igual que una publicación manual. Si el artículo ya tenía `publishedAt`, se conserva.
- `updatedAt` pasa a ser el instante UTC de esa ejecución.
- No se tocan vistas, likes, comentarios ni contadores de taxonomía.
- Un borrador, una reprogramación futura, un artículo ya publicado o uno eliminado no se modifican. Por eso repetir el cron no cambia `publishedAt` ni duplica efectos.
- Las funciones del cron son `internalMutation`. Crear, cambiar la fecha o cancelar sigue exigiendo la sesión del tenant en `posts.create` y `posts.update`.

## Dónde aparece el artículo

Las lecturas públicas (`list`, ficha, feed, sitemap y JSON-LD) incluyen un post solo cuando `status` es `published`. Esas queries no llaman a `Date.now`. `fetchQuery` pide los datos con `cache: "no-store"`, así que el siguiente render del blog, de `/explorar` y del SEO ve el artículo en cuanto el cron lo publicó. El panel editorial sigue revalidando sus rutas cuando alguien guarda a mano.

## Registros heredados

- Sin `scheduledFor`: no entran al índice y no se publican. Hay que programarlos de nuevo en el editor.
- Fecha sin hora (`2026-10-01`) u otro texto que no sea un instante: no se publican y no se reescriben. El editor pide una fecha y una zona nuevas.
- Esos textos, si ordenan antes del instante actual, ocupan un lugar en la ventana de 200. Un vencido válido detrás de más de 200 heredados inválidos espera a que alguien corrija esos registros.
- Un instante UTC ya vencido, aunque sea antiguo, sí se publica en el siguiente lote. Es el atraso recuperable.

## Comprobación

```bash
pnpm test:scheduled-publication
```

El reloj de esas pruebas es un argumento `now`. El cron de producción no lo envía y usa la hora del servidor.
