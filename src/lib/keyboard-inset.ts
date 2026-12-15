import { useEffect, useState } from "react";

/**
 * 画面の下端のうち、ソフトウェアキーボードに隠れている高さ（px）。
 * スマートフォンではキーボードが出ても画面下端に固定した部品の位置は変わらないので、
 * 下端に置く操作の列はこの分だけ持ち上げる。ブラウザでしか分からない値なので、マウント後に入れる。
 */
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) {
      return;
    }
    const update = () => {
      // 拡大表示中も見える範囲は狭くなるが、キーボードではないので持ち上げない。
      const hidden = window.innerHeight - viewport.height - viewport.offsetTop;
      setInset(viewport.scale > 1.01 ? 0 : Math.max(0, Math.round(hidden)));
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, []);
  return inset;
}
