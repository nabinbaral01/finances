"use client";
import { Alert, Button } from "@/components/ui";
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <div><Alert tone="red">यो पृष्ठ खोल्न सकिएन। इन्टरनेट वा डाटाबेस जडान जाँचेर फेरि प्रयास गर्नुहोस्।</Alert><Button onClick={reset}>फेरि प्रयास गर्नुहोस्</Button></div>;
}
