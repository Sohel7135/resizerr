# Architecture and code navigation

The project uses one root npm manifest and lockfile. The gateway and the three processing services run as separate Node.js processes. They communicate over HTTP.

## Follow a request

1. The browser loads the AngularJS entry at `frontend/src/main.mjs`. Routes live in `frontend/src/routes.mjs` and render templates from `frontend/views/`.
2. The tool controller assembles the job settings and gives the selected files to `frontend/src/services/processor.mjs`. That service sends the request to `POST /api/tools/{operation}`.
3. The gateway forwards the multipart request to the owning service. The public routes and target URLs live in `backend/gateway/src/tool-proxy.mjs`.
4. The processor’s `src/server.mjs` registers the service’s `src/operations.mjs`. Shared HTTP code validates the upload and sends the operation’s output back through the gateway.
5. The browser previews supported outputs and saves downloaded copies to IndexedDB using `frontend/src/services/library.mjs`.

## Find the code

| Change | Start here |
| --- | --- |
| Add or change a tool card | `frontend/src/catalog/tools.mjs` |
| Change tool validation or settings UI | `frontend/src/controllers/tool.mjs` and `frontend/views/settings.html` |
| Change upload, drag-to-reorder, drawing, or preview UI | `frontend/src/directives/` |
| Change Spanish labels | `frontend/src/i18n/es.mjs` and the translated catalog fields in `frontend/src/catalog/tools.mjs` |
| Add or reroute a processing endpoint | `backend/gateway/src/tool-proxy.mjs` and the owning service’s `src/operations.mjs` |
| Change page ranges, image embedding, or visual annotations | `backend/services/pdf/src/document-tools.mjs` or `backend/services/pdf/src/annotations.mjs` |
| Change PDF text extraction or rendering for exports | `backend/services/conversion/src/pdf-reader.mjs` |
| Change upload limits or file validation | `backend/packages/processing/src/limits.mjs` or `backend/packages/processing/src/files.mjs` |
| Change native commands or temporary directory handling | `backend/packages/processing/src/native-tools.mjs` |
| Change Docker services or images | `compose.yaml` and `infra/docker/Dockerfile` |
| Verify a change through the public API | `tests/integration/gateway.test.mjs` |

Keep processing operations in their owning service. Place utilities shared by multiple services in `backend/packages/`. The shared PDF loader lets the signing service load a PDF independently of the PDF service’s HTTP entry point.
