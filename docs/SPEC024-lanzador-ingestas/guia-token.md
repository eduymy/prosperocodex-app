# Guía: token del lanzador de ingestas

Supabase lanza las ingestas pidiéndoselo a GitHub, y para eso necesita un token. Lo crea y lo guarda el administrador. **El valor no se escribe nunca en el repositorio, en un chat, en una incidencia ni en el panel.**

## 1. Crear el token en GitHub
1. En GitHub, abre **Settings → Developer settings → Personal access tokens → Fine-grained tokens** y pulsa **Generate new token**.
2. Rellena:
   - **Token name**: `prosperocodex-ingestas`.
   - **Resource owner**: la cuenta dueña del repositorio.
   - **Expiration**: un año. Si no la cambias, GitHub pone 30 días.
   - **Repository access**: **Only select repositories**, y solo `prosperocodex-app`.
   - **Repository permissions**: **Actions**, en **Read and write**. GitHub añade solo **Metadata**, de lectura. Nada más.
3. Genera el token y cópialo. Solo se muestra una vez: deja la página abierta hasta guardarlo.

Con esos permisos, el token sirve para lanzar y consultar los workflows de este repositorio. No puede cambiar el código ni ver otros repositorios.

## 2. Guardarlo en Supabase
1. En el proyecto de Supabase, abre **Integrations → Vault → Secrets** y pulsa **Add new secret**.
2. **Name**: `github_dispatch_token`, exactamente así.
3. **Secret**: pega el token, sin espacios ni saltos de línea.
4. Guarda y cierra la página de GitHub.

5. En los ajustes de la API del proyecto (**Data API → Exposed schemas**), comprueba que solo están `public` y `graphql_public`. El esquema `net` no debe estar nunca: por él pasa el token al enviar cada petición.

El token se guarda desde esa página y no desde el SQL Editor, que conserva las consultas: el token quedaría escrito en una de ellas.

## 3. Comprobarlo
- A la siguiente hora en punto y 17 minutos, el inicio de `/admin` muestra el lanzamiento de las alertas como aceptado.
- En GitHub, en la pestaña **Actions**, aparece una ejecución de `ingest-alerts` lanzada a mano (`workflow_dispatch`) por la cuenta dueña del token.

## 4. Renovarlo
Cuando caduque, el panel avisará de que GitHub rechaza los lanzamientos. Mientras tanto siguen funcionando los horarios de respaldo de GitHub, con menos frecuencia.

1. En GitHub, abre el token y pulsa **Regenerate token**.
2. En Supabase, en **Integrations → Vault → Secrets**, edita `github_dispatch_token` y pega el valor nuevo. No crees otro secreto con el mismo nombre.

## 5. Si el token se filtra
Bórralo en GitHub (**Delete**): deja de servir al momento. Después crea otro con el paso 1 y guárdalo como en el paso 4.
