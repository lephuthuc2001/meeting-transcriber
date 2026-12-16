# Exporting old reports

The app no longer generates reports. Meetings processed before that change may have a stored report (`reportKey`, under `reports/`), which the history list offers as a Word `.doc` download.

- **The stored text is the input contract.** `lib/resolutionDoc.ts` parses the plain-text layout drawn at the top of that file into Word-compatible HTML; `lib/downloadReport.ts` names and saves the file. Stored reports are never rewritten, so a parser change must keep reading them as they are.
- **Every earlier format must still export.** The parser keeps paths for header-less reports, the `PHỤ LỤC` appendix and missing blocks; keep them.
- The format follows Hướng dẫn số 42-HD/BTCTW (28/10/2025); the reference document is `playground/MẪU Nghị quyết CB.docx` (gitignored).
