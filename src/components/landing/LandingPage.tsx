import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, BookOpen, FileText, Check } from 'lucide-react';
import {
  AnimatePresence,
  LayoutGroup,
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
  type MotionValue,
} from 'motion/react';
import { Button } from '../ui/Button.tsx';
import { StatusBadge } from '../ui/Badge.tsx';

interface LandingPageProps {
  onStartResearching: () => void;
  onExploreFeatures: () => void;
}

interface Sample {
  id: string;
  tab: string;
  question: string;
  heading: string;
  page: string;
  lead: string;
  hit: string;
  tail: string;
  answer: string;
  cite: number | null;
}

const DOC = 'Cognitive_Psychology_Ch4.pdf';

const SAMPLES: Sample[] = [
  {
    id: 'spacing',
    tab: 'Spacing vs. cramming',
    question: 'Why did spaced practice beat cramming on the delayed test?',
    heading: '4.2 Distributed Practice & Retention',
    page: 'p. 14',
    lead: 'In Experiment 2, participants reviewed forty paired associates in one evening block or across three shorter intervals.',
    hit: 'Spacing study sessions across three days produced 28% higher delayed recall than massed cramming.',
    tail: 'Immediate scores looked similar, masking the forgetting curve that emerged seventy-two hours later.',
    answer: 'Spacing across three days produced 28% higher delayed recall, even though immediate scores looked similar.',
    cite: 1,
  },
  {
    id: 'retrieval',
    tab: 'Active recall',
    question: 'Why does testing beat passive rereading?',
    heading: '4.4 Testing Effect Mechanisms',
    page: 'p. 19',
    lead: 'Highlighting a chapter creates fluent recognition without strengthening the pathways an exam needs.',
    hit: 'Retrieval practice forced learners to reconstruct cues actively, strengthening long-term memory traces.',
    tail: 'Rebuilt cue-target pathways improved transfer across novel problem sets.',
    answer: 'Retrieval makes learners rebuild cues from memory, which strengthens long-term traces that rereading does not.',
    cite: 2,
  },
  {
    id: 'unsupported',
    tab: 'Unsupported claim',
    question: 'Did the study measure sleep between sessions?',
    heading: '4.2 Distributed Practice & Retention',
    page: 'p. 14',
    lead: 'Sessions were separated by twenty-four-hour intervals across three consecutive weekdays.',
    hit: '',
    tail: 'No biometric logs, actigraphy, or self-reported sleep hours were collected for either cohort.',
    answer: 'The chapter does not report sleep duration. It only notes 24-hour gaps between sessions.',
    cite: null,
  },
];

const STEPS = [
  ['01', 'Upload', 'Course PDFs, scanned handouts, seminar papers. Every page stays searchable and readable in full.'],
  ['02', 'Ask', 'Scope a question to one file, a course collection, or the whole library.'],
  ['03', 'Trace or stop', 'Read the quoted line beside the answer, or get a plain stop when the readings are silent.'],
];

const STATEMENT =
  'A summary tells you what a paper says. A citation shows you where it says it. DocuMind keeps the page open beside every answer, quotes the line it used, and stops when your readings have nothing to say.';

function Typed({ text, instant }: { text: string; instant: boolean }) {
  const [n, setN] = useState(instant ? text.length : 0);
  useEffect(() => {
    if (instant) return setN(text.length);
    setN(0);
    const t = setInterval(() => setN((v) => (v >= text.length ? (clearInterval(t), v) : v + 1)), 16);
    return () => clearInterval(t);
  }, [text, instant]);
  return <>{text.slice(0, n)}</>;
}

function Word({ w, i, total, p, rest }: { w: string; i: number; total: number; p: MotionValue<number>; rest: boolean }) {
  const a = 0.15 + (i / total) * 0.6;
  const o = useTransform(p, [a, a + 0.06], [0.22, 1]);
  return (
    <motion.span style={{ opacity: rest ? 1 : o }} className="inline-block mr-[0.28em]">
      {w}
    </motion.span>
  );
}

function Statement({ rest }: { rest: boolean }) {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const words = STATEMENT.split(' ');
  return (
    <section ref={ref} aria-labelledby="lp-statement" className="relative" style={{ height: rest ? 'auto' : '190svh' }}>
      <div className={rest ? 'py-20' : 'sticky top-[var(--nav-h)] min-h-[calc(100svh-var(--nav-h))] flex flex-col justify-center'}>
        <p id="lp-statement" className="mono text-[11px] uppercase tracking-[0.08em] text-[var(--text-muted)] mb-6">
          Why a citation beats a summary
        </p>
        <p
          className="font-display font-medium leading-[1.12] tracking-[-0.02em] max-w-[24ch] sm:max-w-[30ch]"
          style={{ fontSize: 'clamp(1.9rem, 1.2rem + 2.8vw, 3.6rem)' }}
        >
          {words.map((w, i) => (
            <Word key={i} w={w} i={i} total={words.length} p={scrollYProgress} rest={rest} />
          ))}
        </p>
      </div>
    </section>
  );
}

