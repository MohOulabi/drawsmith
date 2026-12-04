import { OrgChart } from './org-chart';

export default function OrgPage() {
  return (
    <main className='mx-auto w-full max-w-3xl p-8'>
      <h1 className='mb-4 text-2xl font-semibold'>Who reports to whom</h1>
      {/* [!mark page] */}
      <OrgChart />
    </main>
  );
}
