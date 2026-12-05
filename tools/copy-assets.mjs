// Self-hosts OCR engine files so the app does not depend on a third-party CDN at run time.
import { cpSync, mkdirSync, readdirSync } from 'fs'
mkdirSync('public/tess/core', { recursive: true }); mkdirSync('public/tess/lang', { recursive: true })
cpSync('node_modules/tesseract.js/dist/worker.min.js', 'public/tess/worker.min.js')
for (const f of readdirSync('node_modules/tesseract.js-core')) if (/^tesseract-core.*lstm\.(wasm\.js|js|wasm)$/.test(f)) cpSync(`node_modules/tesseract.js-core/${f}`, `public/tess/core/${f}`)
cpSync('node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'public/tess/lang/eng.traineddata.gz')
cpSync('node_modules/pdfjs-dist/build/pdf.worker.min.mjs', 'public/pdf.worker.min.mjs')
console.log('assets copied')
