# resizerr

resizerr is a responsive document workspace with an AngularJS and Bootstrap 5 frontend, an Express gateway, and three Express processing services. Uploaded workspace files and downloaded results live in the current browser’s IndexedDB. Processing requests send only the selected files and their job settings to the service.

## Start the demo

### Complete stack

With Docker and Docker Compose installed, run this from the project directory.

```sh
docker compose up --build
```

Open [resizerr on localhost](http://localhost:3000). The container build includes the native tools, and only the gateway publishes a host port. Stop it with `docker compose down`.

### Node.js development

Use Node.js 22 or later. On Windows, use `npm.cmd` if PowerShell blocks `npm.ps1`.

```sh
npm ci
npm start
```

Open [resizerr on localhost](http://localhost:3000). The launcher starts the gateway on port 3000 and the processing services on 4101–4103. Override these using `PORT`, `PDF_PORT`, `CONVERSION_PORT`, and `SECURITY_PORT`. The Node launcher binds to loopback.

For a quick walkthrough, upload `examples/demo/project-notes.pdf` and `examples/demo/supporting-notes.pdf` from **Overview**. Go to **Merge PDF**, select both files from **My files**, and use the move controls or drag to reorder them. Run the job, preview the five pages, then download the result. **Download history** contains the downloaded copy. Regenerate the demo fixtures with `npm run demo`.

The following system dependencies enable the associated tools in the Node setup.

| Dependency | Tools | Optional executable override |
| --- | --- | --- |
| LibreOffice | Word, Excel, PowerPoint, and sanitized local HTML to PDF | `SOFFICE_BIN` |
| Ghostscript | Low, medium, and high compression | `GS_BIN` |
| qpdf | 256-bit PDF protection, unlock with password, and repair | `QPDF_BIN` |
| OCRmyPDF with Tesseract English/Spanish and Ghostscript | Searchable PDF and PDF/A-2b | `OCRMYPDF_BIN` |
| Poppler | OCR output as plain text | `PDFTOTEXT_BIN` |
| Python with PyMuPDF | Replace text inside a selected area | `PYTHON_BIN` |

## Source structure

```text
frontend/
  src/              AngularJS routes, controllers, services, and directives
  views/            Bootstrap templates
  assets/           Styles and icons
backend/
  gateway/          Static web serving and API routing
  services/
    pdf/            Page operations, compression, images, and visual editing
    conversion/     Office conversion, JPG export, PDF/A, and OCR
    security/       Protection, unlock, repair, and certificate signing
  packages/         Shared upload validation, PDF loading, and native tool execution
infra/docker/       Gateway and processing container builds
scripts/            Local service launcher and demo file generation
tests/integration/  Tests through the public HTTP gateway
examples/demo/      Sample PDFs and image
docs/               Architecture and code navigation
```

See [Architecture and code navigation](docs/architecture.md) for service entry points and the request flow.

## Processing API

Send `multipart/form-data` to `POST /api/tools/{operation}`. Repeat the `files` field in the desired order. Send a single JSON object as the optional `settings` field and an optional file as `asset`. The response contains downloadable bytes with a `Content-Disposition` filename, or a JSON `error` with an HTTP failure status. Uploads are limited to 16 documents and 40 MB combined, including any asset. Browser preview uses PDF.js for PDFs and the built-in image viewer for JPG and PNG.

```sh
curl -f -o merged.pdf -F "files=@examples/demo/project-notes.pdf" -F "files=@examples/demo/supporting-notes.pdf" http://localhost:3000/api/tools/merge
```

| Operations | Settings |
| --- | --- |
| `merge`, `images-to-pdf`, `office-to-pdf`, `repair` | No settings required |
| `split` | `ranges` such as `"1-3;4,6"`. Semicolons start new output files. Omit for one PDF per page. |
| `extract`, `remove` | `pages` such as `"2,4-6"` |
| `organize` | `order` containing one `{"page":1,"rotation":90}` per page. Page numbers start at 1. |
| `compress` | `level` of `low`, `medium`, or `high`. Compare `X-Original-Bytes` and `X-Result-Bytes` before downloading. |
| `pdf-to-word`, `pdf-to-excel`, `pdf-to-powerpoint`, `pdf-to-jpg`, `pdf-to-pdfa` | No settings required |
| `page-numbers` | `position`, `style` (`plain` or `total`), `fontSize`, and `start` |
| `watermark` | `mode` (`text` or `image`), `text`, `opacity` (1–100), and image `asset` for image mode |
| `crop`, `edit`, `visual-sign` | Rectangle percentages `x`, `y`, `width`, `height` from the top-left of the PDF crop box. Crop accepts optional `pages`. Edit accepts `page`, `mode` (`text`, `replace`, `highlight`, `draw`), `text`, `fontSize`, or normalized `strokes`. Visual sign accepts `page` and a PNG/JPG `asset`. |
| `protect` | `password`, optional `ownerPassword`, and boolean `print`, `modify`, `copy` permissions |
| `unlock` | `password` |
| `digital-sign` | Optional certificate `password`, optional `signer`, and a PKCS#12 `asset` |
| `ocr` | `language` (`eng` or `spa`), and `format` (`pdf` or `text`) |

## Behavior and limits

- PDF-to-Word extracts editable paragraphs. PDF-to-Excel infers columns from text positions and creates one sheet per PDF page. PDF-to-PowerPoint uses one full-page image per slide. PDF-to-JPG returns a JPEG for one page or a ZIP for multiple pages.
- HTML import keeps a sanitized subset of local HTML. Complex CSS layouts, scripts, embedded media, and linked assets are omitted. Office rendering depends on available fonts.
- Text replacement is area-based and uses an embedded standard PDF font. Font matching and reflow of existing paragraphs are outside the editor’s scope. Fit replacement text in the selected region. Cropping sets the visible page boundary and preserves source content outside it.
- PDF protection uses qpdf and relies on the viewer to honor editing, copying, and printing permissions. Digital signing uses the uploaded certificate without timestamping. Modifying a signed PDF can invalidate an earlier signature.
- The low compression setting can use PDF object streams when Ghostscript is unavailable. When compression grows the file, resizerr returns the original bytes. Repair can recover damaged structure when qpdf can read enough of the file.
- English and Spanish are available for navigation, catalog, and tool controls. Some diagnostic messages use English. Testimonials describe example workflows. The demo uses browser-local storage and has no user accounts.
- The documented deployment is a local demo. AngularJS 1.x has reached end of support. A public deployment requires a supported client stack and controls appropriate for untrusted document processing and certificate handling.

## Verify

```sh
npm test
```

Run the native test against the running Compose stack using `RESIZERR_TEST_URL=http://127.0.0.1:3000` and `RESIZERR_TEST_NATIVE=1`. Set these variables in your shell before running `npm test`. The default tests start their own temporary instance on available local ports and skip the native test.
