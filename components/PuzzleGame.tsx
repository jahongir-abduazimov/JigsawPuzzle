"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { use, useCallback, useEffect, useRef, useState } from "react";
import { browser } from "react-dom";
import {
  ArrowLeft, Eye, Frame, Shuffle, ImageIcon, ZoomIn, ZoomOut, Scan,
  Volume2, VolumeX, Maximize, Minimize, Palette, RotateCcw, X,
} from "lucide-react";
import { PuzzleEngine } from "@/lib/engine";
import { sounds } from "@/lib/sound";
import { deleteGame, formatTime, getBest, loadGame, recordResult, saveGame, type GameUi } from "@/lib/storage";
import { loadImage, resolveSource, type ImageSource } from "@/lib/source";
import Confetti from "./Confetti";

const BACKGROUNDS = [
  { name: "Yashil movut", swatch: "#2c5747", css: "radial-gradient(130% 100% at 50% 30%, #316150 0%, #24483b 100%)", light: false },
  { name: "Grafit", swatch: "#2e3231", css: "radial-gradient(130% 100% at 50% 30%, #363b39 0%, #222624 100%)", light: false },
  { name: "Ko'k movut", swatch: "#28495c", css: "radial-gradient(130% 100% at 50% 30%, #2d5267 0%, #1f3a4a 100%)", light: false },
  { name: "Yong'oq", swatch: "#5a4535", css: "radial-gradient(130% 100% at 50% 30%, #634c3b 0%, #46352a 100%)", light: false },
  { name: "Och kulrang", swatch: "#d6d9d4", css: "radial-gradient(130% 100% at 50% 30%, #e1e3df 0%, #cdd1cb 100%)", light: true },
];

type Prefs = { bg: number; sound: boolean };
const PREFS_KEY = "jumboq:prefs";
function readPrefs(): Prefs {
  try {
    return { bg: 0, sound: true, ...JSON.parse(localStorage.getItem(PREFS_KEY) || "{}") };
  } catch {
    return { bg: 0, sound: true };
  }
}

