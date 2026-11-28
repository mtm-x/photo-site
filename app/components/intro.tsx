"use client";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowDown, ArrowUp, ArrowUpRight } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Footer } from "./footer";
import { Gallery, type Photo } from "./gallery";

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger);
  ScrollTrigger.config({ ignoreMobileResize: true });
}

export interface IntroPhoto {
  id: string;
  galleryIndex: number;
  dayKey: string;
  src: string;
  auraSrc?: string;
  width: number;
  height: number;
  alt: string;
}

/* ------------------------------------------------------------------------ */
/* Geometry presets for Phase 2 convergence & Phase 3 diagonal fan-out      */
/* ------------------------------------------------------------------------ */

/**
 * 9 portrait entry vectors from outside all four viewport edges with varied
 * depth scale (0.75–1.15), Z offset, and subtle rotation.
 */
const CONVERGE_ORIGINS = [
  { xVw: -0.64, yVh: -0.5, z: 95, scale: 1.12, rotation: -14 },
  { xVw: -0.06, yVh: -0.66, z: -85, scale: 0.78, rotation: 6 },
  { xVw: 0.64, yVh: -0.48, z: 115, scale: 1.15, rotation: 13 },
  { xVw: -0.7, yVh: 0.04, z: -65, scale: 0.84, rotation: -9 },
  { xVw: 0.58, yVh: -0.6, z: 130, scale: 1.14, rotation: -7 },
  { xVw: 0.7, yVh: -0.05, z: -90, scale: 0.76, rotation: 10 },
  { xVw: -0.62, yVh: 0.54, z: 85, scale: 1.08, rotation: 11 },
  { xVw: 0.08, yVh: 0.68, z: -75, scale: 0.8, rotation: -7 },
  { xVw: 0.62, yVh: 0.52, z: 105, scale: 1.1, rotation: -12 },
] as const;

interface FanSpec {
  id: string;
  wing: "ul" | "lr";
  tier: 1 | 2 | 3;
  zIndex: number;
  parallaxStrength: number;
  desktop: { x: number; y: number; rotation: number; scale: number };
}

/**
 * 6 diagonal fanned plates ordered inner -> outer symmetrically across
 * upper-left and lower-right wings. Rendered on desktop (>= 768px) only.
 */
const FAN_SPECS: readonly FanSpec[] = [
  {
    id: "ul-1",
    wing: "ul",
    tier: 1,
    zIndex: 6,
    parallaxStrength: 24,
    desktop: { x: -268, y: -88, rotation: -16, scale: 0.96 },
  },
  {
    id: "lr-1",
    wing: "lr",
    tier: 1,
    zIndex: 6,
    parallaxStrength: 24,
    desktop: { x: 268, y: 88, rotation: 16, scale: 0.96 },
  },
  {
    id: "ul-2",
    wing: "ul",
    tier: 2,
    zIndex: 5,
    parallaxStrength: 17,
    desktop: { x: -420, y: -168, rotation: -26, scale: 0.9 },
  },
  {
    id: "lr-2",
    wing: "lr",
    tier: 2,
    zIndex: 5,
    parallaxStrength: 17,
    desktop: { x: 420, y: 168, rotation: 26, scale: 0.9 },
  },
  {
    id: "ul-3",
    wing: "ul",
    tier: 3,
    zIndex: 4,
    parallaxStrength: 10,
    desktop: { x: -552, y: -232, rotation: -36, scale: 0.84 },
  },
  {
    id: "lr-3",
    wing: "lr",
    tier: 3,
    zIndex: 4,
    parallaxStrength: 10,
    desktop: { x: 552, y: 232, rotation: 36, scale: 0.84 },
  },
];

function getFanPose(spec: FanSpec, viewportWidth: number) {
  if (viewportWidth < 768) return null;
  const ds = Math.min(1, Math.max(0.74, viewportWidth / 1440));
  return {
    x: Math.round(spec.desktop.x * ds),
    y: Math.round(spec.desktop.y * ds),
    rotation: spec.desktop.rotation,
    scale: spec.desktop.scale,
  };
}

function preloadUrls(urls: string[], capMs: number): Promise<void> {
  if (urls.length === 0) return Promise.resolve();
  const unique = Array.from(new Set(urls));
  const loads = unique.map(
    (src) =>
      new Promise<void>((resolve) => {
        const img = new Image();
        img.decoding = "async";
        img.onload = () => {
          if (typeof img.decode === "function") {
            img.decode().catch(() => undefined).finally(resolve);
          } else {
            resolve();
          }
        };
        img.onerror = () => resolve();
        img.src = src;
      }),
  );

  return Promise.race([
    Promise.all(loads).then(() => undefined),
    new Promise<void>((resolve) => setTimeout(resolve, capMs)),
  ]);
}

