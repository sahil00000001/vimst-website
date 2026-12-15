'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Media } from './Media';
import type { MarksheetData } from '@/lib/marksheet-pdf';
import type { SemesterSummary, StudentSummary } from '@/lib/results';

const EASE = [0.22, 1, 0.36, 1] as const;

type State =
  | { phase: 'idle' }
  | { phase: 'loading' }
  | { phase: 'error'; message: string }
  | { phase: 'chooser'; student: StudentSummary; semesters: SemesterSummary[] }
  | { phase: 'marksheet'; data: MarksheetData };

type Identity = { rollNo: string; dob: string };

const inputClass =
  'w-full rounded-lg border border-rule bg-shell px-4 py-3 text-[length:var(--text-base)] text-ink transition-all duration-300 focus:border-brand focus:bg-paper focus:outline-none';

/* The statement's two inks, as on the PDF: what is printed the same on every
   sheet is in the institute blue, what belongs to this student is in black. */
const LABEL_PHONE = 'text-[10px] font-semibold uppercase leading-tight tracking-[0.08em] text-brand-ink';
const VALUE_PHONE = 'text-[length:var(--text-sm)] font-medium leading-snug text-ink break-words';
const LABEL = `${LABEL_PHONE} sm:text-[length:var(--text-2xs)] sm:tracking-[0.12em]`;
const VALUE = `${VALUE_PHONE} sm:text-[length:var(--text-base)]`;

/* On the statement itself, from the small breakpoint up, the type is set to
   the PDF's proportions -- small bold labels over plain values -- so the
   sheet on screen reads like the one that downloads. A phone keeps the
   larger phone sizes above. */
const SHEET_LABEL = `${LABEL_PHONE} sm:text-[9.5px] sm:font-bold sm:leading-[12px] sm:tracking-[0.04em]`;
const SHEET_VALUE = `${VALUE_PHONE} sm:text-[13px] sm:font-normal sm:leading-[17px]`;

