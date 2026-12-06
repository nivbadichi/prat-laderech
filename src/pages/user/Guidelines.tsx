import { Info } from 'lucide-react';
import { Card, Notice, PageHeader } from '../../components/ui';
import { GuidelinesList } from '../../components/Guidelines';
import { RoadHero } from '../../components/Road';

export default function Guidelines() {
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="הנחיות שימוש והחזרת הרכב" sub="פרט לדרך – כך מחזירים את הרכב בסוף כל נסיעה." />
      <Card className="overflow-hidden">
        <RoadHero compact className="h-20 bg-gradient-to-b from-cloud to-white" />
        <div className="p-5 sm:p-6">
          <GuidelinesList />
          <Notice className="mt-6" icon={<Info className="size-5" aria-hidden />}>
            אותן הנחיות בדיוק נשלחות אליך ב-SMS כשההזמנה מאושרת. אם מנהל המערכת מעדכן אותן, הן מתעדכנות גם כאן וגם בהודעות הבאות.
          </Notice>
        </div>
      </Card>
    </div>
  );
}
