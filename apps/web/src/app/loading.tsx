import styles from "./loading.module.css";

export default function Loading() {
  return (
    <div role="status" className={styles.wait}>
      <p>Loading…</p>
      <p className={styles.slow}>
        The demo&apos;s server goes to sleep when nobody is visiting. It is waking up now, which can take about a minute. This page will open by itself.
      </p>
    </div>
  );
}