export function EnrollmentVerification() {
  const [state, setState] = useState<State>({ phase: 'idle' });
  const [identity, setIdentity] = useState<Identity>({ rollNo: '', dob: '' });
  /* Moving between the semester list and a marksheet keeps the current view
     up, dimmed, instead of flashing the empty form while the next one loads. */
  const [busy, setBusy] = useState(false);
  const topRef = useRef<HTMLDivElement>(null);

  // Each new view opens at its top. On a phone, tapping View low on the list
  // would otherwise land part-way down the marksheet.
  useEffect(() => {
    if (state.phase !== 'chooser' && state.phase !== 'marksheet') return;
    const el = topRef.current;
    if (el && el.getBoundingClientRect().top < 72) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [state]);

  async function lookup(next: Identity, semester?: string) {
    setIdentity(next);
    if (state.phase === 'chooser' || state.phase === 'marksheet') setBusy(true);
    else setState({ phase: 'loading' });

    const params = new URLSearchParams({ rollNo: next.rollNo, dob: next.dob });
    if (semester) params.set('semester', semester);

    try {
      const res = await fetch(`/api/verify-enrollment?${params}`);
      const json = await res.json();

      if (!json.ok) {
        setState({ phase: 'error', message: json.error ?? 'Lookup failed.' });
        return;
      }
      if (semester) setState({ phase: 'marksheet', data: json.data });
      else setState({ phase: 'chooser', student: json.student, semesters: json.semesters });
    } catch {
      setState({
        phase: 'error',
        message: 'We could not reach the results service. Please try again.',
      });
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    lookup({
      rollNo: String(form.get('rollNo') ?? '').trim(),
      dob: String(form.get('dob') ?? ''),
    });
  }

  const pdfHref = (semester: string) =>
    `/api/result-pdf?${new URLSearchParams({ ...identity, semester })}`;

  let view;
  if (state.phase === 'marksheet') {
    view = (
      <Marksheet
        data={state.data}
        pdfHref={pdfHref(state.data.semester)}
        onBack={() => lookup(identity)}
      />
    );
  } else if (state.phase === 'chooser') {
    view = (
      <SemesterChooser
        student={state.student}
        semesters={state.semesters}
        onOpen={(s) => lookup(identity, s)}
        pdfHref={pdfHref}
        onReset={() => setState({ phase: 'idle' })}
      />
    );
  } else {
    view = (
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: EASE }}
        className="mx-auto max-w-xl"
      >
        {/* On a phone the form sits straight on the page's own card; a
            second border inside the first only spends width. */}
        <form
          onSubmit={onSubmit}
          className="px-1 py-1 sm:rounded-2xl sm:border sm:border-rule sm:bg-paper sm:p-9"
        >
          <h2 className="text-[length:var(--text-2xl)]">Check your result</h2>
          <p className="mb-6 mt-1.5 text-[length:var(--text-sm)] leading-relaxed text-slate sm:mb-8 sm:text-[length:var(--text-base)]">
            Enter your enrollment number and date of birth.
          </p>

          <div className="space-y-4">
            <div>
              <label
                htmlFor="rollNo"
                className="mb-2 block text-[length:var(--text-xs)] font-medium uppercase tracking-[0.1em] text-slate"
              >
                Enrollment number<span className="ml-1 text-brand">*</span>
              </label>
              <input
                id="rollNo"
                name="rollNo"
                type="text"
                required
                autoFocus
                autoComplete="off"
                placeholder="e.g. VIM2024001"
                defaultValue={identity.rollNo}
                className={`${inputClass} font-medium tracking-wide placeholder:font-normal placeholder:tracking-normal placeholder:text-mist`}
              />
            </div>

            <div>
              <label
                htmlFor="dob"
                className="mb-2 block text-[length:var(--text-xs)] font-medium uppercase tracking-[0.1em] text-slate"
              >
                Date of birth<span className="ml-1 text-brand">*</span>
              </label>
              <input
                id="dob"
                name="dob"
                type="date"
                required
                defaultValue={identity.dob}
                className={inputClass}
              />
            </div>
          </div>

          <AnimatePresence>
            {state.phase === 'error' && (
              <motion.p
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                role="alert"
                className="mt-5 rounded-lg bg-brand-soft px-4 py-3 text-[length:var(--text-sm)] text-brand-deep"
              >
                {state.message}
              </motion.p>
            )}
          </AnimatePresence>

          <button
            type="submit"
            disabled={state.phase === 'loading'}
            className="mt-6 inline-flex w-full items-center justify-center gap-2.5 rounded-full bg-brand px-8 py-4 text-[length:var(--text-sm)] font-medium text-paper transition-colors duration-300 hover:bg-brand-deep disabled:cursor-not-allowed disabled:opacity-60 sm:mt-7"
          >
            {state.phase === 'loading' ? (
              <>
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-paper/30 border-t-paper" />
                Checking records
              </>
            ) : (
              'Check result'
            )}
          </button>

          <p className="mt-4 text-center text-[length:var(--text-xs)] text-mist">
            Problems with your record? Email{' '}
            <a
              href="mailto:verification@svni.org.in"
              className="-my-3 inline-block py-3 text-slate underline underline-offset-2 hover:text-brand"
            >
              verification@svni.org.in
            </a>
          </p>
        </form>
      </motion.div>
    );
  }

  return (
    <div
      ref={topRef}
      aria-busy={busy}
      className={`scroll-mt-28 transition-opacity duration-300 ${busy ? 'pointer-events-none opacity-50' : ''}`}
    >
      {view}
    </div>
  );
}

/* ------------------------------------------------------------------
   Semester chooser
   ------------------------------------------------------------------ */

