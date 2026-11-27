"use client";

import { ArrowUp } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { Navigation } from "./nav";

export interface IntroPhoto {
  id: string;
  src: string;
  srcSet?: string;
  auraSrc?: string;
  width: number;
  height: number;
  alt: string;
}

/* Timeline (ms) */
const T_OPEN = 60;
const T_STATEMENT = 1850;
const T_EXIT = 3550;
const EXIT_NATURAL = 850;
const EXIT_SKIP = 450;

/**
 * Motor-drive cut schedule (ms from start).
 * Accelerates slightly through the contact reel, then locks onto the lead plate.
 */
const REEL_CUTS = [0, 290, 560, 810, 1080, 1380];

type Mode = "full" | "reduced";

/* ------------------------------------------------------------------------ */
/* Intro overlay — Editorial Contact Reel + Rack-Focus Italic Title         */
/* ------------------------------------------------------------------------ */

interface IntroProps {
  mode: Mode;
  photos: IntroPhoto[];
  shellRef: RefObject<HTMLDivElement | null>;
  onDone: () => void;
}

function Intro({ mode, photos, shellRef, onDone }: IntroProps) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const auraRef = useRef<HTMLDivElement>(null);
  const statementRef = useRef<HTMLDivElement>(null);
  const skipRef = useRef<() => void>(() => {});
  const onDoneRef = useRef(onDone);

  // Order the reel so the lead photograph (photos[0]) is the final frame that holds.
  const reel = photos.length > 1 ? [...photos.slice(1), photos[0]] : photos;
  const finalIndex = Math.max(0, reel.length - 1);

  const [opened, setOpened] = useState(false);
  const [activeIndex, setActiveIndex] = useState(mode === "reduced" ? finalIndex : 0);
  const [revealed, setRevealed] = useState(false);
  const [exitMode, setExitMode] = useState<"natural" | "skip" | null>(null);

  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  const reduced = mode === "reduced";

  useLayoutEffect(() => {
    const root = document.documentElement;
    const shell = shellRef.current;
    const overlay = overlayRef.current;
    if (!overlay) return;

    root.dataset.intro = "active";
    if (shell && !reduced) {
      shell.style.transformOrigin = `50% ${window.scrollY + window.innerHeight / 2}px`;
      shell.style.transform = "scale(0.965)";
      shell.style.transition = "";
    }
    overlay.focus({ preventScroll: true });

    const timers: ReturnType<typeof setTimeout>[] = [];
    let exited = false;

    const beginExit = (kind: "natural" | "skip") => {
      if (exited) return;
      exited = true;
      const dur = kind === "skip" ? EXIT_SKIP : EXIT_NATURAL;
      setExitMode(kind);
      if (shell && !reduced) {
        shell.style.transition = `transform ${dur}ms cubic-bezier(0.16, 1, 0.3, 1)`;
        shell.style.transform = "scale(1)";
      }
      timers.push(setTimeout(() => onDoneRef.current(), dur + 40));
    };
    skipRef.current = () => beginExit("skip");

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        skipRef.current();
      }
    };
    window.addEventListener("keydown", onKey);

    /* Schedule editorial beats via timers so the sequence never stalls */
    timers.push(setTimeout(() => setOpened(true), T_OPEN));

    if (!reduced && reel.length > 1) {
      for (let i = 1; i < reel.length; i++) {
        const cutAt =
          REEL_CUTS[i] ??
          REEL_CUTS[REEL_CUTS.length - 1] + (i - REEL_CUTS.length + 1) * 220;
        timers.push(setTimeout(() => setActiveIndex(i), cutAt));
      }
    }

    timers.push(setTimeout(() => setRevealed(true), T_STATEMENT));
    timers.push(setTimeout(() => beginExit("natural"), T_EXIT));

    /* Subtle pointer parallax (purely additive — never blocks timeline) */
    let raf = 0;
    const onPointer = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || reduced) return;
      const nx = (e.clientX / window.innerWidth) * 2 - 1;
      const ny = (e.clientY / window.innerHeight) * 2 - 1;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (stageRef.current) {
          stageRef.current.style.transform = `translate3d(${(-nx * 10).toFixed(1)}px, ${(-ny * 7).toFixed(1)}px, 0)`;
        }
        if (auraRef.current) {
          auraRef.current.style.transform = `translate3d(${(nx * 20).toFixed(1)}px, ${(ny * 14).toFixed(1)}px, 0) scale(1.18)`;
        }
        if (statementRef.current) {
          statementRef.current.style.transform = `translate3d(${(nx * 5).toFixed(1)}px, ${(ny * 4).toFixed(1)}px, 0)`;
        }
      });
    };
    window.addEventListener("pointermove", onPointer, { passive: true });

    return () => {
      timers.forEach(clearTimeout);
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("keydown", onKey);
      skipRef.current = () => {};
      if (shell) {
        shell.style.transform = "";
        shell.style.transformOrigin = "";
        shell.style.transition = "";
      }
      delete root.dataset.intro;
    };
  }, [reduced, reel.length, shellRef]);

  const activePhoto = reel[activeIndex] ?? reel[0];

  return (
    <div
      ref={overlayRef}
      className="intro"
      data-mode={mode}
      data-opened={opened || undefined}
      data-revealed={revealed || undefined}
      data-exiting={exitMode ?? undefined}
      role="dialog"
      aria-modal="true"
      aria-label="Intro"
      tabIndex={-1}
      onClick={() => skipRef.current()}
    >
      {/* Ambient blurred color wash pulled from the live photograph */}
      {activePhoto && (
        <div ref={auraRef} className="intro-aura" aria-hidden="true">
          <img src={activePhoto.auraSrc ?? activePhoto.src} alt="" decoding="async" />
        </div>
      )}

      {/* Subtle tactile film grain + vignette */}
      <div className="intro-grain" aria-hidden="true" />
      <div className="intro-vignette" aria-hidden="true" />

      {/* Centered editorial aperture frame with motor-drive contact reel */}
      <div ref={stageRef} className="intro-stage" aria-hidden="true">
        <div className="intro-aperture">
          {reel.map((photo, idx) => (
            <div
              key={photo.id}
              className="intro-reel-slide"
              data-active={idx === activeIndex || undefined}
              data-final={idx === finalIndex || undefined}
            >
              <img
                src={photo.src}
                srcSet={photo.srcSet}
                sizes="(max-width: 640px) 84vw, 48vw"
                alt=""
                width={photo.width}
                height={photo.height}
                loading="eager"
                fetchPriority={idx === finalIndex ? "high" : undefined}
                decoding="async"
              />
            </div>
          ))}
          <div className="intro-veil" />
        </div>
      </div>

      {/* Editorial italic statement with optical rack-focus reveal */}
      <div ref={statementRef} className="intro-statement">
        <div className="intro-statement-inner">
          <span className="intro-mask">
            <span className="intro-line">
              Pictures I <em className="intro-em">liked so much</em>
            </span>
          </span>
          <span className="intro-rule" aria-hidden="true" />
          <span className="intro-mask">
            <span className="intro-byline">— by Thamaraimanalan</span>
          </span>
        </div>
      </div>

      {/* Quiet hairline progress along bottom edge */}
      <div className="intro-progress" aria-hidden="true">
        <div className="intro-progress-bar" />
      </div>

      <button
        type="button"
        className="intro-skip"
        onClick={(e) => {
          e.stopPropagation();
          skipRef.current();
        }}
      >
        Skip
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------------ */
/* Shell: plays the intro on every load + mounts the floating back-to-top   */
/* ------------------------------------------------------------------------ */

interface IntroShellProps {
  photos: IntroPhoto[];
  children: ReactNode;
}

export function IntroShell({ photos, children }: IntroShellProps) {
  const shellRef = useRef<HTMLDivElement>(null);
  const [run, setRun] = useState<{ key: number; mode: Mode } | null>(null);

  useLayoutEffect(() => {
    const root = document.documentElement;
    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced || root.dataset.intro === "timeout") {
      if (root.dataset.intro === "pending") delete root.dataset.intro;
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- client-only decision synced before paint; server render must stay intro-free
    setRun({ key: 0, mode: "full" });
  }, []);

  const finish = useCallback(() => setRun(null), []);

  return (
    <>
      <div id="top" ref={shellRef} className="site-shell" inert={run ? true : undefined}>
        <Navigation />
        {children}
      </div>
      {!run && <BackToTop />}
      {run && (
        <Intro
          key={run.key}
          mode={run.mode}
          photos={photos}
          shellRef={shellRef}
          onDone={finish}
        />
      )}
    </>
  );
}

/* ------------------------------------------------------------------------ */
/* Floating back-to-top control                                             */
/* ------------------------------------------------------------------------ */

function BackToTop() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const update = () => {
      const y = window.scrollY || document.documentElement.scrollTop;
      setVisible(y > 300);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  return (
    <button
      type="button"
      className="back-to-top"
      data-visible={visible || undefined}
      aria-label="Back to top"
      tabIndex={visible ? 0 : -1}
      aria-hidden={!visible}
      onClick={() => {
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
      }}
    >
      <ArrowUp size={18} strokeWidth={1.5} aria-hidden="true" />
    </button>
  );
}
