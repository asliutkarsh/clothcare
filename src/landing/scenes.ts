import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';

gsap.registerPlugin(ScrollTrigger, SplitText);
// A phone's address bar sliding away changes the height. That is no reason to measure everything again mid-scroll.
ScrollTrigger.config({ ignoreMobileResize: true });

export interface Stage {
  /** Runs each reel on to its new place, given how many tiles that is from the last one. Zero stays put. Settles once the last one lands. */
  spin: (moved: number[]) => Promise<void>;
  end: () => void;
}
interface Cues { washed: (rows: number) => void; worn: (share: number) => void; first: () => void }

const COPIES = 4;

/** Sets the whole page moving. Someone who asked for less motion gets the finished page, still. */
export function perform(root: HTMLElement, cues: Cues): Stage {
  const q = gsap.utils.selector(root);
  const mm = gsap.matchMedia(root);
  let still = true;
  const undo: (() => void)[] = [];
  root.dataset.ready = 'true';

  mm.add({ wide: '(min-width: 900px)', phone: '(max-width: 899px)', moves: '(prefers-reduced-motion: no-preference)' }, (ctx) => {
    const { wide, moves } = ctx.conditions as Record<string, boolean>;
    still = !moves;
    if (!moves) { cues.washed(3); cues.worn(1); return; }
    hero();
    headlines();
    rail(wide);
    reels();
    week(wide);
    laundry();
    cost(wide);
    rows();
    phone(wide);
  });

  /** Clothes slide along the rail and swing until they hang still. Passing the pointer over one knocks it again. */
  function hero() {
    const hangers = q<HTMLElement>('.lhero .hanger'), lines = q('.lhero [data-line]');
    const rest = (el: HTMLElement) => Number(el.dataset.hang);
    const split = SplitText.create(lines, { type: 'chars', charsClass: 'char' });
    const tl = gsap.timeline({ defaults: { ease: 'power3.out' }, onComplete: () => split.revert() });
    tl.from(q('[data-rail]'), { scaleX: 0, transformOrigin: '0 50%', duration: 0.9, ease: 'power3.inOut' })
      .from(split.chars, { yPercent: 90, rotation: 9, autoAlpha: 0, transformOrigin: '0 100%', duration: 0.75, ease: 'back.out(1.5)', stagger: 0.022 }, 0.2)
      .from(q('[data-after] > *'), { y: 22, autoAlpha: 0, duration: 0.6, stagger: 0.08 }, 0.85);
    hangers.forEach((el, i) => {
      tl.from(el, { x: () => innerWidth * 0.75, duration: 1.15, ease: 'power2.out' }, 0.35 + i * 0.13)
        .fromTo(el, { rotation: 19 }, { rotation: rest(el), duration: 3, ease: 'elastic.out(1.15,0.24)' }, 0.9 + i * 0.13);
      const knock = (e: PointerEvent) => { if (tl.time() < 2.6 || gsap.isTweening(el)) return; gsap.timeline().to(el, { rotation: rest(el) + gsap.utils.clamp(-9, 9, e.movementX || 6), duration: 0.18, ease: 'power2.out' }).to(el, { rotation: rest(el), duration: 2.2, ease: 'elastic.out(1.1,0.26)' }); };
      el.addEventListener('pointerenter', knock);
      undo.push(() => el.removeEventListener('pointerenter', knock));
    });
    gsap.to(q('.lhero .hangers'), { yPercent: 7, ease: 'none', scrollTrigger: { trigger: q('.lhero'), start: 'top top', end: 'bottom top', scrub: true } });
  }

  /** Each headline comes up line by line from behind an edge. */
  function headlines() {
    for (const h of q<HTMLElement>('[data-split]')) SplitText.create(h, { type: 'lines', mask: 'lines', linesClass: 'ln', autoSplit: true, onSplit: (s) => gsap.from(s.lines, { yPercent: 112, duration: 0.95, ease: 'power4.out', stagger: 0.09, scrollTrigger: { trigger: h, start: 'top 84%', once: true } }) });
  }

  /** The rail moves as you scroll, and the clothes lean with the speed of it. */
  function rail(wide: boolean) {
    const track = q<HTMLElement>('[data-track]')[0], section = q<HTMLElement>('.lward')[0], hangers = q<HTMLElement>('[data-swing]');
    const lean = hangers.map((el) => { const base = Number(el.dataset.swing); gsap.set(el, { rotation: base }); return { base, to: gsap.quickTo(el, 'rotation', { duration: 0.7, ease: 'power3.out' }) }; });
    const calm = gsap.delayedCall(0.12, () => hangers.forEach((el, i) => gsap.to(el, { rotation: lean[i].base, duration: 2.2, ease: 'elastic.out(1.1,0.28)', overwrite: true, onComplete: () => { lean[i].to = gsap.quickTo(el, 'rotation', { duration: 0.7, ease: 'power3.out' }); } }))).pause();
    let swinging = false;
    const travel = () => track.scrollWidth - innerWidth + (wide ? 60 : 24);
    gsap.fromTo(track, { x: wide ? 0 : 40 }, {
      x: () => -travel(), ease: 'none',
      scrollTrigger: {
        trigger: section, start: wide ? 'top top' : 'top 70%', end: wide ? () => `+=${travel()}` : 'bottom 20%', pin: wide, scrub: 0.6, invalidateOnRefresh: true,
        onUpdate: (self) => {
          const v = gsap.utils.clamp(-15, 15, self.getVelocity() / 130);
          if (Math.abs(v) < 0.6) return;
          if (!swinging) { swinging = true; hangers.forEach((el, i) => { gsap.killTweensOf(el, 'rotation'); lean[i].to = gsap.quickTo(el, 'rotation', { duration: 0.7, ease: 'power3.out' }); }); }
          lean.forEach((l, i) => l.to(l.base + v * (0.75 + (i % 3) * 0.2)));
          calm.restart(true);
        },
      },
    });
    calm.eventCallback('onStart', () => { swinging = false; });
  }

  function reels() {
    ScrollTrigger.create({ trigger: q('[data-reels]'), start: 'top 62%', once: true, onEnter: () => cues.first() });
  }

  /** The days are dealt from one stack. */
  function week(wide: boolean) {
    const cards = q<HTMLElement>('.lday'), box = q<HTMLElement>('[data-days]')[0];
    gsap.from(cards, {
      x: (_, el: HTMLElement) => (wide ? box.clientWidth / 2 - el.offsetLeft - el.offsetWidth / 2 : 160), y: wide ? 150 : 30, rotation: (i) => (wide ? (3 - i) * 5 : 8), autoAlpha: 0, duration: 0.95, ease: 'power3.out', stagger: 0.075,
      scrollTrigger: { trigger: box, start: 'top 82%', once: true },
    });
  }

  /** Scrolling turns the drum. The water tips with it, and the list ticks itself off on the way. */
  function laundry() {
    let rows = -1;
    const tip = gsap.quickTo(q('[data-water]'), 'rotation', { duration: 0.8, ease: 'power2.out' });
    gsap.to(q('[data-tumble]'), { rotation: 410, ease: 'none', scrollTrigger: { trigger: q('.llaun'), start: 'top bottom', end: 'bottom top', scrub: 0.8, onUpdate: (self) => {
      tip(gsap.utils.clamp(-13, 13, self.getVelocity() / -160));
      const now = self.progress > 0.48 ? 2 : self.progress > 0.4 ? 1 : 0;
      if (now !== rows) cues.washed((rows = now));
    } } });
    gsap.to(q('[data-water]'), { y: 9, duration: 1.7, ease: 'sine.inOut', yoyo: true, repeat: -1, scrollTrigger: { trigger: q('.llaun'), toggleActions: 'play pause resume pause' } });
    cues.washed(0);
  }

  /** The page stops while the coat is worn forty-eight times. */
  function cost(wide: boolean) {
    let last = -1;
    const show = (p: number) => { const n = Math.round(p * 48); if (n !== last) cues.worn((last = n) / 48); };
    show(1 / 48);
    const tl = gsap.timeline({ scrollTrigger: { trigger: q('.lcost'), start: 'top top', end: wide ? '+=1500' : '+=1000', pin: true, scrub: 0.4 } });
    const at = { p: 1 / 48 };
    tl.to(at, { p: 1, duration: 0.86, ease: 'power1.in', onUpdate: () => show(at.p) }, 0).to({}, { duration: 0.14 });
    tl.fromTo(q('.lcoat'), { rotation: 5, scale: 0.94 }, { rotation: -2, scale: 1, duration: 0.86, ease: 'none' }, 0);
  }

  function rows() {
    for (const row of q<HTMLElement>('[data-row]')) gsap.from(row.children, { y: 34, autoAlpha: 0, duration: 0.7, ease: 'power3.out', stagger: 0.07, scrollTrigger: { trigger: row, start: 'top 88%', once: true } });
  }

  function phone(wide: boolean) {
    gsap.fromTo(q('[data-phone]'), { y: wide ? 320 : 150, rotation: 15 }, { y: 0, rotation: 4, ease: 'none', scrollTrigger: { trigger: q('.lapp'), start: wide ? 'top 85%' : 'center 80%', end: wide ? 'center 52%' : 'bottom 90%', scrub: 0.7 } });
  }

  return {
    spin: (moved) => new Promise((done) => {
      if (still) { done(); return; }
      const strips = q<HTMLElement>('.lstrip');
      const tl = gsap.timeline({ onComplete: () => { gsap.set(strips, { clearProps: '--from,filter' }); done(); } });
      strips.forEach((el, i) => {
        if (!moved[i]) return;
        // The new place is already set in --k. The reel starts from the tile it was on, two turns further along, and runs back to it.
        tl.fromTo(el, { '--from': (el.children.length / COPIES) * 2 - moved[i] }, { '--from': 0, duration: 1.25 + i * 0.34, ease: 'back.out(0.55)' }, 0)
          .fromTo(el, { filter: 'blur(3px)' }, { filter: 'blur(0px)', duration: 0.9 + i * 0.3, ease: 'power2.in' }, 0);
      });
      if (!tl.duration()) done();
    }),
    end: () => { undo.forEach((f) => f()); mm.revert(); },
  };
}
