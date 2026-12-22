import { Shell } from "@/components/shell";
import { FmtProvider } from "@/components/prefs";
import { getCtx } from "@/lib/context";
import { fyLabel } from "@/lib/dates";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, office, fy, fys, fmt } = await getCtx();
  const options = Object.fromEntries(fys.map((x) => [x.id, `आ.व. ${fmt.n(fyLabel(x.startYear))}${x.status === "CLOSED" ? " (बन्द)" : ""}`]));
  return (
    <FmtProvider dev={fmt.dev}>
      <Shell user={{ name: user.name, role: user.role, mainAdmin: user.mainAdmin }} office={office.name} fyId={fy.id} fys={options} dev={fmt.dev}>{children}</Shell>
    </FmtProvider>
  );
}
