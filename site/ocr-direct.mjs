// Adapter for the pinned PaddleOCR worker. Inputs are already isolated text rows.
export async function recognizeRegions(pipeline, sources) {
  const { cv, recModel, sourceToMat } = pipeline;
  if (!cv || !recModel) throw new Error('OCR worker is not initialized.');
  const images = [];
  try {
    for (const source of sources) images.push(await sourceToMat(cv, source));
    const started = performance.now();
    const results = await recModel.predict(cv, images.map(image => image.mat));
    if (results.length !== images.length) throw new Error('Invalid recognition result count.');
    const recMs = performance.now() - started;
    return results.map(({ text, score }, i) => {
      const { width, height } = images[i];
      return {
        items: text ? [{ text, score, poly: [[0,0],[width,0],[width,height],[0,height]] }] : [],
        metrics: { detMs: 0, recMs, totalMs: recMs, detectedBoxes: 0, recognizedCount: text ? 1 : 0 },
        runtime: { detProvider: '', recProvider: recModel.provider, directRecognition: true },
      };
    });
  } finally {
    for (const image of images) image.dispose();
  }
}
