/* eslint-disable @next/next/no-img-element */
import { useTranslations } from 'next-intl';
import RefinementIcon from './RefinementIcon';

export default function CurrentContext({materials,initialRequest,spatialPlan}) {
  const t = useTranslations('context');
  return <section className="rounded-2xl border border-[#e8e6e6] bg-[#faf9f8] p-4" aria-label={t('label')}>
    <div className="flex items-start gap-3"><RefinementIcon type="context" className="mt-1 size-5 shrink-0"/><div className="flex-1"><h3 className="text-sm font-semibold">{t('title')}</h3><p className="mt-1 text-xs leading-5 text-[#858ba0]">{t('description')}</p></div></div>
    <ul className="mt-3 grid grid-cols-3 gap-2" aria-label={t('selected')}>{materials.map(material => <li key={material.id} className="flex min-w-0 items-center gap-1.5 rounded-xl border border-[#e8e6e6] bg-white p-2">{material.image ? <img src={material.image} alt="" className="size-8 shrink-0 rounded-full object-cover"/> : <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#ece9e5] text-[10px] font-medium" aria-hidden="true">{material.name.slice(0,1)}</span>}<span className="min-w-0 flex-1 truncate text-xs" title={material.name}>{material.name}</span></li>)}</ul>
    {materials.length === 0 && <p className="mt-3 text-xs text-[#858ba0]">{t('none')}</p>}
    {spatialPlan?.materialAssignments?.length === 3 && <details className="mt-3 rounded-xl border border-[#e8e6e6] bg-white px-3 py-2"><summary className="cursor-pointer text-xs font-medium text-[#626a63]">{t('applications')}</summary><ul className="mt-2 space-y-1.5 text-xs text-[#626a63]">{spatialPlan.materialAssignments.map(assignment => {const material = materials.find(item => item.id === assignment.materialId); return <li key={assignment.materialId}><strong className="font-medium text-[#202420]">{material?.name || assignment.materialId}</strong> — {assignment.application}</li>;})}</ul></details>}
    <p className="mt-3 rounded-xl bg-[#f0f1f2] px-4 py-3 text-sm leading-6">{initialRequest}</p>
  </section>;
}
