import styles from "./sparkline.module.css";

const WIDTH = 120;
const HEIGHT = 28;
const PAD = 3;

/**
 * A word-sized trend line. Purely decorative (aria-hidden): whoever renders
 * it must state the value in text next to it. Points past `limit` are
 * marked with a dot as well as a color change. Plain SVG, so it is in the
 * server's HTML and needs no chart library.
 */
export function Sparkline({ values, limit }: { values: number[]; limit?: number | null }) {
  if (values.length < 2) return null;
  const max = Math.max(...values, limit ?? -Infinity);
  const min = Math.min(...values, 0);
  const x = (i: number) => PAD + (i / (values.length - 1)) * (WIDTH - 2 * PAD);
  const y = (v: number) => HEIGHT - PAD - ((v - min) / (max - min || 1)) * (HEIGHT - 2 * PAD);
  const peak = values.indexOf(Math.max(...values));
  const isOver = limit != null && values[peak]! > limit;

  return (
    <svg aria-hidden="true" className={styles.sparkline} width={WIDTH} height={HEIGHT} viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
      <polyline className={styles.line} points={values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")} />
      {isOver && <circle className={styles.peak} cx={x(peak)} cy={y(values[peak]!)} r={3} />}
    </svg>
  );
}
