import { OrderFlow } from './order-flow';

export default function Home() {
  return (
    <div className='mx-auto w-full max-w-3xl p-8'>
      {/* [!mark page] [!note A server page may render the client file, and the click handlers stay in the browser.] */}
      <OrderFlow />
    </div>
  );
}
