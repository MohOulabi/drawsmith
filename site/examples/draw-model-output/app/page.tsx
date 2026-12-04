import { DiagramReply } from './diagram-reply';

export default function Home() {
  return (
    <div className='mx-auto w-full max-w-3xl p-8'>
      <DiagramReply settle='fresh' />
    </div>
  );
}
