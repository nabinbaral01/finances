/** Units in common use in Nepali offices; the English name makes each one searchable in both languages. */
export type Unit = [name: string, english: string];
export const DEFAULT_UNITS: Unit[] = [
  ["थान", "piece, pcs"], ["वटा", "number, nos"], ["जोडी", "pair"], ["सेट", "set"], ["दर्जन", "dozen"],
  ["प्याकेट", "packet"], ["बट्टा", "box"], ["कार्टुन", "carton"], ["बोरा", "sack, bag"], ["बोतल", "bottle"], ["क्यान", "can, jar"], ["बन्डल", "bundle"], ["रोल", "roll"],
  ["रिम", "ream"], ["दिस्ता", "quire"], ["पाना", "sheet"], ["प्रति", "copy"], ["किताब", "book, pad"],
  ["के.जी.", "kilogram, kg"], ["ग्राम", "gram, gm"], ["क्विन्टल", "quintal"], ["मेट्रिक टन", "metric ton"],
  ["लिटर", "litre, liter"], ["मि.लि.", "millilitre, ml"], ["मिटर", "metre, meter"], ["फिट", "feet, foot"], ["इन्च", "inch"],
  ["वर्ग मिटर", "square metre, sq m"], ["वर्ग फिट", "square feet, sq ft"], ["घन मिटर", "cubic metre"],
];

/** The office's own list once it has added or removed a unit; the standard list until then. */
export const unitsOf = (office: { unitNames: unknown }) => (Array.isArray(office.unitNames) ? (office.unitNames as Unit[]) : DEFAULT_UNITS);
/** A unit is a word: "12" is a quantity typed in the wrong box. */
export const isUnitName = (s: string) => s.length <= 50 && /\p{L}/u.test(s);