export default function PuzzleGame() {
  use(browser("O'yin holati localStorage va canvas'dan o'qiladi."));
  const params = useSearchParams();
  const router = useRouter();
  const key = params.get("img") ?? "b:1";
  const nParam = Number(params.get("n")) || 0;

  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<PuzzleEngine | null>(null);
  const elapsedRef = useRef(0);
  const doneRef = useRef(false);
  const startedRef = useRef(false); // taymer birinchi harakatdan boshlanadi
  const [started, setStarted] = useState(false);

  const [source, setSource] = useState<ImageSource | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState({ placed: 0, total: 0 });
  const [moves, setMoves] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [ghost, setGhost] = useState(false);
  const [edges, setEdges] = useState(false);
  const [preview, setPreview] = useState(false);
  const [prefs, setPrefs] = useState<Prefs>(readPrefs);
  const [full, setFull] = useState(false);
  const [win, setWin] = useState<{ time: number; moves: number; best: boolean; prevBest?: number } | null>(null);
  const [gameId, setGameId] = useState(0);
  const [palette, setPalette] = useState(false);
  const [confetti, setConfetti] = useState<string[]>([]);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const uiRef = useRef<Omit<GameUi, "view">>({ ghost: false, edges: false, preview: false });

  const prefsRef = useRef(prefs);
  useEffect(() => {
    prefsRef.current = prefs;
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  }, [prefs]);

  const persist = useCallback(() => {
    const e = engineRef.current;
    // hali birorta bo'lak surilmagan o'yin saqlanmaydi
    if (!e || doneRef.current || !startedRef.current) return;
    saveGame({ ...e.snapshot(elapsedRef.current), ui: { ...uiRef.current, view: e.getView() } });
  }, []);

  // Rasm va dvigatelni ishga tushirish
  useEffect(() => {
    let cancelled = false;
    let src: ImageSource | null = null;
    doneRef.current = false;
    (async () => {
      src = await resolveSource(key);
      if (!src) {
        setError("Rasm topilmadi. U o'chirilgan bo'lishi mumkin.");
        return;
      }
      const img = await loadImage(src.src).catch(() => null);
      if (cancelled) return;
      if (!img) {
        setError("Rasmni yuklab bo'lmadi.");
        return;
      }
      setSource(src);
      imgRef.current = img;
      let saved = loadGame(key);
      if (gameId > 0 || (saved && nParam && saved.target !== nParam)) {
        saved = null;
      }
      if (saved && saved.placed === saved.total) saved = null;
      const target = saved?.target ?? (nParam || 100);
      elapsedRef.current = saved?.elapsed ?? 0;
      startedRef.current = !!saved && (saved.moves > 0 || saved.elapsed > 0);
      setStarted(startedRef.current);
      setElapsed(elapsedRef.current);
      setMoves(saved?.moves ?? 0);
      const engine = new PuzzleEngine(canvasRef.current!, img, img.naturalWidth, img.naturalHeight, key, target, saved, {
        onProgress: (placed, total) => setProgress({ placed, total }),
        onMove: (m) => setMoves(m),
        onStartMove: () => {
          if (!startedRef.current) {
            startedRef.current = true;
            setStarted(true);
          }
        },
        onSnap: (kind) => {
          if (prefsRef.current.sound) (kind === "lock" ? sounds.lock : sounds.join)();
        },
        onChange: () => persist(),
        onComplete: () => {
          doneRef.current = true;
          const time = elapsedRef.current;
          const prev = getBest()[`${key}|${engine.n}`]?.time;
          const best = recordResult(key, engine.n, time, engine.moves);
          deleteGame(key);
          setGhost(false);
          setEdges(false);
          setTimeout(() => {
            if (prefsRef.current.sound) sounds.win();
            setConfetti(imageColors(imgRef.current));
            setWin({ time, moves: engine.moves, best, prevBest: prev });
          }, 350);
        },
      });
      engineRef.current = engine;
      // sozlamalar: yangi o'yinda boshlang'ich holat, davom ettirilganda avvalgidek
      const ui = saved?.ui;
      const g0 = ui?.ghost ?? false, e0 = ui?.edges ?? false, p0 = ui?.preview ?? false;
      uiRef.current = { ghost: g0, edges: e0, preview: p0 };
      setGhost(g0);
      setEdges(e0);
      setPreview(p0);
      setPalette(false);
      setWin(null);
      engine.setGhost(g0);
      engine.setEdgesOnly(e0);
      if (ui?.view) engine.setView(ui.view);
      if (process.env.NODE_ENV === "development") (window as unknown as { __jumboq: PuzzleEngine }).__jumboq = engine;
      if (!saved) persist();
    })();
    return () => {
      cancelled = true;
      persist();
      engineRef.current?.destroy();
      engineRef.current = null;
      src?.revoke?.();
      // jumboqdan chiqqanda to'liq ekran har doim yopiladi
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, [key, nParam, gameId, persist]);

  // Taymer
  useEffect(() => {
    let last = performance.now();
    let sinceSave = 0;
    const id = setInterval(() => {
      const now = performance.now();
      const dt = now - last;
      last = now;
      if (document.hidden || doneRef.current || !startedRef.current || !engineRef.current) return;
      elapsedRef.current += dt;
      sinceSave += dt;
      setElapsed(elapsedRef.current);
      if (sinceSave > 5000) {
        sinceSave = 0;
        persist();
      }
    }, 250);
    const onHide = () => persist();
    window.addEventListener("pagehide", onHide);
    return () => {
      clearInterval(id);
      window.removeEventListener("pagehide", onHide);
    };
  }, [persist]);

  useEffect(() => {
    engineRef.current?.setGhost(ghost);
    uiRef.current = { ...uiRef.current, ghost };
    persist();
  }, [ghost, persist]);
  useEffect(() => {
    engineRef.current?.setEdgesOnly(edges);
    uiRef.current = { ...uiRef.current, edges };
    persist();
  }, [edges, persist]);
  useEffect(() => {
    uiRef.current = { ...uiRef.current, preview };
    persist();
  }, [preview, persist]);

  useEffect(() => {
    const onFs = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(() => {});
  };

  // Klaviatura
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "g") setGhost((v) => !v);
      else if (k === "e") setEdges((v) => !v);
      else if (k === "p") setPreview((v) => !v);
      else if (k === "s") engineRef.current?.rescatter();
      else if (k === "f") engineRef.current?.fit();
      else if (k === "+" || k === "=") engineRef.current?.zoomBy(1.25);
      else if (k === "-") engineRef.current?.zoomBy(0.8);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const restart = () => {
    deleteGame(key);
    setWin(null);
    setGameId((g) => g + 1);
  };

  const bg = BACKGROUNDS[prefs.bg % BACKGROUNDS.length];
  const pct = progress.total ? (progress.placed / progress.total) * 100 : 0;
  const hint = bg.light ? "bg-ink/80 text-white" : "bg-white/90 text-ink";

  if (error) {
    return (
      <div className="grid min-h-dvh place-items-center p-6">
        <div className="max-w-sm">
          <p className="mb-5 text-lg">{error}</p>
          <Link href="/" className="pill pill-ink">
            Rasmlar ro&apos;yxatiga qaytish
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 overflow-hidden select-none" style={{ background: bg.css }}>
      <div ref={wrapRef} className="absolute inset-0">
        <canvas ref={canvasRef} className="block touch-none" />
      </div>

      {/* yuqoridagi ingichka taraqqiyot chizig'i */}
      <div className="absolute inset-x-0 top-0 h-[3px] bg-black/15" aria-hidden>
        <div className="h-full bg-white/85 transition-[width] duration-500" style={{ width: `${pct}%` }} />
      </div>

      {!source && (
        <div className="absolute inset-0 grid place-items-center">
          <div className={`rounded-full px-5 py-2.5 text-sm ${hint}`}>Rasm bo&apos;laklarga kesilmoqda…</div>
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-start justify-between gap-2 p-3 pt-4">
        <div className="bar pointer-events-auto flex h-[52px] items-center rounded-full pr-5 pl-1.5 text-white">
          <Link href="/" className="tool" aria-label="Rasmlar ro'yxatiga qaytish">
            <ArrowLeft size={19} />
          </Link>
          <div className="ml-1.5 max-w-[34vw] truncate font-display text-[14px] font-semibold">{source?.title ?? ""}</div>
          <div className="ml-4 flex items-center gap-4 text-sm text-white/70 tabular-nums">
            <span title="Joyiga qo'yilgan bo'laklar">
              <span className="text-white">{progress.placed}</span>/{progress.total}
            </span>
            <span
              className={`hidden sm:inline ${started ? "" : "text-white/40"}`}
              title={started ? "Vaqt" : "Taymer birinchi harakatdan boshlanadi"}
            >
              {formatTime(elapsed)}
            </span>
            <span className="hidden md:inline" title="Harakatlar">
              {moves} harakat
            </span>
          </div>
        </div>

        <div className="bar pointer-events-auto relative flex h-[52px] items-center gap-0.5 rounded-full px-1.5">
          <ToolBtn on={ghost} onClick={() => setGhost((v) => !v)} label="Doskada xira rasm (G)">
            <Eye size={19} />
          </ToolBtn>
          <ToolBtn on={edges} onClick={() => setEdges((v) => !v)} label="Faqat chekka bo'laklar (E)">
            <Frame size={19} />
          </ToolBtn>
          <ToolBtn on={preview} onClick={() => setPreview((v) => !v)} label="Asl rasmni ko'rsatish (P)">
            <ImageIcon size={19} />
          </ToolBtn>
          <ToolBtn onClick={() => engineRef.current?.rescatter()} label="Bo'laklarni qayta tarqatish (S)">
            <Shuffle size={19} />
          </ToolBtn>
          <span className="mx-1 hidden h-5 w-px bg-white/12 sm:block" />
          <span className="hidden sm:contents">
            <ToolBtn onClick={() => engineRef.current?.zoomBy(0.8)} label="Kichraytirish (−)">
              <ZoomOut size={19} />
            </ToolBtn>
            <ToolBtn onClick={() => engineRef.current?.fit()} label="Ekranga moslash (F)">
              <Scan size={19} />
            </ToolBtn>
            <ToolBtn onClick={() => engineRef.current?.zoomBy(1.25)} label="Kattalashtirish (+)">
              <ZoomIn size={19} />
            </ToolBtn>
          </span>
          <span className="mx-1 h-5 w-px bg-white/12" />
          <ToolBtn on={palette} onClick={() => setPalette((v) => !v)} label="Stol rangi">
            <Palette size={19} />
          </ToolBtn>
          <ToolBtn onClick={() => setPrefs((p) => ({ ...p, sound: !p.sound }))} label={prefs.sound ? "Ovozni o'chirish" : "Ovozni yoqish"}>
            {prefs.sound ? <Volume2 size={19} /> : <VolumeX size={19} />}
          </ToolBtn>
          <ToolBtn
            onClick={() => {
              if (!startedRef.current || confirm("Joriy o'yin o'chiriladi va bo'laklar qaytadan aralashtiriladi.")) restart();
            }}
            label="Qaytadan boshlash"
          >
            <RotateCcw size={19} />
          </ToolBtn>
          <span className="hidden sm:contents">
            <ToolBtn onClick={toggleFull} label={full ? "To'liq ekrandan chiqish" : "To'liq ekran"}>
              {full ? <Minimize size={19} /> : <Maximize size={19} />}
            </ToolBtn>
          </span>

          {palette && (
            <div className="bar absolute top-full right-0 mt-2 flex gap-2 rounded-full p-2 animate-fade">
              {BACKGROUNDS.map((b, i) => (
                <button
                  key={b.name}
                  onClick={() => {
                    setPrefs((p) => ({ ...p, bg: i }));
                    setPalette(false);
                  }}
                  title={b.name}
                  aria-label={b.name}
                  aria-pressed={prefs.bg % BACKGROUNDS.length === i}
                  className="h-8 w-8 rounded-full border border-white/25 aria-pressed:ring-2 aria-pressed:ring-white aria-pressed:ring-offset-2 aria-pressed:ring-offset-[#18211e]"
                  style={{ background: b.swatch }}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {preview && source && (
        <div className="absolute right-3 bottom-3 w-[min(360px,46vw)] animate-fade">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={source.src} alt="Asl rasm" className="w-full rounded-[20px] shadow-[0_20px_50px_-10px_rgba(0,0,0,0.6)] ring-1 ring-white/20" />
          <button
            onClick={() => setPreview(false)}
            className="absolute -top-3 -right-3 grid h-8 w-8 place-items-center rounded-full bg-white text-ink shadow"
            aria-label="Asl rasmni yopish"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {source && !win && (!started || edges) && (
        <div className={`pointer-events-none absolute bottom-5 left-1/2 -translate-x-1/2 w-max max-w-[calc(100%-24px)] rounded-full px-5 py-2.5 text-center text-sm shadow-lg ${hint}`}>
          {edges ? "Faqat chekka bo'laklar ko'rinmoqda" : "Istalgan bo'lakni suring, taymer shunda boshlanadi"}
        </div>
      )}

      {win && (
        <>
          <Confetti colors={confetti} />
          <div className="absolute inset-0 z-40 flex items-end justify-center bg-black/30 p-3 animate-fade sm:items-center sm:p-6">
            <div className="w-full max-w-[420px] rounded-[30px] bg-sheet p-7 text-ink shadow-[0_40px_80px_-20px_rgba(0,0,0,0.5)] animate-sheet sm:p-8">
              <h2 className="font-display text-[30px] leading-tight font-semibold tracking-[-0.03em]">Jumboq yig&apos;ildi</h2>
              <p className="mt-1 text-mute">{source?.title}</p>
              <dl className="mt-6 grid grid-cols-3 gap-2">
                <Stat label="Vaqt" value={formatTime(win.time)} />
                <Stat label="Harakat" value={String(win.moves)} />
                <Stat label="Bo'lak" value={String(progress.total)} />
              </dl>
              <p className="mt-4 text-sm text-mute">
                {win.best
                  ? win.prevBest
                    ? `Yangi rekord. Oldingisi ${formatTime(win.prevBest)} edi.`
                    : "Bu rasm uchun birinchi natija saqlandi."
                  : win.prevBest
                    ? `Rekordingiz ${formatTime(win.prevBest)}.`
                    : ""}
              </p>
              <div className="mt-6 flex flex-col gap-2">
                <button className="pill pill-ink h-14 text-[16px]" onClick={() => router.push("/")}>
                  Boshqa rasm tanlash
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button className="pill pill-white" onClick={restart}>
                    Qayta o&apos;ynash
                  </button>
                  <button className="pill pill-white" onClick={() => setWin(null)}>
                    Rasmni ko&apos;rish
                  </button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function ToolBtn({ on, onClick, label, children }: { on?: boolean; onClick: () => void; label: string; children: React.ReactNode }) {
  return (
    <button className="tool" onClick={onClick} title={label} aria-label={label} aria-pressed={on === undefined ? undefined : on}>
      {children}
    </button>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[18px] bg-black/[0.04] px-3.5 py-3">
      <dt className="text-xs text-mute">{label}</dt>
      <dd className="mt-1 font-display text-xl font-semibold tracking-tight tabular-nums">{value}</dd>
    </div>
  );
}

/** Konfetti ranglarini rasmning o'zidan olamiz */
function imageColors(img: HTMLImageElement | null): string[] {
  if (!img) return [];
  try {
    const c = document.createElement("canvas");
    c.width = 4;
    c.height = 3;
    const x = c.getContext("2d")!;
    x.drawImage(img, 0, 0, 4, 3);
    const d = x.getImageData(0, 0, 4, 3).data;
    const out: string[] = [];
    for (let i = 0; i < d.length; i += 4) out.push(`rgb(${d[i]},${d[i + 1]},${d[i + 2]})`);
    return [...out, "#ffffff", "#ffffff"];
  } catch {
    return [];
  }
}
