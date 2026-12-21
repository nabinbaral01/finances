import { useTranslation } from 'react-i18next';
import { BS_MONTHS_NE, toDevanagariDigits } from '@pa/core';
import { useSession } from '../lib/session';
import { Card } from './ui';
import { plain } from './SalaryLetter';

export interface BillRow { id: string; name: string; post: string; basic: bigint; incentive: bigint; allowance: bigint; gross: bigint; tax: bigint; deduction: bigint; net: bigint }

const N = toDevanagariDigits;

/** कर्मचारी तलबी भरपाई: the sheet each person signs on receiving the month's salary, as the office's paper. */
export function SalaryBill({ m, rows }: { m: number; rows: BillRow[] }) {
  const { t } = useTranslation();
  const { meta } = useSession();
  const sum = (k: 'basic' | 'incentive' | 'allowance' | 'gross' | 'tax' | 'deduction' | 'net') => rows.reduce((s, r) => s + r[k], 0n);
  const other = sum('deduction') > 0n; // a column of its own only when somebody has one
  const some = (v: bigint) => (v ? plain(v) : '');
  return (
    <Card lang="ne" className="print-sheet landscape p-5">
      <div className="mb-3 text-center font-bold leading-snug">
        <div className="text-lg print:text-[15px]">
          {meta?.org.nameNe} {meta?.org.districtNe}
        </div>
        <div className="print:text-[13px]">{BS_MONTHS_NE[m - 1]} महिनाको कर्मचारी तलबी भरपाई</div>
      </div>
      <div className="overflow-x-auto">
        <table className="form-table w-full min-w-[1000px] print:text-[10.5px] print:leading-[1.2]">
          <thead>
            <tr>
              <th className="w-12">क्र.सं.</th>
              <th>कर्मचारीको नाम थर</th>
              <th>पद</th>
              <th>तलब</th>
              <th>प्रोत्साहन</th>
              <th>महङ्गी भत्ता</th>
              <th>जम्मा</th>
              <th>सा.सु. कर</th>
              {other && <th>अन्य कट्टी</th>}
              <th>खुद पाउने रकम</th>
              <th className="w-40">दस्तखत</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id} className="h-9 print:h-[5.6mm]">
                <td className="text-center">{N(String(i + 1))}</td>
                <td>{r.name}</td>
                <td>{r.post}</td>
                <td className="num">{plain(r.basic)}</td>
                <td className="num">{some(r.incentive)}</td>
                <td className="num">{some(r.allowance)}</td>
                <td className="num">{plain(r.gross)}</td>
                <td className="num">{some(r.tax)}</td>
                {other && <td className="num">{some(r.deduction)}</td>}
                <td className="num font-medium">{plain(r.net)}</td>
                <td />
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={10} className="py-6 text-center text-subtle">
                  {t('letter.noSalary', { month: BS_MONTHS_NE[m - 1] })}
                </td>
              </tr>
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr className="total-row">
                <td colSpan={3} className="text-right">जम्मा</td>
                <td className="num">{plain(sum('basic'))}</td>
                <td className="num">{some(sum('incentive'))}</td>
                <td className="num">{some(sum('allowance'))}</td>
                <td className="num">{plain(sum('gross'))}</td>
                <td className="num">{some(sum('tax'))}</td>
                {other && <td className="num">{plain(sum('deduction'))}</td>}
                <td className="num">{plain(sum('net'))}</td>
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </Card>
  );
}
