# Paginación de listados

Las rutas frecuentes devuelven una página con cursor. El sitemap y los contratos que necesitan el conjunto completo recorren todas las páginas y fallan si el cursor no avanza. No se recorta el sitemap a la primera página.

## Índices

| Consulta | Índice | Orden |
| --- | --- | --- |
| Feed global publicado | `posts.by_status_and_publishedAt` | `publishedAt` descendente |
| Blog de un tenant | `posts.by_tenant_and_status`, luego legado `posts.by_org_and_status` | fecha de publicación en la fase principal |
| Posts publicados de un autor | `posts.by_author_and_status`, luego legado `posts.by_author_doc` | `updatedAt` en la fase principal |
| Panel editorial | `posts.by_author_and_status` o `posts.by_org_and_status` | `updatedAt` descendente |
| Destacados | `posts.by_status_and_featured` | `publishedAt` descendente, tope de página |
| Comentarios de un post | `comments.by_post_doc` y `comments.by_post` | `createdAt` descendente |
| Comentarios del panel | `comments.by_tenant_and_createdAt` | `createdAt` |
| Autores, categorías y etiquetas | orden de la tabla o `by_org` / `by_author` / `by_tenant` | página acotada |

Etiqueta, categoría y texto del feed se aplican sobre el índice ordenado. La búsqueda no carga todos los posts para filtrarlos en memoria. El tamaño de página queda entre 1 y 50.

## Totales

`category.postCount`, `tag.postCount`, `user.postCount` y `post.comments` siguen siendo los contadores guardados. `listingStats` acumula vistas, me gusta y estados por ámbito. Una fila solo se usa como total cuando `complete` es true, así una página visible no se presenta como el total del tenant. Hasta ese recálculo, el panel recorre el índice editorial por páginas y suma el conjunto completo.

## Medición

`pnpm test:listing-pagination` recorre 240 publicaciones sintéticas. Una página sin filtro lee exactamente su tamaño. El recorrido completo no omite ni duplica, incluso cuando varias filas comparten la misma fecha. Los filtros de tenant, etiqueta, categoría y texto se evalúan sobre todo el conjunto elegible. El walker del sitemap aborta si el cursor se queda quieto. La salida del script imprime lecturas y latencia de ese conjunto en memoria, sin proveedores de IA ni de audio.

El índice `comments.by_tenant_and_createdAt` y la tabla `listingStats` forman parte del esquema. Hace falta sincronizar el deployment de Convex para que el panel los use en el backend desplegado. Hasta entonces, las lecturas públicas siguen usando los índices que ya existían y las escrituras de `listingStats` no hacen nada si la tabla aún no está disponible.
