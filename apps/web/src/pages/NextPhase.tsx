import { useTranslation } from 'react-i18next';
import { FundCrumb } from '../components/Layout';
import { Card, PageTitle } from '../components/ui';

/** A tab whose page comes in the next phase. */
export function NextPhase({ titleKey }: { titleKey: string }) {
  const { t } = useTranslation();
  return (
    <div>
      <FundCrumb page={t(titleKey)} />
      <PageTitle>{t(titleKey)}</PageTitle>
      <Card className="p-8 text-center text-subtle">{t('common.comingSoon')}</Card>
    </div>
  );
}
