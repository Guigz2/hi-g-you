export type TreemapRect = { x: number; y: number; w: number; h: number };

/**
 * Treemap « squarified » (Bruls et al.) : découpe un rectangle w×h en cases
 * proportionnelles aux valeurs, les plus carrées possible.
 * Les valeurs doivent être triées de la plus grande à la plus petite.
 */
export function squarify(values: number[], width: number, height: number): TreemapRect[] {
  const total = values.reduce((s, v) => s + v, 0);
  if (total <= 0 || width <= 0 || height <= 0) return values.map(() => ({ x: 0, y: 0, w: 0, h: 0 }));
  const areas = values.map((v) => (v / total) * width * height);
  const rects: TreemapRect[] = [];
  let x = 0;
  let y = 0;
  let w = width;
  let h = height;

  const worst = (row: number[], side: number) => {
    const s = row.reduce((a, b) => a + b, 0);
    return Math.max(...row.map((r) => Math.max((side * side * r) / (s * s), (s * s) / (side * side * r))));
  };
  const layout = (row: number[]) => {
    const s = row.reduce((a, b) => a + b, 0);
    if (w >= h) {
      const cw = s / h;
      let yy = y;
      for (const r of row) {
        rects.push({ x, y: yy, w: cw, h: r / cw });
        yy += r / cw;
      }
      x += cw;
      w -= cw;
    } else {
      const rh = s / w;
      let xx = x;
      for (const r of row) {
        rects.push({ x: xx, y, w: r / rh, h: rh });
        xx += r / rh;
      }
      y += rh;
      h -= rh;
    }
  };

  let row: number[] = [];
  const queue = areas.filter((a) => a > 0);
  while (queue.length) {
    const side = Math.min(w, h);
    const next = queue[0];
    if (row.length === 0 || worst([...row, next], side) <= worst(row, side)) {
      row.push(next);
      queue.shift();
    } else {
      layout(row);
      row = [];
    }
  }
  if (row.length) layout(row);
  // Les valeurs nulles reçoivent une case vide, pour garder l'alignement des index.
  let i = 0;
  return areas.map((a) => (a > 0 ? rects[i++] : { x: 0, y: 0, w: 0, h: 0 }));
}
