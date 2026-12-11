# Centro de Viajes by sahigob

Primera versión funcional de la aplicación independiente. Es una web estática (HTML, CSS y JavaScript ES modules) pensada para publicarse en GitHub Pages cuando el propietario lo autorice.

## Qué hace

- Inicia sesión por separado en los proyectos Firebase ya existentes de AppRutas y Memoria de Viajes, utilizando el mismo correo y contraseña introducidos una sola vez.
- Lee los clientes de `clientes` filtrando por el UID autenticado en AppRutas.
- Lee los lugares de `users/{uid}/places` en Memoria de Viajes, después de comprobar `authorizedUsers/{uid}`.
- Permite seleccionar varios clientes concertados y buscar otros clientes cercanos a cualquiera de ellos.
- Calcula las distancias por carretera mediante OSRM Table (servicio público, sin clave ni facturación). Si el servicio no responde, no sustituye la distancia por una estimación en línea recta.
- Muestra exclusivamente lugares ya guardados en Memoria de Viajes; no realiza búsquedas de restaurantes o comercios nuevos. Cuando hay clientes concertados seleccionados, calcula también la distancia por carretera a los lugares guardados cercanos.
- Permite añadir candidatos a la planificación, quitar paradas, exportar la planificación a JSON y recuperarla desde ese archivo.
- Envía las paradas a Previsión Viajes mediante el formato de integración `#pv=` ya utilizado por AppRutas, con los modos `selection-order` y `optimized`.

## Archivos

- `index.html`: estructura de la aplicación.
- `styles.css`: diseño adaptable a móvil y escritorio.
- `app.js`: autenticación, lectura de datos, búsqueda de clientes próximos, exportación/importación y enlace con Previsión Viajes.

## Cómo probarla sin publicar

1. Descarga y descomprime esta carpeta.
2. Para evitar restricciones del navegador con módulos ES, abre una terminal en la carpeta y ejecuta `python -m http.server 8000`.
3. Abre `http://localhost:8000`.
4. Inicia sesión con las credenciales de las aplicaciones existentes.
5. Comprueba que ambas fuentes aparecen conectadas. Si Memoria de Viajes muestra que la cuenta no está autorizada, el UID usado por esa autenticación no figura en `authorizedUsers`; no se modifica ni se intenta saltar esa regla.
6. Selecciona dos o más clientes concertados y pulsa «Buscar clientes cercanos».
7. Selecciona los clientes adicionales que quieras añadir a la planificación.
8. Guarda una copia JSON si quieres recuperar la selección más adelante.
9. Para probar Previsión Viajes, pulsa uno de los dos modos. La aplicación abrirá Previsión Viajes con las paradas en el formato de integración existente.

## Publicación futura en GitHub Pages

Subir estos tres archivos a un repositorio nuevo y activar GitHub Pages será un paso externo de publicación. No se ha realizado. Antes de publicar, hay que comprobar en Firebase Authentication que el dominio final de GitHub Pages está autorizado en ambos proyectos.

## Límites deliberados de esta versión

- No crea Firebase nuevo, no crea colecciones, no modifica reglas ni escribe datos en las aplicaciones originales.
- No guarda viajes en un servidor. La planificación se conserva mediante un archivo JSON exportable/importable; una base persistente compartida requeriría autorizar una solución de almacenamiento independiente.
- No utiliza localStorage ni guarda la contraseña. Las sesiones Firebase usan persistencia de sesión del navegador.
- La lectura de AppRutas depende de sus reglas actuales de Firestore. No se encontró un archivo `firestore.rules` en la ruta raíz del repositorio al inspeccionarlo; por tanto, el acceso debe probarse con la cuenta real.
- La lectura de Memoria de Viajes respeta las reglas existentes: el UID debe estar autorizado.
- OSRM público es un servicio comunitario sin garantía de disponibilidad ni SLA. No hay coste activado, pero puede haber limitaciones de uso.
- El enlace a Previsión Viajes conserva la integración existente. La aplicación de Previsión puede solicitar su propio inicio de sesión.

## Decisiones asumidas

- Una sola pantalla de acceso solicita el correo y la contraseña una vez y prueba la autenticación en ambos Firebase independientes.
- Si una fuente no permite autenticación o lectura, la otra puede seguir funcionando y el estado de cada conexión se muestra por separado.
- Radio inicial de búsqueda: 30 km por carretera, modificable entre 10 y 75 km.
- Los clientes sin coordenadas no se incluyen en el cálculo, porque no se puede medir su proximidad.
- Los lugares guardados se ordenan por distancia por carretera al cliente concertado más cercano. Solo se calculan para lugares dentro de un prefiltro geográfico de 70 km; los demás aparecen sin distancia.
- El envío a Previsión Viajes utiliza la lista en su orden actual o solicita la optimización en Previsión Viajes mediante el modo ya existente.
- La planificación se exporta como JSON en lugar de escribirse en Firebase, para respetar la prohibición de modificar datos y evitar nuevos costes.
