/* X 用とインスタ用で共通。日付と年齢の計算はアプリ（DogAge.swift）と同じ。外との通信、記録、Cookie はしない。 */
{
const DAY = 864e5, day = s => Date.parse(s + "T00:00:00Z") / DAY;
const born = { コタ: "2022-12-03", 虎徹: "2023-11-18" };
const shots = [                                   // 新しい日から、さかのぼる。空も昼→朝→夜→夕と逆に流れる
  { date: "2026-05-09", who: "コタ", sky: "day" },
  { date: "2026-05-05", who: "虎徹", sky: "morning" },
  { date: "2026-01-07", who: "コタ", sky: "night" },
  { date: "2025-12-31", who: "虎徹", sky: "evening" },
  { date: "2025-03-23", who: "コタ", sky: "day" }
].map(s => ({ ...s, n: day(s.date) }));
const months = (who, n) => { const d = new Date(n * DAY), b = new Date(born[who] + "T00:00:00Z"); return (d.getUTCFullYear() - b.getUTCFullYear()) * 12 + d.getUTCMonth() - b.getUTCMonth() - (d.getUTCDate() < b.getUTCDate()); };
const human = m => Math.round(m < 12 ? m * 15 / 12 : m < 24 ? 15 + (m - 12) * 9 / 12 : 24 + (m - 24) * 4 / 12);
const ageText = m => `${m / 12 | 0}歳${m % 12}か月`;
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const still = matchMedia("(prefers-reduced-motion: reduce)").matches, ig = document.body.classList.contains("ig");
const stage = $(".stage"), cards = $$(".shot"), get = $(".get");

/* 数字と文字を、いまの写真に合わせる */
let now = -1, shown = 0, run = 0;
function set(i) {
  if (i === now) return;
  const first = now < 0, s = shots[i], m = months(s.who, s.n), goal = human(m);
  now = i;
  $(".who").textContent = `${s.who}、${ageText(m)}。人間なら約${goal}歳`;
  document.body.dataset.sky = s.sky;
  $$(".seg i").forEach((e, k) => e.classList.toggle("on", k <= i));
  $(".hint").hidden = i > 0;
  cancelAnimationFrame(run);
  const write = v => { shown = v; const e = $(".num b"); if (e) e.textContent = v; };
  if (first || still) return write(goal);
  const from = shown, t0 = performance.now(), T = 90 * Math.abs(goal - from) + 60;
  (function step(t) { const q = Math.min(1, Math.max(0, (t - t0) / T)); write(Math.round(from + (goal - from) * q)); if (q < 1) run = requestAnimationFrame(step); })(t0);
}

if (ig) {
  /* インスタ：ストーリーズと同じ。右をタップで前の日へ、左で戻る */
  const go = k => {
    if (k < 0) return;
    if (k >= shots.length) return $(".end").scrollIntoView({ behavior: still ? "auto" : "smooth" });
    cards.forEach((e, j) => e.classList.toggle("on", j === k)); set(k);
    $(".back").hidden = !k;
  };
  $(".next").onclick = () => go(now + 1); $(".back").onclick = () => go(now - 1);
  addEventListener("keydown", e => { if (scrollY > innerHeight / 2) return; if (e.key === "ArrowRight") go(now + 1); if (e.key === "ArrowLeft") go(now - 1); });
  go(0);
} else {
  /* X：タイムラインと同じ。下へ送ると写真だけが進み、数字はその場に残る */
  const sync = () => set(Math.max(0, Math.min(shots.length - 1, Math.round((scrollY - stage.offsetTop) / cards[0].offsetHeight + .12))));
  addEventListener("scroll", sync, { passive: true }); addEventListener("resize", sync); sync();
}
/* 下の App Store の文字が見えたら、浮いている入口は隠す */
if ("IntersectionObserver" in window) new IntersectionObserver(([e]) => get.classList.toggle("off", e.isIntersecting || e.boundingClientRect.top < 0)).observe($(".last a"));
if ("IntersectionObserver" in window) new IntersectionObserver(([e]) => { document.body.dataset.sky = e.isIntersecting ? shots[now].sky : "day"; }, { rootMargin: "0px 0px -45%" }).observe(stage);
}
