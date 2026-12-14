"use client";

import Image from "next/image";
import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { browser } from "react-dom";
import { Plus, Dices, Trash2, Check, Upload, Play, X } from "lucide-react";
import { BUILTIN_IMAGES } from "@/lib/images";
import { builtinTitle } from "@/lib/source";
import { cutLinesSvg, makeShapes } from "@/lib/shape";
import {
  addUploadFromFile, formatTime, listGames, listUploads, removeUpload, deleteGame, solvedMap,
  type SavedGame, type Upload as UploadT,
} from "@/lib/storage";
import SetupDialog, { type SetupTarget } from "./SetupDialog";

type Tab = "collection" | "mine";
type Filter = "all" | "todo" | "done";
type UploadView = UploadT & { url: string };

// "Kun jumbog'i" uchun eng manzarali suratlar
// bento setkada katta ko'rsatiladiganlar
const BIG_IDS = new Set([6, 21, 35, 44, 56, 64, 74, 83]);
const HERO_IDS = [4, 6, 10, 21, 25, 29, 31, 35, 43, 44, 48, 51, 52, 56, 57, 64, 65, 72, 73, 74, 78, 79, 83, 84];

export default function Home() {
  use(browser("Saqlangan o'yinlar va yuklangan rasmlar brauzerda saqlanadi."));

  const [tab, setTab] = useState<Tab>("collection");
  const [filter, setFilter] = useState<Filter>("all");
  const [target, setTarget] = useState<SetupTarget | null>(null);
  const [uploads, setUploads] = useState<UploadView[]>([]);
  const [games, setGames] = useState<SavedGame[]>(() => listGames().filter((g) => g.placed < g.total && g.moves > 0));
  const [solved, setSolved] = useState(() => solvedMap());
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let urls: string[] = [];
    listUploads().then((l) => {
      const v = l.map((u) => ({ ...u, url: URL.createObjectURL(u.blob) }));
      urls = v.map((x) => x.url);
      setUploads(v);
    });
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  // Next.js sahifadan chiqqanda uni yopmay, yashirib qo'yadi; qaytganda effektlar qayta ishlaydi.
  // Shuning uchun ro'yxatlarni har safar sahifa ko'ringanda yangidan o'qiymiz.
  useEffect(() => {
    const refresh = () => {
      setTarget(null); // o'yindan qaytganda sozlash oynasi yopiq bo'lsin
      setDragOver(false);
      setGames(listGames().filter((g) => g.placed < g.total && g.moves > 0));
      setSolved(solvedMap());
    };
    const raf = requestAnimationFrame(refresh);
    window.addEventListener("pageshow", refresh);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pageshow", refresh);
    };
  }, []);

  const builtinTarget = (id: number): SetupTarget => {
    const im = BUILTIN_IMAGES.find((x) => x.id === id)!;
    return { key: `b:${id}`, src: im.src, width: im.width, height: im.height, title: builtinTitle(id), credit: im.author };
  };
  const uploadTarget = (u: UploadView): SetupTarget => ({
    key: `u:${u.id}`, src: u.url, width: u.width, height: u.height, title: u.name,
  });

  const handleFiles = useCallback(async (files: FileList | File[] | null) => {
    const file = files && Array.from(files).find((f) => f.type.startsWith("image/"));
    if (!file) return;
    setBusy(true);
    try {
      const up = await addUploadFromFile(file);
      const v = { ...up, url: URL.createObjectURL(up.blob) };
      setUploads((l) => [v, ...l]);
      setTab("mine");
      setTarget({ key: `u:${v.id}`, src: v.url, width: v.width, height: v.height, title: v.name });
    } catch {
      alert("Bu faylni rasm sifatida ochib bo'lmadi. JPG, PNG yoki WEBP faylni tanlang.");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    let depth = 0;
    const enter = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes("Files")) return;
      depth++;
      setDragOver(true);
    };
    const leave = () => {
      depth = Math.max(0, depth - 1);
      if (!depth) setDragOver(false);
    };
    const over = (e: DragEvent) => e.preventDefault();
    const drop = (e: DragEvent) => {
      e.preventDefault();
      depth = 0;
      setDragOver(false);
      handleFiles(e.dataTransfer?.files ?? null);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
    };
  }, [handleFiles]);

  const deleteUpload = async (u: UploadView) => {
    if (!confirm(`"${u.name}" rasmi va uning saqlangan o'yini o'chiriladi.`)) return;
    await removeUpload(u.id);
    deleteGame(`u:${u.id}`);
    URL.revokeObjectURL(u.url);
    setUploads((l) => l.filter((x) => x.id !== u.id));
    setGames((g) => g.filter((x) => x.key !== `u:${u.id}`));
  };

  const removeGame = (g: SavedGame) => {
    if (!confirm(`${titleFor(g.key)}: saqlangan taraqqiyot o'chiriladi (${g.total} bo'lakdan ${g.placed} tasi joyida).`)) return;
    deleteGame(g.key);
    setGames((l) => l.filter((x) => x.key !== g.key));
  };

  const list = useMemo(
    () =>
      BUILTIN_IMAGES.filter((im) => {
        const s = solved.has(`b:${im.id}`);
        return filter === "all" || (filter === "done" ? s : !s);
      }),
    [filter, solved],
  );

  const random = () => {
    const pool = BUILTIN_IMAGES.filter((im) => !solved.has(`b:${im.id}`));
    const from = pool.length ? pool : BUILTIN_IMAGES;
    setTarget(builtinTarget(from[Math.floor(Math.random() * from.length)].id));
  };

  const thumbFor = (key: string) =>
    key.startsWith("b:")
      ? BUILTIN_IMAGES.find((x) => `b:${x.id}` === key)?.src
      : uploads.find((u) => `u:${u.id}` === key)?.url;
  const titleFor = (key: string) =>
    key.startsWith("b:") ? builtinTitle(Number(key.slice(2))) : uploads.find((u) => `u:${u.id}` === key)?.name ?? "Mening rasmim";
  const openKey = (key: string) => {
    if (key.startsWith("b:")) setTarget(builtinTarget(Number(key.slice(2))));
    else {
      const u = uploads.find((x) => `u:${x.id}` === key);
      if (u) setTarget(uploadTarget(u));
    }
  };

  // kun jumbog'i: har kuni boshqa rasm
  const [heroId] = useState(() => HERO_IDS[Math.floor(Date.now() / 864e5) % HERO_IDS.length]);
  const today = BUILTIN_IMAGES.find((x) => x.id === heroId) ?? BUILTIN_IMAGES[0];
  const todaySolved = solved.get(`b:${today.id}`);
  const heroCuts = useMemo(() => {
    const grid = { cols: 10, rows: 6 };
    return cutLinesSvg(makeShapes(grid, today.id * 97), grid, 1000, (1000 * today.height) / today.width);
  }, [today]);

  const solvedCount = BUILTIN_IMAGES.filter((im) => solved.has(`b:${im.id}`)).length;
  const visibleGames = games.filter((g) => thumbFor(g.key));

  return (
    <div className="relative min-h-dvh overflow-x-clip">
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = "";
        }}
      />

      {/* sahifa kun rasmining ranglaridan nur oladi */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[900px] overflow-hidden" aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={today.src} alt="" className="h-full w-full scale-110 object-cover opacity-45 blur-[90px] saturate-150" />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-bg/40 to-bg" />
      </div>

      {/* suzuvchi menyu */}
      <nav className="fixed inset-x-0 top-3 z-40 flex justify-center px-3 sm:top-5">
        <div className="floating flex h-14 w-full max-w-[680px] items-center gap-2 rounded-full pr-2 pl-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="" className="h-7 w-7" />
          <span className="mr-auto hidden font-display text-[15px] font-semibold tracking-tight sm:block">jumboq</span>
          <div className="mr-auto flex rounded-full bg-black/[0.05] p-1 sm:mr-0" role="tablist">
            {(
              [
                ["collection", "Kolleksiya"],
                ["mine", "Mening rasmlarim"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                role="tab"
                aria-selected={tab === k}
                onClick={() => {
                  setTab(k);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className={`h-9 rounded-full px-3.5 text-sm font-medium whitespace-nowrap transition-all sm:px-4 ${
                  tab === k ? "bg-white text-ink shadow-[0_1px_4px_rgba(0,0,0,0.12)]" : "text-mute hover:text-ink"
                }`}
              >
                {k === "mine" ? (
                  <>
                    <span className="sm:hidden">Rasmlarim</span>
                    <span className="hidden sm:inline">{label}</span>
                  </>
                ) : (
                  label
                )}
              </button>
            ))}
          </div>
          <button
            className="pill pill-ink h-10 w-10 px-0 sm:w-auto sm:px-4"
            onClick={() => fileRef.current?.click()}
            disabled={busy}
            aria-label="Rasm yuklash"
          >
            <Upload size={17} />
            <span className="hidden sm:inline">{busy ? "Yuklanmoqda…" : "Yuklash"}</span>
          </button>
        </div>
      </nav>

      <div className="relative mx-auto max-w-[1320px] px-3 pt-[88px] sm:px-6 sm:pt-[104px]">
        {tab === "collection" && (
          <>
            {/* Kun jumbog'i */}
            <section className="group relative h-[min(72vh,620px)] min-h-[440px] overflow-hidden rounded-[28px] bg-ink sm:rounded-[36px]">
              <Image src={today.src} alt="" fill priority sizes="100vw" className="object-cover animate-hero" />
              <svg
                viewBox={`0 0 1000 ${(1000 * today.height) / today.width}`}
                preserveAspectRatio="xMidYMid slice"
                className="absolute inset-0 h-full w-full opacity-40 transition-opacity duration-700 group-hover:opacity-70"
                aria-hidden
              >
                <path d={heroCuts} fill="none" stroke="white" strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
              </svg>
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-black/10" />
              <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-6 p-6 sm:p-10">
                <div className="max-w-2xl text-white">
                  <p className="mb-4 text-[15px] text-white/75">
                    Kun jumbog&apos;i, {builtinTitle(today.id)}
                    {todaySolved && <span className="text-white">, yechilgan</span>}
                  </p>
                  <h1 className="font-display text-[40px] leading-[1.02] font-semibold tracking-[-0.03em] sm:text-[64px] lg:text-[80px]">
                    Bugun nimani
                    <br />
                    yig&apos;amiz?
                  </h1>
                  <p className="mt-4 text-[15px] text-white/70">Surat: {today.author}</p>
                </div>
                <div className="flex flex-wrap gap-2.5">
                  <button className="pill bg-white text-ink hover:bg-white/90" onClick={() => setTarget(builtinTarget(today.id))}>
                    <Play size={16} fill="currentColor" /> O&apos;ynash
                  </button>
                  <button className="pill pill-glass" onClick={random}>
                    <Dices size={17} /> Tasodifiy rasm
                  </button>
                </div>
              </div>
            </section>

            {visibleGames.length > 0 && (
              <section className="mt-14">
                <h2 className="mb-5 font-display text-xl font-semibold tracking-tight sm:text-2xl">Davom ettiring</h2>
                <div className="-mx-3 flex snap-x gap-3 overflow-x-auto px-3 pb-3 [scrollbar-width:none] sm:-mx-6 sm:gap-4 sm:px-6">
                  {visibleGames.slice(0, 10).map((g) => {
                    const pct = Math.round((g.placed / g.total) * 100);
                    return (
                      <div key={g.key} className="group relative w-[260px] shrink-0 snap-start sm:w-[300px]">
                      <button
                        onClick={() => openKey(g.key)}
                        className="relative block aspect-[4/3] w-full overflow-hidden rounded-[22px] text-left"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={thumbFor(g.key)} alt="" className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105" />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/0 to-black/0" />
                        <div className="absolute inset-x-0 bottom-0 p-4 text-white">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="truncate font-semibold">{titleFor(g.key)}</span>
                            <span className="text-sm text-white/75 tabular-nums">{formatTime(g.elapsed)}</span>
                          </div>
                          <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-white/25">
                            <div className="h-full rounded-full bg-white" style={{ width: `${Math.max(3, pct)}%` }} />
                          </div>
                          <div className="mt-1.5 text-xs text-white/70 tabular-nums">
                            {g.total} bo&apos;lakdan {g.placed} tasi joyida
                          </div>
                        </div>
                      </button>
                      <button
                        onClick={() => removeGame(g)}
                        className="absolute top-3 right-3 grid h-8 w-8 place-items-center rounded-full bg-black/40 text-white backdrop-blur-md transition-colors hover:bg-black/70"
                        aria-label={`${titleFor(g.key)} o'yinini ro'yxatdan olib tashlash`}
                        title="Ro'yxatdan olib tashlash"
                      >
                        <X size={16} />
                      </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            <section className="mt-14 pb-24">
              <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 className="font-display text-[28px] font-semibold tracking-[-0.02em] sm:text-4xl">Kolleksiya</h2>
                  <p className="mt-1.5 text-mute tabular-nums">100 tadan {solvedCount} tasi yechilgan</p>
                </div>
                <div className="flex rounded-full bg-black/[0.05] p-1 text-sm" role="group" aria-label="Saralash">
                  {(
                    [
                      ["all", "Hammasi"],
                      ["todo", "Yechilmagan"],
                      ["done", "Yechilgan"],
                    ] as const
                  ).map(([k, label]) => (
                    <button
                      key={k}
                      onClick={() => setFilter(k)}
                      aria-pressed={filter === k}
                      className={`h-9 rounded-full px-4 font-medium transition-all ${
                        filter === k ? "bg-white text-ink shadow-[0_1px_4px_rgba(0,0,0,0.12)]" : "text-mute hover:text-ink"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {list.length === 0 ? (
                <p className="rounded-[28px] bg-white/60 px-8 py-16 text-center text-mute">
                  {filter === "done"
                    ? "Yechilgan rasmlar shu yerda to'planadi. Birinchisini boshlash uchun istalgan rasmni tanlang."
                    : "Kolleksiyadagi hamma rasm yechilgan."}
                </p>
              ) : (
                <div className="grid grid-flow-dense grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
                  {list.map((im) => {
                    const s = solved.get(`b:${im.id}`);
                    const big = filter === "all" && BIG_IDS.has(im.id);
                    return (
                      <button
                        key={im.id}
                        onClick={() => setTarget(builtinTarget(im.id))}
                        className={`group relative overflow-hidden rounded-[22px] bg-black/5 text-left ${
                          big ? "col-span-2 row-span-2" : "aspect-[4/3]"
                        }`}
                      >
                        <Image
                          src={im.src}
                          alt={builtinTitle(im.id)}
                          fill
                          sizes={big ? "(max-width: 768px) 100vw, 50vw" : "(max-width: 768px) 50vw, 25vw"}
                          className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/0 to-black/0 opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
                        <span className="absolute top-3 left-3 rounded-full bg-black/35 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-md tabular-nums">
                          №{im.id}
                        </span>
                        {s && (
                          <span className="absolute top-3 right-3 flex items-center gap-1 rounded-full bg-win px-2.5 py-1 text-xs font-semibold text-white tabular-nums">
                            <Check size={13} strokeWidth={3} />
                            {formatTime(s.time)}
                          </span>
                        )}
                        <span className="absolute bottom-3 left-3.5 translate-y-2 text-sm text-white opacity-0 transition-all duration-300 group-hover:translate-y-0 group-hover:opacity-100">
                          {im.author}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}

        {tab === "mine" && (
          <section className="pt-6 pb-24">
            <h1 className="font-display text-[34px] font-semibold tracking-[-0.02em] sm:text-5xl">Mening rasmlarim</h1>
            <p className="mt-3 max-w-lg text-mute">
              O&apos;zingiz yuklagan suratlar. Ular faqat shu brauzerda saqlanadi va kolleksiyaga qo&apos;shilmaydi. Rasmni
              sahifaga sudrab tashlasangiz ham bo&apos;ladi.
            </p>
            <div className="mt-8 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
              <button
                onClick={() => fileRef.current?.click()}
                disabled={busy}
                className="group grid aspect-[4/3] place-items-center rounded-[22px] border-2 border-dashed border-black/12 bg-white/50 text-mute transition-colors hover:border-ink/40 hover:bg-white hover:text-ink"
              >
                <span className="flex flex-col items-center gap-3 text-sm font-medium">
                  <span className="grid h-12 w-12 place-items-center rounded-full bg-ink text-white transition-transform group-hover:scale-110">
                    <Plus size={22} />
                  </span>
                  {busy ? "Yuklanmoqda…" : "Rasm qo'shish"}
                </span>
              </button>
              {uploads.map((u) => {
                const s = solved.get(`u:${u.id}`);
                return (
                  <div key={u.id} className="group relative aspect-[4/3] overflow-hidden rounded-[22px] bg-black/5">
                    <button onClick={() => setTarget(uploadTarget(u))} className="absolute inset-0" aria-label={`${u.name} bilan o'ynash`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={u.url} alt="" className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]" />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/0 to-black/0" />
                      <span className="absolute right-12 bottom-3 left-3.5 truncate text-left text-sm font-medium text-white">{u.name}</span>
                    </button>
                    {s && (
                      <span className="pointer-events-none absolute top-3 left-3 flex items-center gap-1 rounded-full bg-win px-2.5 py-1 text-xs font-semibold text-white tabular-nums">
                        <Check size={13} strokeWidth={3} />
                        {formatTime(s.time)}
                      </span>
                    )}
                    <button
                      onClick={() => deleteUpload(u)}
                      className="absolute top-3 right-3 grid h-9 w-9 place-items-center rounded-full bg-black/35 text-white backdrop-blur-md transition-colors hover:bg-red-600"
                      aria-label={`${u.name} rasmini o'chirish`}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        <footer className="pb-10 text-center text-sm text-mute">
          Kolleksiyadagi suratlar Unsplash mualliflariniki. Taraqqiyot va rekordlar shu brauzerda saqlanadi.
        </footer>
      </div>

      {dragOver && (
        <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-ink/60 backdrop-blur-md animate-fade">
          <div className="text-center text-white">
            <div className="mx-auto mb-5 grid h-20 w-20 place-items-center rounded-full bg-white text-ink">
              <Upload size={30} />
            </div>
            <div className="font-display text-3xl font-semibold">Rasmni qo&apos;yib yuboring</div>
          </div>
        </div>
      )}

      {target && <SetupDialog target={target} onClose={() => setTarget(null)} />}
    </div>
  );
}
