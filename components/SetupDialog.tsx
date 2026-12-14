"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { X, Trophy, Play, History } from "lucide-react";
import { cutLinesSvg, gridFor, makeShapes } from "@/lib/shape";
import { PIECE_OPTIONS } from "@/lib/source";
import { deleteGame, formatTime, getBest, loadGame } from "@/lib/storage";

export type SetupTarget = { key: string; src: string; width: number; height: number; title: string; credit?: string };

const LAST_N = "jumboq:lastN";

export default function SetupDialog({ target, onClose }: { target: SetupTarget; onClose: () => void }) {
  const router = useRouter();
  const aspect = target.width / target.height;
  const saved = useMemo(() => {
    const g = loadGame(target.key);
    return g && g.placed < g.total && g.moves > 0 ? g : null;
  }, [target.key]);
  const best = useMemo(() => getBest(), []);
  const options = useMemo(
    () =>
      PIECE_OPTIONS.map((t) => {
        const g = gridFor(t, aspect);
        return { t, ...g, count: g.cols * g.rows };
      }),
    [aspect],
  );
  const [idx, setIdx] = useState(() => {
    const i = PIECE_OPTIONS.indexOf(Number(localStorage.getItem(LAST_N)) || 100);
    return i >= 0 ? i : 4;
  });
  const sel = options[idx];
  const rec = best[`${target.key}|${sel.count}`];
  const startRef = useRef<HTMLButtonElement>(null);

  const W = 1000;
  const H = W / aspect;
  const cuts = useMemo(() => {
    const grid = { cols: sel.cols, rows: sel.rows };
    return cutLinesSvg(makeShapes(grid, 20261214), grid, W, H);
  }, [sel.cols, sel.rows, H]);

  useEffect(() => {
    startRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const start = () => {
    localStorage.setItem(LAST_N, String(sel.t));
    deleteGame(target.key);
    router.push(`/play?img=${encodeURIComponent(target.key)}&n=${sel.t}`);
  };
  const resume = () => router.push(`/play?img=${encodeURIComponent(target.key)}&n=${saved!.target}`);

  return (
    <div role="dialog" aria-modal="true" aria-label={target.title} className="fixed inset-0 z-50 overflow-y-auto text-white animate-fade">
      {/* fon: rasmning xira nusxasi */}
      <div className="fixed inset-0 bg-[#0d0d0f]" onClick={onClose}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={target.src} alt="" className="h-full w-full scale-125 object-cover opacity-55 blur-[70px] saturate-150" />
        <div className="absolute inset-0 bg-black/35" />
      </div>

      <button
        onClick={onClose}
        className="fixed top-4 right-4 z-10 grid h-11 w-11 place-items-center rounded-full bg-white/12 backdrop-blur-md transition-colors hover:bg-white/22"
        aria-label="Yopish"
      >
        <X size={20} />
      </button>

      <div className="pointer-events-none relative flex min-h-full flex-col items-center justify-center gap-8 px-4 py-16 lg:flex-row lg:gap-14 lg:px-12">
        <div className="pointer-events-auto relative w-full max-w-[820px] animate-sheet lg:flex-1" style={{ aspectRatio: `${aspect}` }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={target.src}
            alt=""
            className="absolute inset-0 h-full w-full rounded-[24px] object-cover shadow-[0_40px_80px_-30px_rgba(0,0,0,0.8)]"
          />
          <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 h-full w-full overflow-hidden rounded-[24px]" aria-hidden>
            <path d={cuts} fill="none" stroke="rgba(0,0,0,0.3)" strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
            <path d={cuts} fill="none" stroke="rgba(255,255,255,0.9)" strokeWidth={1.1} vectorEffect="non-scaling-stroke" />
          </svg>
        </div>

        <div className="pointer-events-auto w-full max-w-[820px] animate-sheet lg:w-[340px] lg:max-w-none">
          <h2 className="font-display text-[28px] leading-tight font-semibold tracking-[-0.02em] sm:text-[34px]">{target.title}</h2>
          {target.credit && <p className="mt-2 text-white/60">Surat: {target.credit}</p>}

          <div className="mt-8 rounded-[24px] bg-white/10 p-5 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12)] backdrop-blur-xl">
            <label htmlFor="pieces" className="flex items-baseline justify-between text-sm text-white/65">
              <span>Bo&apos;laklar soni</span>
              <span className="tabular-nums">
                {sel.cols} × {sel.rows}
              </span>
            </label>
            <div className="mt-2 font-display text-[64px] leading-none font-semibold tracking-[-0.04em] tabular-nums">{sel.count}</div>
            <input
              id="pieces"
              type="range"
              min={0}
              max={options.length - 1}
              step={1}
              value={idx}
              onChange={(e) => setIdx(Number(e.target.value))}
              className="range mt-5"
              aria-valuetext={`${sel.count} bo'lak`}
            />
            <div className="mt-1 flex justify-between text-xs text-white/50 tabular-nums">
              {options.map((o, i) => (
                <button
                  key={o.t}
                  onClick={() => setIdx(i)}
                  tabIndex={-1}
                  className={`relative w-7 text-center transition-colors ${i === idx ? "font-semibold text-white" : "hover:text-white"}`}
                >
                  {o.count}
                  {best[`${target.key}|${o.count}`] && (
                    <span className="absolute -top-1.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-[#5be3a9]" />
                  )}
                </button>
              ))}
            </div>
            <p className="mt-5 flex min-h-5 items-center gap-1.5 text-sm text-white/65">
              {rec ? (
                <>
                  <Trophy size={14} className="text-[#5be3a9]" /> Rekordingiz {formatTime(rec.time)}, {rec.moves} harakat
                </>
              ) : (
                difficulty(sel.count)
              )}
            </p>
          </div>

          <div className="mt-4 flex flex-col gap-2.5">
            <button ref={startRef} className="pill h-14 w-full bg-white text-[16px] text-ink hover:bg-white/90" onClick={start}>
              <Play size={17} fill="currentColor" />
              {saved ? `Yangidan, ${sel.count} bo'lak` : "Boshlash"}
            </button>
            {saved && (
              <button className="pill pill-glass h-14 w-full justify-between px-6" onClick={resume}>
                <span className="flex items-center gap-2">
                  <History size={17} /> Davom ettirish
                </span>
                <span className="text-sm font-normal text-white/70 tabular-nums">
                  {Math.round((saved.placed / saved.total) * 100)}%, {saved.total} bo&apos;lak
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function difficulty(n: number) {
  if (n <= 30) return "Oson, 10 daqiqacha.";
  if (n <= 80) return "O'rtacha, yarim soatcha.";
  if (n <= 160) return "Qiyin, bir-ikki soat.";
  return "Juda qiyin, bir necha kechaga yetadi.";
}
