import type { Metadata } from 'next';
import { DocumentViewer } from '@/components/DocumentViewer';
import { PageBanner } from '@/components/PageBanner';
import { AICTE_NOTICE, UGC_NOTICE } from '@/lib/documents';

export const metadata: Metadata = {
  title: 'Affiliation / Accreditation',
  description:
    'The AICTE public notice and the UGC notice on the equivalence of degrees, to read online.',
};

const DOCUMENTS = [AICTE_NOTICE, UGC_NOTICE];

export default function AffiliationPage() {
  return (
    <>
      <PageBanner
        eyebrow="Academics"
        title="Affiliation / Accreditation"
        intro="Notices from the All India Council for Technical Education and the University Grants Commission. Read them below."
        image="/media/art/about.jpg"
        crumbs={[{ label: 'Affiliation / Accreditation' }]}
        wide
      />

      <section className="bg-shell">
        <div className="shell pb-16 sm:pb-20 lg:pb-12">
          <div className="rounded-b-2xl border border-t-0 border-rule bg-paper px-5 py-10 sm:px-10 sm:py-12 lg:px-10 lg:py-8">
            {/* Read on the page only: no index and no download buttons, at
                the institute's request. Held to the width of the page scans
                so each heading lines up with the pages under it. */}
            <div className="mx-auto min-w-0 max-w-[860px] space-y-14 sm:space-y-20">
              {DOCUMENTS.map((doc, i) => (
                <DocumentViewer key={doc.id} doc={doc} download={false} priority={i === 0} />
              ))}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
