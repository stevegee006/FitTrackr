'use client';

import { useEffect, useState } from 'react';

/**
 * One-shot handoff from Finish to the summary page. sessionStorage rather than
 * a query param so the celebration fires only on the redirect that follows
 * finishing — revisiting an old summary, or reloading, shows nothing. Also
 * avoids needing a Suspense boundary for useSearchParams.
 */
const CELEBRATE_KEY = 'fittrackr:celebrate';

export function markCelebrate(workoutId: string) {
  try { sessionStorage.setItem(CELEBRATE_KEY, workoutId); } catch { /* ignore */ }
}

/** True at most once per finish, and only for the matching workout. */
export function consumeCelebrate(workoutId: string): boolean {
  try {
    if (sessionStorage.getItem(CELEBRATE_KEY) !== workoutId) return false;
    sessionStorage.removeItem(CELEBRATE_KEY);
    return true;
  } catch {
    return false;
  }
}

const COUNT = 18;
/** Longest possible life of a particle (delay + duration), used to unmount. */
const MAX_LIFE_MS = 1700;
const COLORS = ['#818cf8', '#a78bfa', '#34d399', '#fbbf24', '#f472b6', '#60a5fa'];

interface Particle {
  id: number;
  color: string;
  angle: number;
  dist: number;
  duration: number;
  delay: number;
  size: number;
}

function makeParticles(): Particle[] {
  return Array.from({ length: COUNT }, (_, id) => ({
    id,
    color: COLORS[id % COLORS.length],
    angle: (id / COUNT) * 360 + Math.random() * 14,
    dist: 70 + Math.random() * 70,
    duration: 900 + Math.random() * 500,
    delay: Math.random() * 180,
    size: 5 + Math.random() * 4,
  }));
}

/**
 * A short, subtle burst on finishing (Round 2, E). It was thirty emoji
 * flying OVER the numbers for four seconds; now it is a ring of small dots,
 * about a second and a half, BEHIND the content (z-index below the page),
 * from near the top where the title is. Under reduced motion: nothing at all.
 *
 * Particles are generated in an effect — Math.random during render would
 * differ between the server pass and hydration.
 */
export function CelebrationBurst({ onDone }: { onDone?: () => void }) {
  const [particles, setParticles] = useState<Particle[]>([]);

  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      onDone?.();
      return;
    }
    setParticles(makeParticles());
    const t = setTimeout(() => {
      setParticles([]);
      onDone?.();
    }, MAX_LIFE_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (particles.length === 0) return null;

  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 h-[40vh] overflow-hidden" style={{ zIndex: -1 }}>
      {particles.map((p) => (
        <span
          key={p.id}
          className="ft-burst-dot absolute rounded-full"
          style={{
            left: '50%',
            top: '22%',
            width: p.size,
            height: p.size,
            background: p.color,
            animation: `ft-burst ${p.duration}ms cubic-bezier(0.2, 0.8, 0.3, 1) ${p.delay}ms both`,
            ['--ft-bx' as string]: `${Math.cos((p.angle * Math.PI) / 180) * p.dist}px`,
            ['--ft-by' as string]: `${Math.sin((p.angle * Math.PI) / 180) * p.dist}px`,
          }}
        />
      ))}
    </div>
  );
}
