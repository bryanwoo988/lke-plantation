Reads the number on a tree's tag, on the phone itself (nothing is sent anywhere). Used by shared/pages/treetag.js.
Files, unchanged from their publishers:
  tesseract.min.js, worker.min.js                    tesseract.js 7.0.0        Apache License 2.0
  tesseract-core-simd-lstm.wasm.js, tesseract-core-lstm.wasm.js   tesseract.js-core   Apache License 2.0
  eng.traineddata.gz                                 @tesseract.js-data/eng 1.0.0 (4.0.0_best_int), made from Tesseract's own
                                                     trained data; the npm package says MIT, the source repositories Apache License 2.0
The Apache License text is in LICENSE.txt. Both licences allow use inside a company's app, free of charge.
When a file here changes, raise STORE in shared/pages/treetag.js, so phones fetch the new one.
