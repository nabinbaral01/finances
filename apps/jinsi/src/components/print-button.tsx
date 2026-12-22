"use client";
import { Printer } from "lucide-react";
import { L } from "@/lib/i18n";
import { Button } from "./ui/button";

/** The print dialog's "Save as PDF" gives a vector PDF with correct Devanagari shaping. */
export const PrintButton = () => <Button variant="outline" onClick={() => window.print()}><Printer />{L.print}</Button>;