/* ------------------------------------------------------------------------ */
/* Section 1 — Full-Screen Interactive 3D Monolith Hero                     */
/* ------------------------------------------------------------------------ */

interface HeroIntroProps {
  photos: IntroPhoto[];
  hasGallery: boolean;
  onOpenPhoto: (galleryIndex: number) => void;
}

export function HeroIntro({
  photos,
  hasGallery,
  onOpenPhoto,
}: HeroIntroProps) {
  const stageRef = useRef<HTMLElement>(null);
  const auraWrapRef = useRef<HTMLDivElement>(null);
  const monolithScrollRef = useRef<HTMLDivElement>(null);
  const monolithFloatRef = useRef<HTMLDivElement>(null);
  const monolithTiltRef = useRef<HTMLDivElement>(null);
  const monolithSheenRef = useRef<HTMLDivElement>(null);
  const monolithGlintRef = useRef<HTMLDivElement>(null);
  const monolithRef = useRef<HTMLDivElement>(null);
  const tileRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const fanSlotRefs = useRef<(HTMLDivElement | null)[]>([]);
  const fanScrollRefs = useRef<(HTMLDivElement | null)[]>([]);
  const fanParallaxRefs = useRef<(HTMLDivElement | null)[]>([]);
  const revealRefs = useRef<(HTMLElement | null)[]>([]);
  const settledCueRefs = useRef<(HTMLElement | null)[]>([]);
  const floatTlRef = useRef<gsap.core.Timeline | null>(null);

  const tlRef = useRef<gsap.core.Timeline | null>(null);
  const isTouchingRef = useRef(false);
  const settledRef = useRef(false);
  const [settled, setSettled] = useState(false);

  // First 6 prioritized portraits power the 6 featured desktop fanned plates;
  // next 9 power the initial 3×3 monolith grid (strictly 9 distinct days);
  // remaining reserve photos power the living 3D mosaic flip.
  const fannedPhotos = photos.slice(0, 6);
  const [gridSlots, setGridSlots] = useState<IntroPhoto[]>(() =>
    photos.slice(6, 15),
  );
  const gridSlotsRef = useRef<IntroPhoto[]>(photos.slice(6, 15));
  const [auraState, setAuraState] = useState<{
    layers: [string | null, string | null];
    active: 0 | 1;
  }>(() => ({
    layers: [photos[10]?.auraSrc ?? photos[6]?.auraSrc ?? null, null],
    active: 0,
  }));

  const applySettledFanLayout = useCallback(() => {
    const vw = window.innerWidth;
    FAN_SPECS.forEach((spec, idx) => {
      const slot = fanSlotRefs.current[idx];
      if (!slot) return;
      const pose = getFanPose(spec, vw);
      if (!pose) {
        gsap.set(slot, { opacity: 0, pointerEvents: "none" });
        return;
      }
      gsap.set(slot, {
        x: pose.x,
        y: pose.y,
        rotation: pose.rotation,
        scale: pose.scale,
        opacity: 1,
        pointerEvents: "auto",
      });
    });
  }, []);

  useLayoutEffect(() => {
    const stage = stageRef.current;
    const monolith = monolithRef.current;
    if (!stage || !monolith) return;

    const root = document.documentElement;
    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const timedOut = root.dataset.intro === "timeout";

    settledRef.current = false;

    const tiles = tileRefs.current.filter(
      (el): el is HTMLButtonElement => el !== null,
    );
    const fanSlots = fanSlotRefs.current.filter(
      (el): el is HTMLDivElement => el !== null,
    );
    const fanParallaxNodes = fanParallaxRefs.current.filter(
      (el): el is HTMLDivElement => el !== null,
    );
    const reveals = revealRefs.current.filter(
      (el): el is HTMLElement => el !== null,
    );
    const settledCues = settledCueRefs.current.filter(
      (el): el is HTMLElement => el !== null,
    );

    const ctx = gsap.context(() => {
      // Reset any prior parallax offsets on replay.
      gsap.set(fanParallaxNodes, { x: 0, y: 0 });

      if (prefersReduced || timedOut) {
        delete root.dataset.intro;
        gsap.set(monolith, { y: 0, scale: 1, rotateY: 0, opacity: 1 });
        gsap.set(tiles, {
          x: 0,
          y: 0,
          z: 0,
          scale: 1,
          rotation: 0,
          opacity: 1,
        });
        gsap.set(reveals, { opacity: 1, y: 0 });
        applySettledFanLayout();
        gsap.set(settledCues, { opacity: 1, y: 0, pointerEvents: "auto" });
        settledRef.current = true;
        setSettled(true);
        return;
      }

      setSettled(false);
      root.dataset.intro = "active";

      const vw = window.innerWidth;
      const vh = window.innerHeight;

      // Kick off parallel preload of the first 15 w_480 portraits plus the first
      // 2 reserve photos so the opening mosaic flip right after settle is instant.
      void preloadUrls(
        photos.slice(0, 17).map((p) => p.src),
        1200,
      );

      // Set initial states cleanly before first frame.
      gsap.set(monolith, {
        y: vh * 1.1,
        scale: 0.88,
        rotateY: 180,
        opacity: 1,
        force3D: true,
      });

      tiles.forEach((tile, idx) => {
        const origin = CONVERGE_ORIGINS[idx % CONVERGE_ORIGINS.length];
        gsap.set(tile, {
          x: Math.round(origin.xVw * vw),
          y: Math.round(origin.yVh * vh),
          z: origin.z,
          scale: origin.scale,
          rotation: origin.rotation,
          opacity: 0,
          force3D: true,
        });
      });

      gsap.set(reveals, { opacity: 0, y: 12 });

      fanSlots.forEach((slot) => {
        gsap.set(slot, {
          x: 0,
          y: 0,
          rotation: 0,
          scale: 0.72,
          opacity: 0,
          pointerEvents: "none",
          force3D: true,
        });
      });

      gsap.set(settledCues, { opacity: 0, y: 8, pointerEvents: "none" });

      const finishSequence = () => {
        if (settledRef.current) return;
        delete root.dataset.intro;
        settledRef.current = true;
        setSettled(true);
      };

      const tl = gsap.timeline({
        defaults: { overwrite: "auto" },
        onComplete: finishSequence,
      });

      // Phase 1 (0.0s – 1.5s): Monolith rise from below + 180° 3D flip.
      tl.to(
        monolith,
        {
          y: 0,
          scale: 1,
          rotateY: 0,
          duration: 1.5,
          ease: "power3.out",
        },
        0,
      );

      // Phase 2 (1.2s – 2.9s): 9 portrait photos converge from all four edges into 3×3 grid.
      tl.to(
        tiles,
        {
          opacity: 1,
          duration: 0.28,
          stagger: 0.05,
          ease: "power2.out",
        },
        1.2,
      );
      tl.to(
        tiles,
        {
          x: 0,
          y: 0,
          z: 0,
          scale: 1,
          rotation: 0,
          duration: 1.3,
          stagger: 0.05,
          ease: "power3.inOut",
        },
        1.2,
      );

      // Phase 3 (2.9s – 4.5s): Brand reveal + diagonal 6-plate fan-out.
      tl.to(
        reveals,
        {
          opacity: 1,
          y: 0,
          duration: 0.78,
          stagger: 0.08,
          ease: "power2.out",
        },
        2.9,
      );

      let visibleFanOrder = 0;
      FAN_SPECS.forEach((spec, idx) => {
        const slot = fanSlotRefs.current[idx];
        if (!slot) return;
        const pose = getFanPose(spec, vw);
        if (!pose) return;

        tl.to(
          slot,
          {
            x: pose.x,
            y: pose.y,
            rotation: pose.rotation,
            scale: pose.scale,
            opacity: 1,
            pointerEvents: "auto",
            duration: 1.25,
            ease: "power3.out",
          },
          2.9 + visibleFanOrder * 0.07,
        );
        visibleFanOrder += 1;
      });

      // Reveal top-right website link right as Phase 3 settles.
      const siteLinkCue = settledCueRefs.current[0];
      if (siteLinkCue) {
        tl.to(
          siteLinkCue,
          {
            opacity: 1,
            y: 0,
            pointerEvents: "auto",
            duration: 0.45,
            ease: "power2.out",
          },
          4.05,
        );
      }

      // Softly reveal Scroll cue after Phase 3 settles (scroll itself unlocks
      // immediately at 4.5s; delaying the visual cue slightly lets the first
      // live tile flip & color bloom register naturally).
      const scrollCue = settledCueRefs.current[1];
      if (scrollCue) {
        tl.to(
          scrollCue,
          {
            opacity: 1,
            y: 0,
            pointerEvents: "auto",
            duration: 0.5,
            ease: "power2.out",
          },
          4.35,
        );
      }

      tlRef.current = tl;
    }, stage);

    // Hard safety net so backgrounded tabs can never stay scroll-locked.
    const safetyTimer = window.setTimeout(() => {
      if (!settledRef.current) {
        tlRef.current?.progress(1);
        delete root.dataset.intro;
        settledRef.current = true;
        setSettled(true);
      }
    }, 6500);

    return () => {
      window.clearTimeout(safetyTimer);
      tlRef.current = null;
      ctx.revert();
      delete root.dataset.intro;
    };
  }, [applySettledFanLayout, photos]);

  // Keep diagonal fan positions responsive on resize once settled.
  useEffect(() => {
    if (!settled) return;
    const onResize = () => applySettledFanLayout();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [applySettledFanLayout, settled]);

  // Post-intro desktop cursor parallax on fanned cards + subtle 3D glass tilt & sheen on monolith.
  useEffect(() => {
    if (!settled) return;
    const stage = stageRef.current;
    if (!stage) return;

    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const desktopPointer = window.matchMedia(
      "(pointer: fine) and (min-width: 768px)",
    );
    if (prefersReduced || !desktopPointer.matches) return;

    const movers = FAN_SPECS.map((spec, idx) => {
      const node = fanParallaxRefs.current[idx];
      if (!node) return null;
      return {
        strength: spec.parallaxStrength,
        xTo: gsap.quickTo(node, "x", { duration: 0.65, ease: "power3.out" }),
        yTo: gsap.quickTo(node, "y", { duration: 0.65, ease: "power3.out" }),
      };
    }).filter(
      (
        item,
      ): item is {
        strength: number;
        xTo: gsap.QuickToFunc;
        yTo: gsap.QuickToFunc;
      } => item !== null,
    );

    const monolithTilt = monolithTiltRef.current;
    const monolithSheen = monolithSheenRef.current;

    const tiltXTo = monolithTilt
      ? gsap.quickTo(monolithTilt, "rotationX", {
          duration: 0.72,
          ease: "power3.out",
        })
      : null;
    const tiltYTo = monolithTilt
      ? gsap.quickTo(monolithTilt, "rotationY", {
          duration: 0.72,
          ease: "power3.out",
        })
      : null;
    const sheenXTo = monolithSheen
      ? gsap.quickTo(monolithSheen, "x", {
          duration: 0.55,
          ease: "power3.out",
        })
      : null;
    const sheenYTo = monolithSheen
      ? gsap.quickTo(monolithSheen, "y", {
          duration: 0.55,
          ease: "power3.out",
        })
      : null;
    const sheenOpacityTo = monolithSheen
      ? gsap.quickTo(monolithSheen, "opacity", {
          duration: 0.45,
          ease: "power2.out",
        })
      : null;

    const onMouseMove = (e: MouseEvent) => {
      const rect = stage.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;

      if (floatTlRef.current && !floatTlRef.current.paused()) {
        floatTlRef.current.pause();
        if (monolithFloatRef.current) {
          gsap.to(monolithFloatRef.current, {
            y: 0,
            rotationX: 0,
            rotationY: 0,
            duration: 0.55,
            ease: "power2.out",
            overwrite: "auto",
          });
        }
      }

      for (const mover of movers) {
        mover.xTo(nx * mover.strength);
        mover.yTo(ny * mover.strength * 0.72);
      }

      tiltYTo?.(nx * 4.2);
      tiltXTo?.(-ny * 3.4);
      sheenXTo?.(nx * 145);
      sheenYTo?.(ny * 225);
      sheenOpacityTo?.(1);
    };

    const onMouseLeave = () => {
      for (const mover of movers) {
        mover.xTo(0);
        mover.yTo(0);
      }
      tiltYTo?.(0);
      tiltXTo?.(0);
      sheenXTo?.(0);
      sheenYTo?.(0);
      sheenOpacityTo?.(0);
      floatTlRef.current?.resume();
    };

    stage.addEventListener("mousemove", onMouseMove, { passive: true });
    stage.addEventListener("mouseleave", onMouseLeave);
    return () => {
      stage.removeEventListener("mousemove", onMouseMove);
      stage.removeEventListener("mouseleave", onMouseLeave);
    };
  }, [settled]);

  // Living 3D ambient breathing float + periodic glass light sweep (mobile & desktop).
  // Auto-pauses via IntersectionObserver whenever Hero scrolls out of view.
  useEffect(() => {
    if (!settled) return;
    const stage = stageRef.current;
    const floatNode = monolithFloatRef.current;
    const glintNode = monolithGlintRef.current;
    if (!stage || !floatNode) return;

    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (prefersReduced) return;

    let glintTl: gsap.core.Timeline | null = null;
    let isHeroVisible = true;
    let resumeTimer = 0;

    const pauseIdle = () => {
      window.clearTimeout(resumeTimer);
      floatTlRef.current?.pause();
      glintTl?.pause();
    };

    const scheduleResume = () => {
      window.clearTimeout(resumeTimer);
      resumeTimer = window.setTimeout(() => {
        if (isHeroVisible && window.scrollY <= 12 && !document.hidden) {
          floatTlRef.current?.resume();
          glintTl?.resume();
        }
      }, 280);
    };

    const ctx = gsap.context(() => {
      const floatTl = gsap.timeline({ repeat: -1 });
      floatTl
        .to(floatNode, {
          y: -5,
          rotationY: 2.2,
          rotationX: 1.4,
          duration: 3.4,
          ease: "sine.inOut",
        })
        .to(floatNode, {
          y: 4,
          rotationY: -2.2,
          rotationX: -1.2,
          duration: 3.6,
          ease: "sine.inOut",
        })
        .to(floatNode, {
          y: 0,
          rotationY: 0,
          rotationX: 0,
          duration: 3.0,
          ease: "sine.inOut",
        });

      floatTlRef.current = floatTl;

      if (glintNode) {
        gsap.set(glintNode, { xPercent: -145, opacity: 0 });
        glintTl = gsap.timeline({
          repeat: -1,
          delay: 1.4,
          repeatDelay: 5.8,
        });
        glintTl
          .to(glintNode, { opacity: 1, duration: 0.45, ease: "power2.out" }, 0)
          .to(
            glintNode,
            { xPercent: 145, duration: 2.1, ease: "power2.inOut" },
            0,
          )
          .to(
            glintNode,
            { opacity: 0, duration: 0.5, ease: "power2.in" },
            1.6,
          );
      }
    }, stage);

    // Pause GSAP loops immediately on touch interaction so mobile swipe
    // runs 100% on the native compositor thread with zero main-thread work.
    const onTouchStart = () => {
      isTouchingRef.current = true;
      pauseIdle();
    };
    const onTouchEnd = () => {
      isTouchingRef.current = false;
      scheduleResume();
    };
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("touchcancel", onTouchEnd, { passive: true });

    const observer =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            (entries) => {
              isHeroVisible = entries[0]?.isIntersecting ?? true;
              if (isHeroVisible && window.scrollY <= 12) {
                scheduleResume();
              } else {
                pauseIdle();
              }
            },
            { threshold: 0.85 },
          )
        : null;
    observer?.observe(stage);

    return () => {
      window.clearTimeout(resumeTimer);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchEnd);
      observer?.disconnect();
      floatTlRef.current = null;
      ctx.revert();
    };
  }, [settled]);

  // Meditative single-tile 3D flip + dual-layer ambient color cross-fade bloom.
  // First flip triggers ~800ms after settle so visitors immediately catch it;
  // enforces strict different-day & unique-image invariance across all 9 tiles.
  useEffect(() => {
    if (!settled || photos.length <= 15) return;

    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (prefersReduced) return;

    const reserveQueue = [...photos.slice(15)];
    let lastSlot = -1;
    let secondLastSlot = -1;
    let cancelled = false;
    let activeTween: gsap.core.Timeline | null = null;
    let bloomTween: gsap.core.Timeline | null = null;
    let nextTimer = 0;

    const scheduleNext = (delayMs: number) => {
      if (cancelled) return;
      nextTimer = window.setTimeout(() => {
        runFlip();
        scheduleNext(3150);
      }, delayMs);
    };

    const runFlip = () => {
      if (
        cancelled ||
        isTouchingRef.current ||
        document.hidden ||
        window.scrollY > 24
      ) {
        return;
      }

      const currentSlots = gridSlotsRef.current;
      const visibleIds = new Set(currentSlots.map((p) => p.id));
      const visibleDays = new Set(currentSlots.map((p) => p.dayKey));

      // Prefer a candidate whose image AND capture day are completely absent
      // from all 9 currently displayed monolith tiles.
      let candidateIdx = reserveQueue.findIndex(
        (p) => !visibleIds.has(p.id) && !visibleDays.has(p.dayKey),
      );

      // Pick a tile slot (avoid repeating the last two flipped slots).
      const slotCandidates = [0, 1, 2, 3, 4, 5, 6, 7, 8].filter(
        (i) => i !== lastSlot && i !== secondLastSlot,
      );
      const slotIdx =
        slotCandidates[Math.floor(Math.random() * slotCandidates.length)] ?? 0;

      // Fallback when an archive has <= 9 total unique days: allow reusing the
      // day of the exact slot being replaced, while still forbidding any day
      // shown in the other 8 slots and forbidding duplicate images.
      if (candidateIdx === -1) {
        const otherDays = new Set(
          currentSlots
            .filter((_, i) => i !== slotIdx)
            .map((p) => p.dayKey),
        );
        candidateIdx = reserveQueue.findIndex(
          (p) => !visibleIds.has(p.id) && !otherDays.has(p.dayKey),
        );
      }

      if (candidateIdx === -1) return;

      const [nextPhoto] = reserveQueue.splice(candidateIdx, 1);
      const tileEl = tileRefs.current[slotIdx];
      if (!tileEl || !nextPhoto) return;

      secondLastSlot = lastSlot;
      lastSlot = slotIdx;

      // Preload & decode BOTH the next tile photo and its ambient aura before
      // starting the flip so neither the tile nor the background ever flashes stale frames.
      const urlsToPreload = nextPhoto.auraSrc
        ? [nextPhoto.src, nextPhoto.auraSrc]
        : [nextPhoto.src];

      const startFlip = () => {
        if (cancelled) return;
        const el = tileRefs.current[slotIdx];
        if (!el) return;

        // Stage the next aura image into the hidden inactive layer BEFORE the
        // cross-fade begins (320ms ahead of the 90° swap) so it is already mounted & decoded.
        if (nextPhoto.auraSrc) {
          const nextSrc = nextPhoto.auraSrc;
          setAuraState((prev) => {
            const inactive: 0 | 1 = prev.active === 0 ? 1 : 0;
            const nextLayers: [string | null, string | null] = [
              prev.layers[0],
              prev.layers[1],
            ];
            nextLayers[inactive] = nextSrc;
            return { layers: nextLayers, active: prev.active };
          });
        }

        activeTween?.kill();
        activeTween = gsap.timeline();
        activeTween
          .to(el, {
            rotationY: 90,
            scale: 0.94,
            duration: 0.32,
            ease: "power2.in",
          })
          .call(() => {
            if (cancelled) return;
            const prevSlots = gridSlotsRef.current;
            const displaced = prevSlots[slotIdx];
            if (displaced) {
              reserveQueue.push(displaced);
            }
            const updated = [...prevSlots];
            updated[slotIdx] = nextPhoto;
            gridSlotsRef.current = updated;
            setGridSlots(updated);

            if (nextPhoto.auraSrc) {
              const nextSrc = nextPhoto.auraSrc;
              setAuraState((prev) => {
                const nextActive: 0 | 1 = prev.active === 0 ? 1 : 0;
                const nextLayers: [string | null, string | null] = [
                  prev.layers[0],
                  prev.layers[1],
                ];
                nextLayers[nextActive] = nextSrc;
                return { layers: nextLayers, active: nextActive };
              });

              if (auraWrapRef.current) {
                bloomTween?.kill();
                bloomTween = gsap.timeline();
                bloomTween
                  .to(auraWrapRef.current, {
                    opacity: 0.27,
                    duration: 0.55,
                    ease: "power2.out",
                  })
                  .to(auraWrapRef.current, {
                    opacity: 0.18,
                    duration: 1.25,
                    ease: "power2.inOut",
                  });
              }
            }
          })
          .fromTo(
            el,
            { rotationY: -90, scale: 0.94 },
            {
              rotationY: 0,
              scale: 1,
              duration: 0.48,
              ease: "power3.out",
            },
          );
      };

      void preloadUrls(urlsToPreload, 2200).then(startFlip);
    };

    // Trigger the first flip almost immediately (~800ms after settle) so every
    // visitor sees the 3D flip + ambient background shift before scrolling.
    scheduleNext(800);

    return () => {
      cancelled = true;
      window.clearTimeout(nextTimer);
      activeTween?.kill();
      bloomTween?.kill();
    };
  }, [photos, settled]);

  // 3D lean-back scroll-linked handoff from Hero into Gallery Row 1 (desktop only so
  // mobile keeps 100% native compositor-thread momentum scrolling with zero JS scroll jank).
  useEffect(() => {
    if (!settled) return;
    const stage = stageRef.current;
    const monolithScroll = monolithScrollRef.current;
    if (!stage || !monolithScroll) return;

    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const isDesktop = window.matchMedia("(min-width: 768px)").matches;
    if (prefersReduced || !isDesktop) return;

    const ctx = gsap.context(() => {
      const scrollTl = gsap.timeline({
        scrollTrigger: {
          trigger: stage,
          start: "top top",
          end: "bottom top",
          scrub: true,
          fastScrollEnd: true,
        },
      });

      scrollTl.to(
        monolithScroll,
        {
          rotationX: 14,
          z: -80,
          scale: 0.9,
          y: -36,
          opacity: 0.45,
          ease: "none",
          duration: 1,
        },
        0,
      );

      FAN_SPECS.forEach((spec, idx) => {
        const scrollNode = fanScrollRefs.current[idx];
        if (!scrollNode) return;
        const dir = spec.wing === "ul" ? -1 : 1;
        scrollTl.to(
          scrollNode,
          {
            x: dir * (44 + spec.tier * 22),
            y: dir * (24 + spec.tier * 14),
            opacity: 0.35,
            ease: "none",
            duration: 1,
          },
          0,
        );
      });

      const scrollCue = settledCueRefs.current[1];
      if (scrollCue) {
        scrollTl.to(
          scrollCue,
          {
            opacity: 0,
            y: -8,
            ease: "none",
            duration: 0.24,
          },
          0,
        );
      }
    }, stage);

    return () => ctx.revert();
  }, [settled]);

  const handleScrollToGallery = () => {
    const target = document.getElementById("gallery");
    if (!target) return;
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    target.scrollIntoView({ behavior: reduce ? "auto" : "smooth" });
  };

  return (
    <section
      ref={stageRef}
      className="hero-stage"
      aria-label="Thamaraimanalan M photography showcase"
      data-settled={settled || undefined}
    >
      {/* Centered soft slate-charcoal radial glow + dual-layer ambient color cross-fade + film grain */}
      <div className="hero-radial-glow" aria-hidden="true" />
      <div
        ref={auraWrapRef}
        className="hero-ambient-aura"
        data-active={settled || undefined}
        aria-hidden="true"
      >
        {auraState.layers.map((src, layerIdx) =>
          src ? (
            <img
              key={`${layerIdx}-${src}`}
              src={src}
              alt=""
              decoding="async"
              className="hero-ambient-aura-layer"
              data-visible={auraState.active === layerIdx || undefined}
            />
          ) : null,
        )}
      </div>
      <div className="hero-grain" aria-hidden="true" />

      {/* Quiet top-right website link revealed after Phase 3 */}
      <a
        ref={(el) => {
          settledCueRefs.current[0] = el;
        }}
        href="https://thamarai.dev"
        target="_blank"
        rel="noreferrer"
        className="hero-site-link hero-animated"
        tabIndex={settled ? 0 : -1}
        onClick={(e) => e.stopPropagation()}
      >
        <span>thamarai.dev</span>
        <ArrowUpRight
          className="site-link-icon"
          size={13}
          strokeWidth={1.5}
          aria-hidden="true"
        />
      </a>

      {/* 3D Perspective Stage */}
      <div className="hero-perspective">
        {/* 6 Diagonal Fanned Featured Portrait Plates (strictly behind monolith) */}
        <div className="hero-fan-layer" aria-label="Featured photographs">
          {FAN_SPECS.map((spec, idx) => {
            const photo = fannedPhotos[idx];
            return (
              <div
                key={spec.id}
                ref={(el) => {
                  fanSlotRefs.current[idx] = el;
                }}
                className="hero-fan-slot hero-animated"
                style={{ zIndex: spec.zIndex }}
              >
                <div
                  ref={(el) => {
                    fanScrollRefs.current[idx] = el;
                  }}
                  className="hero-fan-scroll"
                >
                  <div
                    ref={(el) => {
                      fanParallaxRefs.current[idx] = el;
                    }}
                    className="hero-fan-parallax"
                  >
                    {photo ? (
                      <button
                        type="button"
                        className="hero-fan-card"
                        tabIndex={settled ? 0 : -1}
                        aria-label={`Open featured photograph ${idx + 1} in viewer`}
                        onClick={() => {
                          if (!settledRef.current) return;
                          onOpenPhoto(photo.galleryIndex);
                        }}
                      >
                        <img
                          src={photo.src}
                          alt={photo.alt || "Featured photograph"}
                          width={photo.width}
                          height={photo.height}
                          loading="eager"
                          fetchPriority="high"
                          decoding="async"
                        />
                      </button>
                    ) : (
                      <div className="hero-fan-card hero-fan-placeholder" aria-hidden="true" />
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Dedicated 3D perspective stage for centerpiece monolith (strictly above fanned cards) */}
        <div className="hero-monolith-stage">
          <div ref={monolithScrollRef} className="hero-monolith-scroll-3d">
            <div ref={monolithFloatRef} className="hero-monolith-float">
              <div ref={monolithTiltRef} className="hero-monolith-tilt">
                <div
                  ref={monolithRef}
                  className="hero-monolith hero-animated"
                  onClick={(e) => {
                    if (settledRef.current) e.stopPropagation();
                  }}
                >
                  {/* Back face (visible during initial 180° flip) */}
                  <div className="monolith-face monolith-back" aria-hidden="true">
                    <span className="monolith-monogram">M</span>
                  </div>

                  {/* Front face */}
                  <div className="monolith-face monolith-front">
                    <div className="monolith-glass" aria-hidden="true">
                      <div ref={monolithSheenRef} className="monolith-sheen" />
                      <div ref={monolithGlintRef} className="monolith-glint" />
                    </div>

                    <header className="monolith-header">
                      <h1
                        ref={(el) => {
                          revealRefs.current[0] = el;
                        }}
                        className="monolith-title"
                      >
                        Thamaraimanalan M
                      </h1>
                    </header>

                    <div className="monolith-grid-shell">
                      <div className="monolith-grid">
                        {Array.from({ length: 9 }).map((_, idx) => {
                          const photo = gridSlots[idx];
                          return (
                            <button
                              key={`tile-slot-${idx}`}
                              ref={(el) => {
                                tileRefs.current[idx] = el;
                              }}
                              type="button"
                              className="monolith-tile"
                              tabIndex={settled && photo ? 0 : -1}
                              disabled={!photo}
                              aria-label={
                                photo
                                  ? `Open showcase photograph ${idx + 1} in viewer`
                                  : undefined
                              }
                              onClick={() => {
                                if (!settledRef.current) return;
                                if (photo) onOpenPhoto(photo.galleryIndex);
                              }}
                            >
                              {photo ? (
                                <img
                                  src={photo.src}
                                  alt={photo.alt || "Photograph"}
                                  width={photo.width}
                                  height={photo.height}
                                  loading="eager"
                                  fetchPriority="high"
                                  decoding="async"
                                />
                              ) : (
                                <span
                                  className="monolith-tile-empty"
                                  aria-hidden="true"
                                />
                              )}
                            </button>
                          );
                        })}
                      </div>

                      <div
                        ref={(el) => {
                          revealRefs.current[1] = el;
                        }}
                        className="monolith-inner-vignette"
                        aria-hidden="true"
                      />
                    </div>

                    <div
                      ref={(el) => {
                        revealRefs.current[2] = el;
                      }}
                      className="monolith-bottom-fade"
                    >
                      <p className="monolith-tagline">
                        Pictures I
                        <br />
                        <em className="monolith-tagline-em">liked so much</em>
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Scroll cue (revealed after Phase 3 settles) */}
      {hasGallery && (
        <button
          ref={(el) => {
            settledCueRefs.current[1] = el;
          }}
          type="button"
          className="hero-scroll-cue hero-animated"
          tabIndex={settled ? 0 : -1}
          aria-hidden={!settled}
          onClick={(e) => {
            e.stopPropagation();
            handleScrollToGallery();
          }}
        >
          <span>Scroll</span>
          <ArrowDown size={13} strokeWidth={1.5} aria-hidden="true" />
        </button>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------------ */
/* Unified Client Showcase Shell (Hero + Pure Gallery + Lightbox + Footer)  */
/* ------------------------------------------------------------------------ */

interface PhotographyShowcaseProps {
  photos: Photo[];
  heroPhotos: IntroPhoto[];
  copyrightYear: number;
}

export function PhotographyShowcase({
  photos,
  heroPhotos,
  copyrightYear,
}: PhotographyShowcaseProps) {
  const [lightboxIndex, setLightboxIndex] = useState(-1);

  return (
    <div id="top" className="site-shell">
      <main>
        <HeroIntro
          photos={heroPhotos}
          hasGallery={photos.length > 0}
          onOpenPhoto={setLightboxIndex}
        />

        {photos.length > 0 ? (
          <Gallery
            photos={photos}
            lightboxIndex={lightboxIndex}
            onLightboxIndexChange={setLightboxIndex}
          />
        ) : (
          <section className="state-cell" id="gallery" role="status">
            <p className="state-label">00 // Archive empty</p>
            <p className="state-copy">
              No photographs could be loaded from the archive. Check the
              Cloudinary credentials and the <code>portfolio</code> folder, then
              reload this page.
            </p>
          </section>
        )}
      </main>

      <Footer copyrightYear={copyrightYear} />
      <BackToTop />
    </div>
  );
}

/* ------------------------------------------------------------------------ */
/* Floating back-to-top control                                             */
/* ------------------------------------------------------------------------ */

function BackToTop() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const hero = document.querySelector(".hero-stage");
    if (!hero || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setVisible(!entry.isIntersecting);
        }
      },
      { threshold: 0.15 },
    );

    observer.observe(hero);
    return () => observer.disconnect();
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
        const reduce = window.matchMedia(
          "(prefers-reduced-motion: reduce)",
        ).matches;
        window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
      }}
    >
      <ArrowUp size={18} strokeWidth={1.5} aria-hidden="true" />
    </button>
  );
}
