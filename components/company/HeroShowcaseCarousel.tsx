'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Image from 'next/image';
import type { Showcase, ShowcaseSlide } from '@/lib/company-content';
import { FaChevronLeft, FaChevronRight, FaExpand, FaImages, FaTimes } from 'react-icons/fa';

type Props = {
  items: readonly Showcase[];
  isRtl: boolean;
  initialIndex?: number;
};

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

function getSlides(item: Showcase): readonly ShowcaseSlide[] {
  if (item.gallery && item.gallery.length > 0) {
    return item.gallery;
  }
  return [{ image: item.image, title: item.title, caption: item.summary }];
}

export default function HeroShowcaseCarousel({ items, isRtl, initialIndex = 0 }: Props) {
  const safeInitial = items.length > 0 ? ((initialIndex % items.length) + items.length) % items.length : 0;
  const [activeIndex, setActiveIndex] = useState(safeInitial);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [slideIndex, setSlideIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [preferReducedMotion, setPreferReducedMotion] = useState(false);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const portalRootRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const restoringFocusRef = useRef(false);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setPreferReducedMotion(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (isHovered || isFocused || lightboxOpen || preferReducedMotion || items.length <= 1) {
      return;
    }
    const timer = window.setInterval(() => {
      setActiveIndex((current) => (current + 1) % items.length);
    }, 5500);

    return () => window.clearInterval(timer);
  }, [isFocused, isHovered, items.length, lightboxOpen, preferReducedMotion]);

  const active = items[activeIndex];
  const slides = active ? getSlides(active) : [];
  const activeSlide = slides[slideIndex] ?? slides[0];

  const openLightbox = useCallback((trigger?: HTMLButtonElement | null) => {
    triggerRef.current = trigger ?? null;
    setSlideIndex(0);
    setLightboxOpen(true);
  }, []);

  const closeLightbox = useCallback(() => {
    setLightboxOpen(false);
    setIsFocused(false);
    window.requestAnimationFrame(() => {
      if (triggerRef.current) {
        restoringFocusRef.current = true;
        triggerRef.current.focus();
        restoringFocusRef.current = false;
      }
    });
  }, []);

  const previousProject = () => {
    setActiveIndex((current) => (current - 1 + items.length) % items.length);
  };

  const nextProject = () => {
    setActiveIndex((current) => (current + 1) % items.length);
  };

  const previousSlide = useCallback(() => {
    setSlideIndex((current) => (current - 1 + slides.length) % slides.length);
  }, [slides.length]);

  const nextSlide = useCallback(() => {
    setSlideIndex((current) => (current + 1) % slides.length);
  }, [slides.length]);

  useEffect(() => {
    if (!lightboxOpen) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const portalNode = portalRootRef.current;
    const inertSiblings: HTMLElement[] = [];
    if (portalNode) {
      for (const child of Array.from(document.body.children)) {
        if (child !== portalNode && child instanceof HTMLElement && !child.inert) {
          child.inert = true;
          inertSiblings.push(child);
        }
      }
    }

    closeButtonRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeLightbox();
      } else if (event.key === 'Tab') {
        const dialog = dialogRef.current;
        if (!dialog) {
          return;
        }
        const focusables = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
          (el) => el.offsetParent !== null,
        );
        if (focusables.length === 0) {
          event.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const activeEl = document.activeElement as HTMLElement | null;

        if (event.shiftKey) {
          if (!activeEl || activeEl === first || !dialog.contains(activeEl)) {
            event.preventDefault();
            last.focus();
          }
        } else if (!activeEl || activeEl === last || !dialog.contains(activeEl)) {
          event.preventDefault();
          first.focus();
        }
      } else if (slides.length > 1 && event.key === 'ArrowLeft') {
        event.preventDefault();
        if (isRtl) {
          nextSlide();
        } else {
          previousSlide();
        }
      } else if (slides.length > 1 && event.key === 'ArrowRight') {
        event.preventDefault();
        if (isRtl) {
          previousSlide();
        } else {
          nextSlide();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      for (const sibling of inertSiblings) {
        sibling.inert = false;
      }
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [closeLightbox, isRtl, lightboxOpen, nextSlide, previousSlide, slides.length]);

  if (!active) {
    return null;
  }

  const hasGallery = slides.length > 1;
  const exploreBadgeLabel = hasGallery
    ? isRtl
      ? `${slides.length} מסכים · לצפייה`
      : `${slides.length} screens · Explore`
    : isRtl
      ? 'להגדלה'
      : 'View image';

  const exploreButtonLabel = hasGallery
    ? isRtl
      ? `לצפייה בפרויקט (${slides.length} מסכים)`
      : `Explore project (${slides.length} slides)`
    : isRtl
      ? 'לצפייה במסך מלא'
      : 'Open full view';

  const dialogTitleId = `showcase-dialog-title-${active.slug}`;

  return (
    <>
      <div
        className="rounded-[34px] border border-[#dbe7f5] bg-white p-3 shadow-2xl shadow-blue-950/10 md:p-4"
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        onFocusCapture={() => {
          if (restoringFocusRef.current) {
            return;
          }
          setIsFocused(true);
        }}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setIsFocused(false);
          }
        }}
      >
        <div className="relative overflow-hidden rounded-[26px] bg-[#090e1d]">
          <button
            type="button"
            onClick={(event) => openLightbox(event.currentTarget)}
            className="group relative block w-full cursor-pointer text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4c9df2]"
            aria-label={isRtl ? `פתיחת גלריית ${active.title}` : `Open gallery for ${active.title}`}
          >
            <Image
              key={active.slug}
              src={active.image}
              alt={active.title}
              width={1280}
              height={720}
              sizes="(min-width: 1024px) 48vw, 100vw"
              className="aspect-[16/9] w-full object-contain transition duration-500 group-hover:scale-[1.015]"
              priority={activeIndex === safeInitial}
              loading={activeIndex === safeInitial ? undefined : 'lazy'}
            />
            <span className="pointer-events-none absolute top-3 z-10 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-[#08111f]/80 px-3 py-1.5 text-xs font-extrabold text-white shadow-lg backdrop-blur transition group-hover:border-[#4c9df2] group-hover:bg-[#1d72d2] ltr:right-3 rtl:left-3">
              {hasGallery ? <FaImages className="h-3.5 w-3.5" aria-hidden="true" /> : <FaExpand className="h-3 w-3" aria-hidden="true" />}
              <span>{exploreBadgeLabel}</span>
            </span>
          </button>

          {items.length > 1 ? (
            <>
              <button
                type="button"
                onClick={previousProject}
                className="absolute top-1/2 z-10 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full border border-white/70 bg-white/88 text-[#1d72d2] shadow-lg shadow-slate-950/10 backdrop-blur transition hover:bg-[#4c9df2] hover:text-white ltr:left-3 rtl:right-3"
                aria-label={isRtl ? 'הפרויקט הקודם' : 'Previous project'}
              >
                {isRtl ? <FaChevronRight aria-hidden="true" /> : <FaChevronLeft aria-hidden="true" />}
              </button>
              <button
                type="button"
                onClick={nextProject}
                className="absolute top-1/2 z-10 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full border border-white/70 bg-white/88 text-[#1d72d2] shadow-lg shadow-slate-950/10 backdrop-blur transition hover:bg-[#4c9df2] hover:text-white ltr:right-3 rtl:left-3"
                aria-label={isRtl ? 'הפרויקט הבא' : 'Next project'}
              >
                {isRtl ? <FaChevronLeft aria-hidden="true" /> : <FaChevronRight aria-hidden="true" />}
              </button>
            </>
          ) : null}
        </div>

        <div className="mt-5 px-2 pb-1 text-start">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#1d72d2]">{active.category}</p>
            <button
              type="button"
              onClick={(event) => openLightbox(event.currentTarget)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#c7d9ee] bg-[#f8fbff] px-3 py-1 text-xs font-extrabold text-[#1d72d2] transition hover:border-[#4c9df2] hover:bg-[#e7f2ff]"
            >
              {hasGallery ? <FaImages className="h-3.5 w-3.5" aria-hidden="true" /> : <FaExpand className="h-3 w-3" aria-hidden="true" />}
              <span>{exploreButtonLabel}</span>
            </button>
          </div>
          <h2 className="mt-2 text-2xl font-black leading-tight text-[#0d1626] md:text-3xl">{active.title}</h2>
          <p className="mt-2 text-sm font-medium leading-7 text-[#526174]">{active.summary}</p>
        </div>

        {items.length > 1 ? (
          <div className="mt-4 flex items-center justify-center gap-2">
            {items.map((item, index) => (
              <button
                key={item.slug}
                type="button"
                onClick={() => setActiveIndex(index)}
                className={`h-2 rounded-full transition ${
                  index === activeIndex ? 'w-9 bg-[#1d72d2]' : 'w-2 bg-[#c7d9ee] hover:bg-[#4c9df2]'
                }`}
                aria-label={isRtl ? `מעבר לפרויקט ${index + 1}` : `Go to project ${index + 1}`}
              />
            ))}
          </div>
        ) : null}
      </div>

      {lightboxOpen && activeSlide && typeof document !== 'undefined'
        ? createPortal(
            <div ref={portalRootRef} className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-6" role="presentation">
              <button
                type="button"
                tabIndex={-1}
                className="absolute inset-0 bg-[#060c18]/80 backdrop-blur-sm"
                aria-label={isRtl ? 'סגירה' : 'Close'}
                onClick={closeLightbox}
              />
              <div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={dialogTitleId}
                className={`relative z-10 flex max-h-[94vh] w-full max-w-6xl flex-col overflow-y-auto rounded-[28px] border border-[#dbe7f5] bg-white p-4 shadow-2xl shadow-blue-950/25 sm:p-6 ${
                  preferReducedMotion ? '' : 'animate-scale-in'
                }`}
              >
                <div className="flex shrink-0 items-start justify-between gap-4 border-b border-[#dbe7f5] pb-3 sm:pb-4">
                  <div className="min-w-0 text-start">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#1d72d2]">
                        {active.category}
                      </span>
                      {hasGallery ? (
                        <span className="rounded-full border border-[#c7d9ee] bg-[#f8fbff] px-2.5 py-0.5 text-xs font-extrabold text-[#0d1626]">
                          {slideIndex + 1} / {slides.length}
                        </span>
                      ) : null}
                    </div>
                    <h3 id={dialogTitleId} className="mt-1.5 text-xl font-black leading-tight text-[#0d1626] sm:text-2xl">
                      {active.title}
                    </h3>
                  </div>

                  <button
                    ref={closeButtonRef}
                    type="button"
                    onClick={closeLightbox}
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-[#d5e4f4] bg-white text-[#526174] transition hover:border-[#9cc7f0] hover:text-[#1d72d2]"
                    aria-label={isRtl ? 'סגירת הגלריה' : 'Close gallery'}
                  >
                    <FaTimes className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="relative mt-3 flex shrink-0 items-center justify-center overflow-hidden rounded-[20px] bg-[#090e1d] sm:mt-4">
                  <Image
                    key={activeSlide.image}
                    src={activeSlide.image}
                    alt={activeSlide.title}
                    width={1280}
                    height={720}
                    sizes="(min-width: 1280px) 1100px, 95vw"
                    className="aspect-[16/9] max-h-[54vh] w-full object-contain"
                    priority
                  />

                  {hasGallery ? (
                    <>
                      <button
                        type="button"
                        onClick={previousSlide}
                        className="absolute top-1/2 z-10 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full border border-white/70 bg-white/90 text-[#1d72d2] shadow-lg backdrop-blur transition hover:bg-[#4c9df2] hover:text-white ltr:left-3 rtl:right-3"
                        aria-label={isRtl ? 'השקף הקודם' : 'Previous slide'}
                      >
                        {isRtl ? <FaChevronRight aria-hidden="true" /> : <FaChevronLeft aria-hidden="true" />}
                      </button>
                      <button
                        type="button"
                        onClick={nextSlide}
                        className="absolute top-1/2 z-10 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full border border-white/70 bg-white/90 text-[#1d72d2] shadow-lg backdrop-blur transition hover:bg-[#4c9df2] hover:text-white ltr:right-3 rtl:left-3"
                        aria-label={isRtl ? 'השקף הבא' : 'Next slide'}
                      >
                        {isRtl ? <FaChevronLeft aria-hidden="true" /> : <FaChevronRight aria-hidden="true" />}
                      </button>
                    </>
                  ) : null}
                </div>

                <div className="mt-3 shrink-0 text-start sm:mt-4">
                  <p className="text-base font-extrabold text-[#0d1626] sm:text-lg">{activeSlide.title}</p>
                  {activeSlide.caption ? (
                    <p className="mt-1 text-sm font-medium leading-6 text-[#526174]">{activeSlide.caption}</p>
                  ) : null}
                </div>

                {hasGallery ? (
                  <div className="mt-3 flex shrink-0 gap-2.5 overflow-x-auto pb-1 sm:mt-4">
                    {slides.map((slide, idx) => (
                      <button
                        key={slide.image}
                        type="button"
                        onClick={() => setSlideIndex(idx)}
                        aria-label={isRtl ? `מעבר למסך ${idx + 1}: ${slide.title}` : `Go to slide ${idx + 1}: ${slide.title}`}
                        className={`relative aspect-[16/9] w-28 shrink-0 overflow-hidden rounded-xl border-2 bg-[#090e1d] transition sm:w-36 ${
                          idx === slideIndex
                            ? 'border-[#1d72d2] ring-2 ring-[#1d72d2]/30'
                            : 'border-[#dbe7f5] opacity-75 hover:opacity-100'
                        }`}
                      >
                        <Image
                          src={slide.image}
                          alt={slide.title}
                          width={320}
                          height={180}
                          className="h-full w-full object-contain"
                        />
                      </button>
                    ))}
                  </div>
                ) : null}

                <div className="mt-3 flex shrink-0 flex-col gap-3 border-t border-[#dbe7f5] pt-3 text-start sm:mt-4 sm:flex-row sm:items-center sm:justify-between sm:pt-4">
                  <div className="flex flex-wrap gap-1.5">
                    {active.technologies.map((tech) => (
                      <span
                        key={tech}
                        className="rounded-full border border-[#c7d9ee] bg-[#f8fbff] px-3 py-1 text-xs font-extrabold text-[#0d1626]"
                      >
                        {tech}
                      </span>
                    ))}
                  </div>
                  <p className="text-xs font-semibold text-[#526174] sm:max-w-md sm:text-end">{active.result}</p>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
