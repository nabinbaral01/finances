"use client";
import { Alert, Button } from "@/components/ui";
import { tr } from "@/lib/i18n";
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <div><Alert tone="red">{tr("यो पृष्ठ खोल्न सकिएन। इन्टरनेट वा डाटाबेस जडान जाँचेर फेरि प्रयास गर्नुहोस्।")}</Alert><Button onClick={reset}>{tr("फेरि प्रयास गर्नुहोस्")}</Button></div>;
}