function SemesterChooser({
  student,
  semesters,
  onOpen,
  pdfHref,
  onReset,
}: {
  student: StudentSummary;
  semesters: SemesterSummary[];
  onOpen: (semester: string) => void;
  pdfHref: (semester: string) => string;
  onReset: () => void;
}) {
  const details = [
    ['Enrollment no.', student.rollNo],
    ['Class', student.className],
    ['Branch', student.branch],
    ['Batch', student.batch],
  ].filter(([, v]) => v);

  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: EASE }}
      className="mx-auto max-w-3xl"
    >
      <div className="overflow-hidden rounded-xl border border-rule bg-paper">
        <div className="px-3 pb-3.5 pt-4 sm:px-8 sm:pb-6 sm:pt-6">
          <p className={LABEL}>Record found</p>
          <h2 className="mt-1 font-display text-[length:var(--text-xl)] leading-tight text-ink sm:text-[length:var(--text-2xl)]">
            {student.name}
          </h2>
          <dl className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-rule bg-rule sm:grid-cols-4">
            {details.map(([label, value], i) => (
              <div
                key={label}
                className={`bg-paper px-3 py-2 ${
                  // An odd one out takes the whole last row rather than
                  // leaving an empty cell beside it.
                  details.length % 2 && i === details.length - 1 ? 'col-span-2 sm:col-span-1' : ''
                }`}
              >
                <dt className={LABEL}>{label}</dt>
                <dd className={`mt-0.5 ${VALUE}`}>{value}</dd>
              </div>
            ))}
          </dl>
        </div>

        {semesters.length === 0 ? (
          <div className="border-t border-rule px-6 py-12 text-center sm:px-8">
            <h3 className="font-display text-[length:var(--text-xl)]">
              No results published yet
            </h3>
            <p className="mx-auto mt-3 max-w-sm text-[length:var(--text-sm)] text-slate">
              Your record exists, but no semester has been published for you so far. Please check
              again after the results are announced.
            </p>
          </div>
        ) : (
          <div className="border-t border-rule">
            <p className={`${LABEL} bg-brand-soft px-3 py-2 sm:px-8`}>Published results</p>
            <ul className="divide-y divide-rule-soft">
              {semesters.map((s, i) => (
                <motion.li
                  key={s.semester}
                  initial={{ opacity: 0, x: -12 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.4, delay: 0.06 + i * 0.05, ease: EASE }}
                  className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 py-3 transition-colors hover:bg-shell sm:px-8 sm:py-4"
                >
                  <div className="min-w-0">
                    <p className="font-display text-[length:var(--text-lg)] leading-tight text-ink">
                      Semester {s.semester}
                    </p>
                    <p className="mt-1 flex items-center gap-2 text-[length:var(--text-xs)] text-slate">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] ${
                          s.finalResult === 'PASS'
                            ? 'bg-[#e9f4ec] text-[#1d6b38]'
                            : 'bg-brand-soft text-brand-deep'
                        }`}
                      >
                        {s.finalResult}
                      </span>
                      <span className="tabular-nums">{s.percentage}%</span>
                      <span className="hidden sm:inline">
                        · {s.subjectCount} subject{s.subjectCount === 1 ? '' : 's'}
                      </span>
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpen(s.semester)}
                      className="inline-flex min-h-10 items-center rounded-full bg-brand px-4 text-[length:var(--text-xs)] font-medium text-paper transition-colors hover:bg-brand-deep sm:px-5"
                    >
                      View
                    </button>
                    <a
                      href={pdfHref(s.semester)}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-rule px-3.5 text-[length:var(--text-xs)] font-medium text-ink transition-colors hover:border-ink sm:px-5"
                    >
                      <DownloadIcon />
                      PDF
                    </a>
                  </div>
                </motion.li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={onReset}
        className="mx-auto mt-3 block min-h-10 text-[length:var(--text-sm)] font-medium text-graphite transition-colors hover:text-brand sm:mt-5"
      >
        ← Check a different enrollment number
      </button>
    </motion.div>
  );
}

/* ------------------------------------------------------------------
   Marksheet
   ------------------------------------------------------------------ */

function Marksheet({
  data,
  pdfHref,
  onBack,
}: {
  data: MarksheetData;
  pdfHref: string;
  onBack: () => void;
}) {
  /* The PDF's grid, two by four. On a phone the two names, the longest
     values, take a whole row each and the rest pair up, so nothing is cut
     short and the sheet still reads as one table. */
  const details: { label: string; value: string; wide?: boolean }[] = [
    { label: 'Name of the student', value: data.name, wide: true },
    { label: 'Enrollment no.', value: data.rollNo },
    { label: "Father's name", value: data.fatherName || '-', wide: true },
    { label: 'Date of birth', value: data.dob },
    { label: 'Class', value: data.className || '-' },
    { label: 'Batch', value: data.batch || '-' },
    { label: 'Branch', value: data.branch || '-' },
    { label: 'Semester', value: data.semester },
  ];

  const summary: { label: string; value: string; wide?: boolean }[] = [
    { label: 'Total marks in words', value: data.totalMarksInWord, wide: true },
    { label: 'Percentage', value: `${data.percentage}%` },
    { label: 'Final result', value: data.finalResult },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, ease: EASE }}
      className="mx-auto max-w-3xl"
    >
      <div className="mb-3 flex items-center justify-between gap-3 print:hidden sm:mb-5">
        <button
          type="button"
          onClick={onBack}
          className="group -ml-1 inline-flex min-h-10 items-center gap-2 px-1 text-[length:var(--text-sm)] font-medium text-graphite transition-colors hover:text-brand"
        >
          <svg width="13" height="10" viewBox="0 0 13 10" fill="none" aria-hidden>
            <path
              d="M12 5H2M5.5 1.5L2 5l3.5 3.5"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="transition-transform duration-300 group-hover:-translate-x-1"
            />
          </svg>
          All semesters
        </button>

        <div className="flex items-center gap-2.5">
          {/* A phone prints from the PDF, so Print is left to larger screens. */}
          <button
            type="button"
            onClick={() => window.print()}
            className="hidden min-h-10 items-center rounded-full border border-rule bg-paper px-5 text-[length:var(--text-sm)] font-medium text-ink transition-colors hover:border-ink sm:inline-flex"
          >
            Print
          </button>
          <a
            href={pdfHref}
            className="inline-flex min-h-10 items-center gap-2 rounded-full bg-brand px-4 text-[length:var(--text-sm)] font-medium text-paper transition-colors hover:bg-brand-deep sm:px-5"
          >
            <DownloadIcon />
            Download PDF
          </a>
        </div>
      </div>

      {/* Plain blocks rather than <header> and <footer>: the print styles
          hide those site-wide, and would take the sheet's own with them.

          From the small breakpoint up the sheet is laid out as the PDF is:
          an A4 page with a ruled frame inside its margin, the boxes and the
          table inset within it, the type at the PDF's proportions, and the
          note and date at the foot of the page. On a laptop the phone's
          layout, stretched across the width, read as long and loose next to
          the PDF. Every `sm:` class below is that page; the unprefixed ones
          are the phone's, unchanged. */}
      <article className="overflow-hidden rounded-xl border border-rule bg-paper shadow-[0_18px_44px_-30px_rgba(7,33,81,0.35)] sm:rounded-[3px] sm:p-5 sm:shadow-[0_22px_56px_-34px_rgba(7,33,81,0.4)] md:p-9 print:border-0 print:shadow-none">
        {/* The frame, at the PDF frame's own proportions (535 by 782 points)
            as a minimum, so the page is A4 however few subjects it lists
            and simply grows when it lists more. No classes on a phone. */}
        <div className="sm:flex sm:aspect-[535/782] sm:flex-col sm:border sm:border-rule sm:px-4 sm:pb-3 sm:pt-4">
          <div className="border-b border-rule px-4 pb-4 pt-5 text-center sm:border-b-0 sm:px-0 sm:pb-0 sm:pt-0">
            <Media
              src="/media/logo-wordmark.png"
              alt="Swami Vivekananda National Institute"
              sizes="(max-width: 640px) 200px, 322px"
              className="mx-auto h-auto w-[200px] sm:w-[322px]"
            />
            <p className="mt-3 inline-block rounded-full bg-brand-soft px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-brand-ink sm:mt-[30px] sm:rounded-none sm:px-[18px] sm:py-[5px] sm:text-[15px] sm:leading-[18px] sm:tracking-[0.01em]">
              Statement of marks
            </p>
          </div>

          <dl className="grid grid-flow-row-dense grid-cols-2 gap-px border-b border-rule bg-rule sm:mt-9 sm:grid-flow-row sm:border">
            {details.map(({ label, value, wide }) => (
              <div
                key={label}
                className={`bg-paper px-3 py-2 sm:px-[13px] sm:py-[4px] ${wide ? 'col-span-2 sm:col-span-1' : ''}`}
              >
                <dt className={SHEET_LABEL}>{label}</dt>
                <dd className={`mt-0.5 ${SHEET_VALUE}`}>{value}</dd>
              </div>
            ))}
          </dl>

          {data.subjects.length > 0 && (
            <table className="w-full border-collapse text-left sm:mt-[31px]">
              <thead>
                <tr className="bg-brand-soft">
                  <th className={`hidden py-2.5 pl-5 pr-3 sm:table-cell sm:w-[12%] sm:px-2 sm:py-[7px] ${SHEET_LABEL}`}>
                    Code
                  </th>
                  <th className={`py-2 pl-3 pr-2 sm:px-2 sm:py-[7px] ${SHEET_LABEL}`}>Subject</th>
                  {/* The figures take only the width they need; the rest goes
                      to the subject names, the one column that wraps. On the
                      page they take the PDF's column widths. */}
                  <th className={`w-px whitespace-nowrap px-1.5 py-2 text-right sm:w-[11.5%] sm:px-2 sm:py-[7px] ${SHEET_LABEL}`}>
                    Max
                  </th>
                  <th className={`w-px whitespace-nowrap px-1.5 py-2 text-right sm:w-[11.5%] sm:px-2 sm:py-[7px] ${SHEET_LABEL}`}>
                    <span className="sm:hidden">Obt.</span>
                    <span className="hidden sm:inline">Obtained</span>
                  </th>
                  <th className={`w-px whitespace-nowrap py-2 pl-1.5 pr-3 text-right sm:w-[13%] sm:px-2 sm:py-[7px] ${SHEET_LABEL}`}>
                    Result
                  </th>
                </tr>
              </thead>
              <tbody className="text-[length:var(--text-sm)] sm:text-[13px] sm:leading-[17px]">
                {data.subjects.map((row, i) => {
                  const passed = row.totalMarks > 0 && row.obtainedMarks / row.totalMarks >= 0.35;
                  return (
                    <tr key={`${row.subjectCode}-${i}`} className="border-b border-rule-soft sm:border-rule">
                      <td className="hidden py-3 pl-5 pr-3 text-[length:var(--text-sm)] tabular-nums text-brand-ink/75 sm:table-cell sm:px-2 sm:py-[5px] sm:text-[13px] sm:text-brand-ink">
                        {row.subjectCode || '-'}
                      </td>
                      <td className="py-2.5 pl-3 pr-2 leading-snug text-brand-ink sm:px-2 sm:py-[5px] sm:leading-[17px]">
                        {row.subject}
                        {/* On a phone the code rides under the subject instead
                            of taking a column of its own. */}
                        {row.subjectCode && (
                          <span className="mt-0.5 block text-[11px] tabular-nums text-brand-ink/60 sm:hidden">
                            {row.subjectCode}
                          </span>
                        )}
                      </td>
                      <td className="px-1.5 py-2.5 text-right tabular-nums text-brand-ink sm:px-2 sm:py-[5px]">
                        {row.totalMarks}
                      </td>
                      <td className="px-1.5 py-2.5 text-right font-semibold tabular-nums text-ink sm:px-2 sm:py-[5px] sm:font-normal">
                        {row.obtainedMarks}
                      </td>
                      <td className="py-2.5 pl-1.5 pr-3 text-right font-medium text-ink sm:px-2 sm:py-[5px] sm:font-normal">
                        {passed ? 'Pass' : 'Fail'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="text-[length:var(--text-sm)] sm:text-[13px] sm:leading-[17px]">
                <tr className="bg-brand-soft">
                  <td className="hidden sm:table-cell" />
                  <td className="py-2.5 pl-3 pr-2 text-[length:var(--text-xs)] font-semibold uppercase tracking-[0.1em] text-brand-ink sm:px-2 sm:py-[6px] sm:text-[13px] sm:font-bold sm:tracking-normal">
                    Total
                  </td>
                  <td className="px-1.5 py-2.5 text-right font-semibold tabular-nums text-brand-ink sm:px-2 sm:py-[6px] sm:font-bold">
                    {data.totalMarks}
                  </td>
                  <td className="px-1.5 py-2.5 text-right font-bold tabular-nums text-ink sm:px-2 sm:py-[6px]">
                    {data.obtainedMarks}
                  </td>
                  <td className="py-2.5 pl-1.5 pr-3 text-right font-bold tabular-nums text-ink sm:px-2 sm:py-[6px]">
                    {/* On a phone the percentage is left to the summary just
                        below, so this column stays as narrow as "Result". */}
                    <span className="hidden sm:inline">{data.percentage}%</span>
                  </td>
                </tr>
              </tfoot>
            </table>
          )}

          <dl className="grid grid-cols-2 gap-px border-y border-rule bg-rule sm:mt-7 sm:grid-cols-3 sm:border">
            {summary.map(({ label, value, wide }) => (
              <div
                key={label}
                className={`bg-paper px-3 py-2.5 sm:px-[13px] sm:py-[9px] ${wide ? 'col-span-2 sm:col-span-1' : ''}`}
              >
                <dt className={SHEET_LABEL}>{label}</dt>
                <dd className="mt-0.5 text-[length:var(--text-base)] font-semibold leading-snug text-ink sm:text-[13.5px] sm:font-bold sm:leading-[18px]">
                  {value}
                </dd>
              </div>
            ))}
          </dl>

          <div className="flex justify-end px-3 pb-4 pt-9 sm:px-0 sm:pb-0 sm:pt-[49px]">
            <p
              className={`w-48 border-t border-brand-ink pt-2 text-right ${LABEL_PHONE} sm:w-[194px] sm:pt-[5px] sm:text-[9.5px] sm:font-normal sm:tracking-[0.02em]`}
            >
              Signature of the Principal
            </p>
          </div>

          {/* The PDF's foot, word for word; the page only. */}
          <div className="hidden text-[9px] leading-[12px] text-brand-ink sm:mt-auto sm:flex sm:items-end sm:justify-between sm:gap-6 sm:pt-10">
            <p>
              This statement was generated from the institute record system and is valid
              without a physical signature.
            </p>
            <p className="shrink-0">Generated {todayDdMmYyyy()}</p>
          </div>
        </div>
      </article>
    </motion.div>
  );
}

/** Today as the PDF prints it, DD-MM-YYYY, and by the same clock: the PDF
    takes the UTC date (marksheet-pdf.ts), so the screen does too, and the two
    never disagree in the hours after midnight in India. The sheet is only
    ever drawn in the browser, after a lookup, so there is no server render
    to disagree with either. */
function todayDdMmYyyy() {
  return new Date().toISOString().slice(0, 10).split('-').reverse().join('-');
}

function DownloadIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 20 20" fill="none" aria-hidden className="shrink-0">
      <path
        d="M10 3v10m0 0 3.5-3.5M10 13 6.5 9.5M3.5 14v2.5a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V14"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
