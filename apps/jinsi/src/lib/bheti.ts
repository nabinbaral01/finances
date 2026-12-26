/** रकम तथा जिन्सी बुझेको भरपाई (भेटी): shared by the pages (server) and the form (client). */
export type BhetiLine = { description: string; quantity: string; remarks: string };
export type BhetiInput = { date: string; fromDate: string; toDate: string; staffName: string; policeName: string; lines: BhetiLine[]; note: string };

/** The two rows the paper form always has. */
export const BHETI_DEFAULT_LINES = (): BhetiLine[] => [
  { description: "नगद", quantity: "", remarks: "गणना नभएको बोरामा लाहाछाप भएको" },
  { description: "सुन चाँदी", quantity: "", remarks: "गणना नभएको बोरामा लाहाछाप भएका" },
];
