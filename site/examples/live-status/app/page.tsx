import { DeployStatus } from './deploy-status';

export default function Home() {
  return (
    <div className='mx-auto w-full max-w-3xl p-8'>
      <DeployStatus />
    </div>
  );
}
