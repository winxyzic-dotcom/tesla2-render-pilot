// TemplateRenderer for Remotion — the SAME renderer the Studio preview
// uses (generated from client/src/components/TemplateRenderer.tsx), adapted
// for headless rendering:
//  - <Img> from Remotion holds frame capture until the photo has loaded, so
//    the image is always on screen before any effect runs (the Studio's
//    image-first rule); overlay effects still trail the image by FX_LEAD
//    frames, matching the Studio preview.
//  - Frame-scale: the design renders at 640×360 and is scaled ×2 to fill
//    the 1280×720 frame (identical wrapper to the Studio preview), so
//    overlay proportions match the demo exactly at any render size.
//  - The DOM preload cache / React-state gating of the preview build is
//    removed: Remotion renders frame-by-frame in a fresh page state.
//  - The no-image fallback here is a PLAIN dark frame with NO text: the
//    Studio preview build labels it as an editing hint, but that hint
//    must never appear in a rendered video (text beats such as
//    HIGHLIGHTER_QUOTE have no image by design and sit on this fallback).
import React from "react";
import { Img } from "remotion";

const CLEAN_STYLE_MODES = [
  "SEPIA_VIGNETTE",
  "LIGHT_BURN",
  "CRISP_CONTRAST",
  "GATE_WEAVE",
  "DUST_MOTES",
  "PARCHMENT_FRAME",
];

/** Per-slot cover framing tuned by the user in the beat editor:
 * object-position percentages + a zoom multiplier. The defaults
 * (50 / 0 / 1) reproduce the historical cover exactly — horizontally
 * centered, anchored to the TOP edge — so untouched slots never move. */
export interface SlotPosition {
  posX: number;
  posY: number;
  scale: number;
}

export const DEFAULT_SLOT_POSITION: SlotPosition = { posX: 50, posY: 0, scale: 1 };

export interface RenderBeat {
  position: number;
  template: string;
  voiceover: string;
  primaryText: string;
  secondaryText: string;
  imageUrls: string[];
  /** Cover framing per image slot, index-aligned with imageUrls. */
  imagePositions: SlotPosition[];
}

const clamp = (val: number, min: number, max: number) =>
  Math.min(Math.max(val, min), max);

function interpolate(
  frame: number,
  [inMin, inMax]: [number, number],
  [outMin, outMax]: [number, number],
  options: {
    extrapolateLeft?: string;
    extrapolateRight?: string;
    easing?: string;
  } = {},
): number {
  if (inMax === inMin) return outMin;
  let p = (frame - inMin) / (inMax - inMin);
  if (options.extrapolateLeft === "clamp") p = Math.max(0, p);
  if (options.extrapolateRight === "clamp") p = Math.min(1, p);
  if (options.easing === "easeOut") p = 1 - Math.pow(1 - clamp(p, 0, 1), 3);
  if (options.easing === "easeInOut") {
    const c = clamp(p, 0, 1);
    p = c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
  }
  return outMin + p * (outMax - outMin);
}

function spring({
  frame,
  fps = 30,
  config = {},
}: {
  frame: number;
  fps?: number;
  config?: { damping?: number; stiffness?: number; mass?: number };
}): number {
  const { damping = 12, stiffness = 100, mass = 1 } = config;
  if (frame <= 0) return 0;
  const t = frame / fps;
  const omega0 = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));
  if (zeta < 1) {
    const omegaD = omega0 * Math.sqrt(1 - zeta * zeta);
    return (
      1 -
      Math.exp(-zeta * omega0 * t) *
        (Math.cos(omegaD * t) + ((zeta * omega0) / omegaD) * Math.sin(omegaD * t))
    );
  }
  return 1 - (1 + omega0 * t) * Math.exp(-omega0 * t);
}

const FALLBACK_IMG =
  "data:image/svg+xml," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675"><rect width="1200" height="675" fill="#1c1917"/></svg>`,
  );

