/** Reduce la imagen en el navegador para guardarla liviana (JPEG, máximo unos 700 KB). */
export async function reducir(f: File, medidas: [number, number][] = [[1600, 0.8], [1400, 0.65], [1100, 0.55]]) {
  const img = await createImageBitmap(f);
  for (const [lado, calidad] of medidas) {
    const k = Math.min(1, lado / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
    const d = c.toDataURL('image/jpeg', calidad);
    if (d.length <= 700_000) return d;
  }
  throw new Error('La imagen es muy pesada. Prueba con una más sencilla.');
}
