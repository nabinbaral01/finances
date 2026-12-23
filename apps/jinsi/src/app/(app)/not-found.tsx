import Link from "next/link";
import { tr } from "@/lib/i18n";
export default function NotFound() {
  return <div className="py-16 text-center"><p className="mb-3 text-xl font-semibold">{tr("यो पृष्ठ वा कागजात भेटिएन।")}</p><Link href="/" className="text-primary underline">{tr("गृहपृष्ठमा जानुहोस्")}</Link></div>;
}