export const LandingPage: React.FC<LandingPageProps> = ({ onStartResearching, onExploreFeatures }) => {
  const rest = !!useReducedMotion();
  const [id, setId] = useState(SAMPLES[0].id);
  const [phase, setPhase] = useState(0);
  const s = SAMPLES.find((x) => x.id === id) ?? SAMPLES[0];

  useEffect(() => {
    if (rest) return setPhase(2);
    setPhase(0);
    const a = setTimeout(() => setPhase(1), 900);
    const b = setTimeout(() => setPhase(2), 1500);
    return () => (clearTimeout(a), clearTimeout(b));
  }, [id, rest]);

  const glow = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--gx', `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty('--gy', `${e.clientY - r.top}px`);
  };

  const enter = (d: number) =>
    rest ? {} : { initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.7, delay: d, ease: [0.2, 0, 0, 1] as const } };

  const lift = rest ? {} : { whileHover: { y: -2 }, whileTap: { y: 0, scale: 0.985 } };

  return (
    <div className="w-full max-w-[1120px] mx-auto text-left text-[var(--text)]">
      {/* 1. Hero: the product, running */}
      <section
        aria-labelledby="lp-h1"
        data-enter
        className="grid lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] gap-10 lg:gap-14 items-center min-h-[calc(100svh-var(--nav-h)-2rem)] py-8"
      >
        <div className="space-y-7">
          <motion.p {...enter(0)} className="mono text-[11px] uppercase tracking-[0.08em]">
            Source-first study tool
          </motion.p>
          <motion.h1
            id="lp-h1"
            {...enter(0.08)}
            className="font-display font-medium leading-[1.02] tracking-[-0.03em]"
            style={{ fontSize: 'clamp(2.6rem, 1.7rem + 3.6vw, 4.8rem)' }}
          >
            Ask your readings.
            <br />
            <em className="italic text-[var(--accent)]">Trace every answer.</em>
          </motion.h1>
          <motion.p {...enter(0.18)} className="text-[var(--text-lead)] text-[var(--text-muted)] leading-relaxed max-w-[44ch]">
            DocuMind answers from your own PDFs and quotes the exact line it used. When the pages say nothing, it says so.
          </motion.p>
          <motion.div {...enter(0.28)} className="flex flex-wrap gap-3">
            <motion.div {...lift}>
              <Button variant="primary" size="lg" onClick={onExploreFeatures} rightIcon={<ArrowRight size={16} />}>
                Upload a PDF
              </Button>
            </motion.div>
            <motion.div {...lift}>
              <Button variant="secondary" size="lg" onClick={onStartResearching}>
                Open workspace
              </Button>
            </motion.div>
          </motion.div>
        </div>

        {/* app frame */}
        <motion.div
          {...enter(0.2)}
          onPointerMove={glow}
          className="relative rounded-[10px] border border-[var(--border-strong)] bg-[var(--surface)] overflow-hidden min-w-0"
          style={{
            backgroundImage:
              'radial-gradient(260px circle at var(--gx,80%) var(--gy,0%), color-mix(in srgb, var(--accent) 14%, transparent), transparent 70%)',
          }}
        >
          <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-[var(--border)] bg-[var(--surface-subtle)]">
            <span className="inline-flex items-center gap-2 text-xs font-medium min-w-0">
              <FileText size={14} className="text-[var(--accent-ink)] shrink-0" aria-hidden="true" />
              <span className="truncate">{DOC}</span>
            </span>
            <span className="mono text-[11px]">{s.page}</span>
          </div>

          <LayoutGroup>
            <div role="tablist" aria-label="Sample questions" className="flex gap-1 p-2 border-b border-[var(--border)] overflow-x-auto">
              {SAMPLES.map((x) => (
                <button
                  key={x.id}
                  role="tab"
                  type="button"
                  aria-selected={x.id === id}
                  onClick={() => setId(x.id)}
                  className="relative min-h-[44px] px-3 rounded-[6px] text-xs whitespace-nowrap cursor-pointer transition-colors hover:text-[var(--text)] aria-selected:text-[var(--text)] text-[var(--text-muted)]"
                >
                  {x.id === id && (
                    <motion.span
                      layoutId="lp-tab"
                      className="absolute inset-0 rounded-[6px] bg-[var(--canvas)] border border-[var(--border-strong)]"
                      transition={{ type: 'spring', stiffness: 420, damping: 36 }}
                    />
                  )}
                  <span className="relative">{x.tab}</span>
                </button>
              ))}
            </div>
          </LayoutGroup>

          <div className="p-4 sm:p-5 space-y-4">
            <p className="text-xs font-semibold text-[var(--text-muted)] min-h-[2.4em]" aria-live="polite">
              Q: <Typed text={s.question} instant={rest} />
            </p>

            <AnimatePresence mode="wait">
              <motion.article
                key={s.id}
                initial={rest ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={rest ? undefined : { opacity: 0, y: -6 }}
                transition={{ duration: 0.22 }}
                className="rounded-[8px] border border-[var(--border)] bg-[var(--canvas)] p-4 text-[15px] leading-[1.7] font-display space-y-2"
              >
                <p className="text-[var(--text-muted)]">{s.lead}</p>
                <p>
                  {s.hit ? (
                    <mark
                      className="font-medium text-[var(--text)] px-0.5"
                      style={{
                        backgroundImage: 'linear-gradient(var(--highlight), var(--highlight))',
                        backgroundRepeat: 'no-repeat',
                        backgroundSize: phase >= 2 ? '100% 100%' : '0% 100%',
                        transition: 'background-size 700ms cubic-bezier(0.2,0,0,1)',
                      }}
                    >
                      {s.hit}
                    </mark>
                  ) : null}{' '}
                  <span className={s.hit ? 'text-[var(--text-muted)]' : 'text-[var(--text-muted)] italic'}>{s.tail}</span>
                </p>
              </motion.article>
            </AnimatePresence>

            <AnimatePresence mode="wait">
              {phase >= 1 && (
                <motion.div
                  key={s.id + 'a'}
                  initial={rest ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, ease: [0.2, 0, 0, 1] }}
                  className="rounded-[8px] border border-[var(--text)] bg-[var(--surface)] p-4 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="mono text-[11px] uppercase tracking-[0.06em] text-[var(--text-muted)]">Answer</span>
                    <StatusBadge status={s.cite ? 'Verified' : 'Not enough evidence'} size="sm" />
                  </div>
                  <p className="ai-answer text-sm">
                    {s.answer}
                    {s.cite && (
                      <>
                        {' '}
                        <span className={`cit-chip ${phase >= 2 ? 'is-active' : ''}`} aria-label={`Source ${s.cite}, ${s.page}`}>
                          {s.cite}
                        </span>
                      </>
                    )}
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
      </section>

      {/* 2. Moment: words resolve as you scroll */}
      <Statement rest={rest} />

      {/* 3. Three moves */}
      <section aria-labelledby="lp-steps" className="py-16 sm:py-24">
        <h2 id="lp-steps" className="font-display font-medium tracking-[-0.02em] mb-8" style={{ fontSize: 'var(--text-title)' }}>
          Three moves, no guessing.
        </h2>
        <ol className="border-t border-[var(--border-strong)]">
          {STEPS.map(([n, label, text]) => (
            <motion.li
              key={n}
              whileHover={rest ? undefined : { x: 6 }}
              transition={{ duration: 0.18 }}
              className="grid grid-cols-[48px_minmax(0,1fr)] sm:grid-cols-[72px_200px_minmax(0,1fr)] gap-x-4 gap-y-1 items-baseline py-5 border-b border-[var(--border)]"
            >
              <span className="mono text-xs text-[var(--accent-ink)]">{n}</span>
              <span className="font-display text-2xl">{label}</span>
              <span className="col-start-2 sm:col-start-3 text-[var(--text-muted)] leading-relaxed">{text}</span>
            </motion.li>
          ))}
        </ol>
      </section>

      {/* 4. Close */}
      <section aria-labelledby="lp-close" className="rounded-[10px] bg-[#171713] text-[#F2EFE6] border border-[#403C34] px-6 py-12 sm:px-12 sm:py-20 mb-8">
        <h2
          id="lp-close"
          className="font-display font-medium leading-[1.05] tracking-[-0.025em] max-w-[18ch]"
          style={{ fontSize: 'clamp(2.2rem, 1.4rem + 3vw, 4rem)' }}
        >
          Answers are temporary. <em className="italic text-[#FF6A48]">Sources are the record.</em>
        </h2>
        <div className="flex flex-wrap gap-3 mt-8">
          <motion.div {...lift}>
            <Button variant="primary" size="lg" onClick={onExploreFeatures} rightIcon={<ArrowRight size={16} />}>
              Start with a reading
            </Button>
          </motion.div>
          <motion.button
            {...lift}
            type="button"
            onClick={onStartResearching}
            className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-[6px] border border-[#6A6458] hover:bg-[#2C2923] font-semibold text-[15px] cursor-pointer"
          >
            <BookOpen size={16} aria-hidden="true" />
            Open workspace
          </motion.button>
        </div>
        <p className="mt-8 inline-flex items-center gap-2 mono text-[11px] text-[#AAA497]">
          <Check size={12} aria-hidden="true" /> No quote, no claim.
        </p>
      </section>
    </div>
  );
};