function TemplateDesignRenderer({
  beat,
  lFrame,
  bDur,
  fps,
}: {
  beat: RenderBeat;
  lFrame: number;
  bDur: number;
  fps: number;
}) {
  // Image-first: Remotion's <Img> delays frame capture until the photo has
  // loaded, so the image is on screen from the beat's first frame; overlay
  // effects trail it by FX_LEAD frames, exactly like the Studio preview.
  const fxFrame = lFrame;
  const FX_LEAD = 6;
  const ovFrame = Math.max(0, fxFrame - FX_LEAD);

  const enterSpring = spring({ frame: ovFrame, fps, config: { damping: 13, stiffness: 110 } });
  const delayedSpring = spring({ frame: ovFrame - 10, fps, config: { damping: 14, stiffness: 100 } });
  const kenBurnsScale = interpolate(fxFrame, [0, bDur], [1.0, 1.12], { extrapolateRight: "clamp" });
  const kenBurnsPanX = interpolate(fxFrame, [0, bDur], [0, -18], { extrapolateRight: "clamp" });

  const getImg = (idx = 0): string => beat.imageUrls[idx] || beat.imageUrls[0] || FALLBACK_IMG;
  // Framing for a slot, with the same fallback shape as getImg: a missing
  // slot inherits slot 0's framing, and no framing at all = the defaults.
  const getPos = (idx = 0): SlotPosition =>
    beat.imagePositions[idx] ?? beat.imagePositions[0] ?? DEFAULT_SLOT_POSITION;
  const posStyle = (idx = 0): React.CSSProperties => {
    const p = getPos(idx);
    return { objectPosition: `${p.posX}% ${p.posY}%` };
  };
  const onErr = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const t = e.target as HTMLImageElement;
    if (t.src !== FALLBACK_IMG) t.src = FALLBACK_IMG;
  };

  const tpl = beat.template || "CLEAN_KEN_BURNS";

  if (tpl.startsWith("CLEAN_")) {
    const autoMode = CLEAN_STYLE_MODES[beat.position % CLEAN_STYLE_MODES.length] ?? "SEPIA_VIGNETTE";
    const mode =
      tpl === "CLEAN_LIGHT_BURN"
        ? "LIGHT_BURN"
        : tpl === "CLEAN_DUST_MOTES"
          ? "DUST_MOTES"
          : tpl === "CLEAN_PARCHMENT_FRAME"
            ? "PARCHMENT_FRAME"
            : autoMode;

    const pullOutScale = interpolate(fxFrame, [0, bDur], [1.12, 1.0], { extrapolateRight: "clamp" });
    const weaveX = mode === "GATE_WEAVE" ? Math.sin(fxFrame * 0.45) * 2.2 : kenBurnsPanX * 0.5;
    const weaveY = mode === "GATE_WEAVE" ? Math.cos(fxFrame * 0.35) * 1.6 : 0;

    if (mode === "PARCHMENT_FRAME") {
      return (
        <div className="relative w-full h-full flex items-center justify-center bg-[#d9cbb3] overflow-hidden p-8">
          <div
            className="absolute inset-0 opacity-30"
            style={{
              backgroundImage: "radial-gradient(#78716c 1px, transparent 1px)",
              backgroundSize: "18px 18px",
            }}
          />
          <div
            style={{ transform: `scale(${0.92 + enterSpring * 0.08})` }}
            className="relative w-4/5 h-4/5 bg-[#1c1917] p-2.5 shadow-[0_25px_60px_rgba(0,0,0,0.65)] border border-stone-600/40"
          >
            <Img
              src={getImg(0)}
              onError={onErr}
              alt=""
              className="w-full h-full object-cover"
              style={{
                ...posStyle(0),
                transform: `scale(${kenBurnsScale * getPos(0).scale})`,
                filter: "grayscale(85%) sepia(20%) contrast(1.12)",
              }}
            />
          </div>
        </div>
      );
    }

    // Multi-stop burn curve (0.25 → 0.85 → 0.2 across the beat), two segments.
    const burn =
      mode === "LIGHT_BURN"
        ? fxFrame < bDur * 0.35
          ? interpolate(fxFrame, [0, bDur * 0.35], [0.25, 0.85], { extrapolateRight: "clamp" })
          : interpolate(fxFrame, [bDur * 0.35, bDur], [0.85, 0.2], { extrapolateRight: "clamp" })
        : 0;

    return (
      <div className="relative w-full h-full overflow-hidden bg-black">
        <Img
          src={getImg(0)}
          onError={onErr}
          alt=""
          className="w-full h-full object-cover"
          style={{
            ...posStyle(0),
            transform: `scale(${(mode === "CRISP_CONTRAST" ? pullOutScale : kenBurnsScale) * getPos(0).scale}) translate(${weaveX}px, ${weaveY}px)`,
            filter:
              mode === "CRISP_CONTRAST"
                ? "grayscale(100%) contrast(1.3) brightness(0.9)"
                : "grayscale(75%) sepia(28%) contrast(1.1) brightness(0.82)",
          }}
        />
        {mode === "LIGHT_BURN" && (
          <div
            className="absolute inset-0 pointer-events-none mix-blend-screen"
            style={{
              opacity: burn,
              background:
                "radial-gradient(circle at 18% 55%, rgba(251,146,60,0.9) 0%, rgba(220,38,38,0.55) 38%, transparent 72%)",
            }}
          />
        )}
        {mode === "DUST_MOTES" && (
          <div className="absolute inset-0 pointer-events-none overflow-hidden">
            {[...Array(14)].map((_, i) => {
              const x = (i * 19 + fxFrame * (0.25 + (i % 3) * 0.1)) % 100;
              const y = (i * 27 - fxFrame * 0.18 + 100) % 100;
              return (
                <div
                  key={i}
                  style={{ left: `${x}%`, top: `${y}%`, opacity: 0.35 + (i % 4) * 0.15 }}
                  className="absolute w-1.5 h-1.5 rounded-full bg-amber-100 blur-[0.5px]"
                />
              );
            })}
          </div>
        )}
      </div>
    );
  }

  if (tpl === "DOT_TIMELINE_RULER") {
    const targetYear = parseInt(beat.secondaryText, 10) || 1926;
    const years = Array.from({ length: 9 }, (_, i) => targetYear - 4 + i);
    const slideOffset = interpolate(ovFrame, [0, 35], [140, 0], {
      extrapolateRight: "clamp",
      easing: "easeOut",
    });
    return (
      <div
        className="relative w-full h-full overflow-hidden flex flex-col justify-center items-center text-stone-900"
        style={{
          backgroundColor: "#f5f5f4",
          backgroundImage: "radial-gradient(#a8a29e 1.2px, transparent 1.2px)",
          backgroundSize: "18px 18px",
        }}
      >
        <div
          style={{ transform: `scale(${enterSpring}) translateY(${(1 - enterSpring) * 20}px)` }}
          className="mb-4 flex flex-col items-center z-10 px-4"
        >
          <Img
            src={getImg(0)}
            onError={onErr}
            alt=""
            style={{ ...posStyle(0), transform: `scale(${getPos(0).scale})` }}
            className="h-24 sm:h-32 w-44 sm:w-56 object-cover rounded shadow-lg border-2 border-stone-800 grayscale contrast-125"
          />
          <div className="mt-2 px-4 py-1 rounded-full bg-emerald-800 text-white font-mono text-[10px] sm:text-xs font-bold tracking-wider uppercase shadow text-center">
            {beat.primaryText || "HISTORICAL MILESTONE"}
          </div>
        </div>
        <div className="w-full border-t-2 border-stone-800 relative py-4 overflow-hidden">
          <div style={{ transform: `translateX(${slideOffset}px)` }} className="flex justify-around items-center px-6">
            {years.map((yr) => {
              const isTarget = yr === targetYear;
              return (
                <div key={yr} className="flex flex-col items-center">
                  <div className="h-3 w-0.5 bg-stone-700 -mt-4 mb-2" />
                  <span className={`font-mono text-xs sm:text-sm ${isTarget ? "font-extrabold text-stone-950 scale-110" : "text-stone-500"}`}>
                    {yr}
                  </span>
                  {isTarget && <div className="w-4 h-4 bg-emerald-800 rotate-45 mt-2 shadow" />}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  if (tpl === "PARCHMENT_PROCESS_ARROW") {
    const parts = (beat.primaryText || "BEFORE ➔ AFTER").split("➔").map((s) => s.trim());
    return (
      <div className="relative w-full h-full bg-[#e6d5b8] text-stone-900 flex flex-col items-center justify-center p-4 sm:p-8 overflow-hidden">
        <div className="text-[10px] sm:text-xs font-mono uppercase tracking-widest text-amber-900 mb-4 font-bold">
          {beat.secondaryText || "TRANSFORMATION"}
        </div>
        <div className="flex items-center justify-center gap-3 sm:gap-6 w-full max-w-3xl">
          <div style={{ transform: `scale(${enterSpring})` }} className="flex-1 flex flex-col items-center">
            <div className="w-full aspect-video bg-stone-900 p-1.5 shadow-xl rotate-[-2deg]">
              <Img src={getImg(0)} onError={onErr} alt="" style={{ ...posStyle(0), transform: `scale(${getPos(0).scale})` }} className="w-full h-full object-cover sepia-[.35]" />
            </div>
            <span className="mt-2 font-mono text-[10px] sm:text-xs font-bold text-stone-800">{parts[0] || "STAGE 1"}</span>
          </div>
          <div style={{ opacity: delayedSpring, transform: `scale(${delayedSpring})` }} className="text-2xl sm:text-4xl font-extrabold text-amber-800 px-1 sm:px-2">
            ➔
          </div>
          <div style={{ transform: `scale(${delayedSpring})` }} className="flex-1 flex flex-col items-center">
            <div className="w-full aspect-video bg-stone-900 p-1.5 shadow-xl rotate-[2deg]">
              <Img src={getImg(1)} onError={onErr} alt="" style={{ ...posStyle(1), transform: `scale(${getPos(1).scale})` }} className="w-full h-full object-cover sepia-[.25]" />
            </div>
            <span className="mt-2 font-mono text-[10px] sm:text-xs font-bold text-stone-800">{parts[1] || "STAGE 2"}</span>
          </div>
        </div>
      </div>
    );
  }

  if (tpl === "LEGAL_CODE_CARD") {
    return (
      <div className="relative w-full h-full bg-stone-900 flex items-center justify-center p-4 sm:p-8 overflow-hidden">
        <Img
          src={getImg(0)}
          onError={onErr}
          alt=""
          style={{ ...posStyle(0), transform: `scale(${getPos(0).scale})` }}
          className="absolute inset-0 w-full h-full object-cover opacity-25 blur-[2px] grayscale"
        />
        <div
          style={{ transform: `scale(${0.9 + enterSpring * 0.1})` }}
          className="relative z-10 max-w-2xl w-full bg-[#faf8f5] text-stone-900 border-4 border-black shadow-2xl overflow-hidden"
        >
          <div className="p-4 sm:p-5 font-serif-vintage text-xs sm:text-sm leading-relaxed text-justify border-b-2 border-black line-clamp-6">
            {beat.secondaryText || beat.voiceover}
          </div>
          <div className="bg-black text-white px-5 py-2.5 font-mono font-extrabold text-xs sm:text-sm tracking-wider uppercase text-center">
            {beat.primaryText || "OFFICIAL STATUTE RECORD"}
          </div>
        </div>
      </div>
    );
  }

  if (tpl === "WHITE_GRID_CASH") {
    const numMatch = (beat.primaryText || "$326").match(/\d+/);
    const targetVal = numMatch ? parseInt(numMatch[0] ?? "326", 10) : 326;
    const curVal = Math.round(
      interpolate(ovFrame, [0, 28], [0, targetVal], { extrapolateRight: "clamp", easing: "easeOut" }),
    );
    const hasDollar = (beat.primaryText || "").includes("$");
    return (
      <div
        className="relative w-full h-full bg-white text-stone-900 flex items-center justify-between p-5 sm:p-10 overflow-hidden"
        style={{
          backgroundImage:
            "linear-gradient(to right, #e5e7eb 1px, transparent 1px), linear-gradient(to bottom, #e5e7eb 1px, transparent 1px)",
          backgroundSize: "28px 28px",
        }}
      >
        <div className="z-10 space-y-2">
          <div
            style={{ transform: `scale(${enterSpring})` }}
            className="inline-block px-4 sm:px-6 py-2 rounded-full bg-emerald-700 text-white font-mono text-2xl sm:text-4xl font-extrabold shadow-lg"
          >
            {hasDollar ? `$${curVal}` : beat.primaryText}
          </div>
          <div className="font-mono text-[10px] sm:text-sm font-bold text-stone-700 tracking-wide uppercase">
            {beat.secondaryText || "COST BREAKDOWN"}
          </div>
        </div>
        <div
          style={{ transform: `scale(${delayedSpring}) rotate(-3deg)` }}
          className="w-1/2 aspect-video bg-stone-100 p-2 border-2 border-stone-800 shadow-2xl z-10"
        >
          <Img src={getImg(0)} onError={onErr} alt="" style={{ ...posStyle(0), transform: `scale(${getPos(0).scale})` }} className="w-full h-full object-cover" />
        </div>
      </div>
    );
  }

  if (tpl === "WARPED_GRID_COMPARISON") {
    const labels = (beat.primaryText || "EXHIBIT A • EXHIBIT B").split("•").map((s) => s.trim());
    return (
      <div className="relative w-full h-full bg-grid-paper flex items-center justify-center gap-4 sm:gap-8 p-5 sm:p-10 overflow-hidden">
        {[0, 1].map((idx) => (
          <div
            key={idx}
            style={{ transform: `scale(${idx === 0 ? enterSpring : delayedSpring})` }}
            className="flex-1 max-w-xs flex flex-col items-center z-10"
          >
            <div className="w-full aspect-video bg-white p-2 shadow-2xl border border-stone-400">
              <Img src={getImg(idx)} onError={onErr} alt="" style={{ ...posStyle(idx), transform: `scale(${getPos(idx).scale})` }} className="w-full h-full object-cover grayscale contrast-125" />
            </div>
            <div className="mt-3 px-3 sm:px-4 py-1 bg-[#854d27] text-amber-100 font-mono text-[10px] sm:text-xs font-bold uppercase tracking-wider rounded shadow text-center">
              {labels[idx] || `EXHIBIT #${idx + 1}`}
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (tpl === "MISTY_CHAPTER_TITLE") {
    const subProgress = spring({ frame: ovFrame - 2, fps, config: { damping: 16, stiffness: 90 } });
    const titleProgress = spring({ frame: ovFrame - 8, fps, config: { damping: 14, stiffness: 85 } });
    const lineProgress = interpolate(ovFrame, [10, 34], [0, 100], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: "easeOut",
    });
    const chapLabel = (beat.secondaryText || "CHAPTER 1").toUpperCase();
    const mainTitle = (beat.primaryText || "THE PHOTOGRAPHS").toUpperCase();
    return (
      <div className="relative w-full h-full bg-[#141718] flex items-center justify-center overflow-hidden">
        <Img
          src={getImg(0)}
          onError={onErr}
          alt=""
          className="absolute inset-0 w-full h-full object-cover"
          style={{
            ...posStyle(0),
            transform: `scale(${kenBurnsScale * getPos(0).scale})`,
            filter: "grayscale(78%) contrast(1.05) brightness(0.76)",
          }}
        />
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background: "radial-gradient(circle at 50% 50%, rgba(20,22,24,0.18) 0%, rgba(10,12,14,0.62) 100%)",
          }}
        />
        <div className="relative z-10 flex flex-col items-center justify-center px-8 text-center max-w-4xl w-full select-none">
          <div
            style={{
              opacity: subProgress,
              transform: `translateY(${(1 - subProgress) * 10}px)`,
              textShadow: "0 3px 10px rgba(0,0,0,0.85), 0 1px 3px rgba(0,0,0,0.95)",
            }}
            className="font-stamped-chapter text-stone-100 text-xs sm:text-lg tracking-[0.38em] uppercase mb-3"
          >
            {chapLabel}
          </div>
          <h2
            style={{
              opacity: titleProgress,
              transform: `scale(${0.94 + titleProgress * 0.06})`,
              textShadow: "0 6px 18px rgba(0,0,0,0.9), 0 2px 5px rgba(0,0,0,0.95)",
            }}
            className="font-stamped-chapter text-stone-50 text-2xl sm:text-5xl md:text-6xl font-normal tracking-[0.16em] uppercase leading-tight"
          >
            {mainTitle}
          </h2>
          <div className="mt-7 w-full flex justify-center">
            <div
              style={{
                width: `${lineProgress * 0.42}%`,
                minWidth: lineProgress > 5 ? "48px" : "0px",
                maxWidth: "340px",
                opacity: titleProgress,
                boxShadow: "0 2px 8px rgba(0,0,0,0.85)",
              }}
              className="h-[1.5px] bg-stone-100/95 rounded-full"
            />
          </div>
        </div>
      </div>
    );
  }

  if (tpl === "GRID_CAROUSEL") {
    const captions = (beat.primaryText || "ITEM 1 • ITEM 2 • ITEM 3").split("•").map((s) => s.trim());
    return (
      <div className="relative w-full h-full bg-grid-paper flex flex-col items-center justify-center p-4 sm:p-8 overflow-hidden">
        <div className="font-mono text-[10px] sm:text-xs text-amber-400 tracking-widest uppercase mb-4">
          {beat.secondaryText || "ARCHIVAL EXHIBITS"}
        </div>
        <div className="grid grid-cols-3 gap-3 sm:gap-5 w-full max-w-3xl z-10">
          {[0, 1, 2].map((idx) => {
            const sp = spring({ frame: ovFrame - idx * 6, fps, config: { damping: 12, stiffness: 100 } });
            return (
              <div
                key={idx}
                style={{ transform: `scale(${sp}) rotate(${(idx - 1) * 3}deg)` }}
                className="bg-[#f5f2eb] text-stone-900 p-1.5 sm:p-2 pb-3 sm:pb-4 shadow-2xl border border-stone-400"
              >
                <div className="aspect-square w-full overflow-hidden bg-stone-800">
                  <Img src={getImg(idx)} onError={onErr} alt="" style={{ ...posStyle(idx), transform: `scale(${getPos(idx).scale})` }} className="w-full h-full object-cover grayscale contrast-125" />
                </div>
                <div className="mt-2 text-center font-mono-typewriter text-[9px] sm:text-[11px] font-bold uppercase truncate">
                  {captions[idx] || `EXHIBIT #${idx + 1}`}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (tpl === "HIGHLIGHTER_QUOTE") {
    const segments = (beat.primaryText || beat.voiceover || "").split(/(\[[^\]]+\])/g);
    return (
      <div className="relative w-full h-full bg-black flex items-center justify-center p-5 sm:p-10 overflow-hidden">
        <Img
          src={getImg(0)}
          onError={onErr}
          alt=""
          className="absolute inset-0 w-full h-full object-cover opacity-35 grayscale contrast-125"
          style={{ ...posStyle(0), transform: `scale(${kenBurnsScale * getPos(0).scale})` }}
        />
        <div className="relative z-10 max-w-2xl text-center font-serif-vintage text-lg sm:text-2xl md:text-3xl font-bold leading-relaxed text-stone-100">
          {segments.map((seg, i) => {
            if (seg.startsWith("[") && seg.endsWith("]")) {
              const clean = seg.slice(1, -1);
              return (
                <span
                  key={i}
                  className="px-2 py-0.5 mx-1 bg-amber-400 text-black rounded-sm shadow-md inline-block"
                  style={{ transform: `scale(${0.92 + enterSpring * 0.08})` }}
                >
                  {clean}
                </span>
              );
            }
            return <span key={i}>{seg}</span>;
          })}
        </div>
      </div>
    );
  }

  if (tpl === "VINTAGE_16MM") {
    return (
      <div className="relative w-full h-full bg-black overflow-hidden flex items-center justify-center">
        <div className="absolute inset-y-0 left-0 w-6 sm:w-8 bg-[#111] z-20 flex flex-col items-center justify-around py-2">
          {[...Array(9)].map((_, i) => (
            <div key={i} className="w-3 h-4 sm:w-4 sm:h-5 rounded-[2px] bg-stone-800 border border-stone-700" />
          ))}
        </div>
        <div className="absolute inset-y-0 right-0 w-6 sm:w-8 bg-[#111] z-20 flex flex-col items-center justify-around py-2">
          {[...Array(9)].map((_, i) => (
            <div key={i} className="w-3 h-4 sm:w-4 sm:h-5 rounded-[2px] bg-stone-800 border border-stone-700" />
          ))}
        </div>
        <Img
          src={getImg(0)}
          onError={onErr}
          alt=""
          className="absolute inset-0 w-full h-full object-cover"
          style={{
            ...posStyle(0),
            transform: `scale(${kenBurnsScale * getPos(0).scale})`,
            filter: "grayscale(90%) sepia(30%) contrast(1.15) brightness(0.8)",
          }}
        />
        <div className="film-grain absolute inset-0 z-10 pointer-events-none opacity-60" />
        <div
          style={{ transform: `scale(${0.9 + enterSpring * 0.1})`, opacity: enterSpring }}
          className="relative z-10 bg-black/65 border border-amber-500/40 px-5 sm:px-8 py-4 rounded-xl text-center max-w-xl mx-10"
        >
          <h2 className="text-xl sm:text-3xl md:text-4xl font-serif-vintage font-bold text-white drop-shadow-lg">
            {beat.primaryText}
          </h2>
          {beat.secondaryText && (
            <p className="text-xs sm:text-base font-mono-typewriter text-amber-300 mt-2 tracking-wider uppercase">
              {beat.secondaryText}
            </p>
          )}
        </div>
        <div className="absolute bottom-2 right-10 z-20 font-mono text-[10px] text-amber-200/80">
          TC {String(Math.floor(lFrame / fps)).padStart(2, "0")}:{String(lFrame % fps).padStart(2, "0")}
        </div>
      </div>
    );
  }

  // Default composition (ARCHIVAL_DATE, HEADLINE_QUOTE, STAT_CURRENCY,
  // TORN_TAPE_CHAPTER, ANATOMY_CALLOUTS, EDITORIAL_SPLIT, CHARACTER_CUTOUT,
  // DARK_NEWSPAPER_REWIND, ISOMETRIC_BLUEPRINT_3D and any other template).
  return (
    <div className="relative w-full h-full bg-black overflow-hidden flex items-center justify-center">
      <Img
        src={getImg(0)}
        onError={onErr}
        alt=""
        className="absolute inset-0 w-full h-full object-cover"
        style={{
          ...posStyle(0),
          transform: `scale(${kenBurnsScale * getPos(0).scale}) translateX(${kenBurnsPanX}px)`,
          filter: "grayscale(80%) sepia(25%) contrast(1.1) brightness(0.55)",
        }}
      />
      <div
        style={{ transform: `scale(${0.9 + enterSpring * 0.1})`, opacity: enterSpring }}
        className="relative z-10 flex flex-col items-center justify-center p-4 sm:p-8 text-center max-w-2xl"
      >
        {tpl === "STAT_CURRENCY" ? (
          <div className="bg-[#1b4d2e] px-6 sm:px-10 py-4 rounded-full border-2 border-amber-400 shadow-2xl">
            <div className="text-3xl sm:text-5xl font-mono font-extrabold text-amber-300">{beat.primaryText}</div>
            <div className="text-[10px] sm:text-xs font-mono text-stone-200 mt-1 tracking-widest uppercase">
              {beat.secondaryText}
            </div>
          </div>
        ) : tpl === "TORN_TAPE_CHAPTER" ? (
          <div className="space-y-1.5">
            <div className="bg-[#b58938] text-black font-serif-vintage font-bold px-6 py-2 text-base sm:text-lg uppercase shadow-lg torn-edge">
              {beat.primaryText}
            </div>
            <div className="bg-[#e7dec8] text-black font-serif-vintage font-extrabold px-8 py-3 text-xl sm:text-2xl uppercase shadow-xl torn-edge">
              {beat.secondaryText}
            </div>
          </div>
        ) : tpl === "HEADLINE_QUOTE" ? (
          <div className="bg-[#f2ece1] text-stone-900 p-5 sm:p-6 shadow-2xl border border-stone-400 rotate-[-1.5deg] torn-edge max-w-xl">
            <div className="text-[10px] font-mono uppercase tracking-widest text-stone-600 border-b border-stone-400 pb-1 mb-2">
              {beat.secondaryText || "ARCHIVAL PRESS CLIPPING"}
            </div>
            <div className="font-serif-vintage text-xl sm:text-2xl md:text-3xl font-extrabold leading-tight">
              “{beat.primaryText}”
            </div>
          </div>
        ) : (
          <div className="bg-black/65 border border-amber-500/40 px-5 sm:px-8 py-4 sm:py-5 rounded-xl shadow-2xl">
            <h2 className="text-2xl sm:text-3xl md:text-4xl font-serif-vintage font-bold text-white drop-shadow-lg">
              {beat.primaryText}
            </h2>
            {beat.secondaryText && (
              <p className="text-sm sm:text-base md:text-lg font-mono-typewriter text-amber-300 mt-2 tracking-wider uppercase">
                {beat.secondaryText}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// Frame-scale wrapper (see TemplateRenderer.tsx in the Studio source): the
// design above is laid out in a 640×360 box — half the 1280×720 frame — and
// scaled ×2 to fill the real frame, so every card, title and caption keeps
// the proportions the Studio demo shows. Do not remove this wrapper.
export function TemplateRenderer(props: {
  beat: RenderBeat;
  lFrame: number;
  bDur: number;
  fps: number;
}) {
  return (
    <div className="relative w-full h-full overflow-hidden bg-black">
      <div
        className="absolute left-0 top-0"
        style={{
          width: "50%",
          height: "50%",
          transform: "scale(2)",
          transformOrigin: "0 0",
        }}
      >
        <TemplateDesignRenderer {...props} />
      </div>
    </div>
  );
}
