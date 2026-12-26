import { BhetiForm } from "@/components/bheti";
import { BHETI_DEFAULT_LINES } from "@/lib/bheti";
import { PageHead } from "@/components/ui";
import { staffCtx } from "@/lib/context";
import { todayIso } from "@/lib/dates";
import { tr } from "@/lib/i18n";

export default async function NewBheti() {
  await staffCtx("ADMIN", "STOREKEEPER");
  const today = todayIso();
  return (
    <>
      <PageHead crumbs={[[tr("भेटी बुझेको भरपाई"), "/bheti"], [tr("नयाँ")]]} title={tr("नयाँ भरपाई")} />
      <BhetiForm id={null} initial={{ date: today, fromDate: "", toDate: today, staffName: "", policeName: "", lines: BHETI_DEFAULT_LINES(), note: "" }} />
    </>
  );
}
