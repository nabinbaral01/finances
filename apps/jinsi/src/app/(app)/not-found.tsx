import Link from "next/link";
export default function NotFound() {
  return <div className="py-16 text-center"><p className="mb-3 text-xl font-semibold">यो पृष्ठ वा कागजात भेटिएन।</p><Link href="/" className="text-primary underline">गृहपृष्ठमा जानुहोस्</Link></div>;
}
